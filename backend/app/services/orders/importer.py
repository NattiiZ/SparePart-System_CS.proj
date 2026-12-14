"""ขั้นตอนนำเข้าไฟล์ออเดอร์: พักผลเปรียบเทียบ -> ผู้ใช้ตัดสินใจ -> บันทึก/ยกเลิก

ลำดับ
  1. stage()          อ่านไฟล์ เทียบกับ order_items ทุกคอลัมน์ แล้วพักผลไว้ใน import_rows (ยังไม่แตะข้อมูลจริง)
  2. set_decisions()  เลือกช่องที่ "ทับค่าเดิม" ว่าจะใช้ค่าใหม่หรือคงเดิม (ค่าเริ่มต้น = คงเดิม)
  3. commit()         บันทึกทั้งชุดในธุรกรรมเดียว แล้วอ่านกลับมาตรวจว่าตรงกับไฟล์ทุกช่อง  หรือ  cancel()

ด่านกันข้อมูลผิด
  - ไฟล์/แถวผิดรูปแบบ (blocked) บันทึกไม่ได้
  - ทุกแถวในไฟล์ต้องถูกจัดประเภทครบ ไม่เกินไม่ขาด (ตรวจตอน stage และตอน commit)
  - ตอน commit ตรวจว่าไม่มีรอบอื่นบันทึกแทรก (ล็อกกันกดพร้อมกัน)
  - เขียนเสร็จ อ่านกลับจากฐานข้อมูลเทียบกับไฟล์ ถ้าไม่ตรงแม้ช่องเดียวยกเลิกทั้งธุรกรรม

Finshed (ระบบเป็นเจ้าของ) ตั้งจากไฟล์เฉพาะตอนเพิ่มรายการใหม่ (imported_finished_qty)
หลังจากนั้นไฟล์ทับไม่ได้ จำนวนที่แพ็คจริงมาจากใบ Packing List ที่ยืนยัน (view order_item_progress)
"""
import hashlib
import json
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

from sqlalchemy import func, insert, select, update
from sqlalchemy.orm import Session

from app.models.order_import import (
    ImportBatch, ImportRow, ItemHistory, OrderItem, OrderItemProgress, OrderSheet, SheetColumn,
)
from app.models.packing_list import PackingListItem
from app.models.uploaded_file import UploadedFile
from app.services.orders.diff import compare, default_decision, summarize
from app.services.orders.reader import (
    SYSTEM_OWNED, ParsedRow, _validate_row, base_key, derive_fields, is_formula_cell, item_values, plain, read_orders,
    stored_cells, whole,
)


ADVISORY_LOCK_KEY = 4217001
CHUNK = 500
# แทรกเป็น INSERT หลายแถวต่อคำสั่ง (VALUES (...),(...)) ทีละก้อนเล็ก ไม่ใช้ RETURNING และไม่ใช้ executemany
# เพราะเซิร์ฟเวอร์ DB ของโปรเจกต์นี้ (PostgreSQL 19.0 รุ่นทดลอง) ตัดการเชื่อมต่อเมื่อใช้ executemany (pipeline)
# หรือเมื่อมีพารามิเตอร์เดี่ยวเกิน ~16KB ดังนั้นห้ามเก็บ JSON ก้อนเดียวใหญ่ๆ ลงคอลัมน์เดียว
INSERT_CHUNK = 50

DECISIONS = ("apply", "keep")


class ImportProblem(Exception):
    def __init__(self, message, status_code=400):
        super().__init__(message)
        self.status_code = status_code


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def latest_committed_id(db: Session):
    return db.query(func.max(ImportBatch.id)).filter(ImportBatch.state == "committed").scalar()


def find_committed_by_hash(db: Session, digest: str):
    return (
        db.query(ImportBatch)
        .join(UploadedFile, UploadedFile.id == ImportBatch.file_id)
        .filter(UploadedFile.sha256 == digest, ImportBatch.state == "committed")
        .order_by(ImportBatch.id.desc())
        .first()
    )


def find_sheet(db: Session, source: str, plan_year: int):
    return db.query(OrderSheet).filter(OrderSheet.source == source, OrderSheet.plan_year == plan_year).first()


def sheet_ids(db: Session):
    """{(source, plan_year): order_sheets.id}"""
    return {(s.source, s.plan_year): s.id for s in db.query(OrderSheet)}


def insert_rows(db: Session, table, rows):
    for start in range(0, len(rows), INSERT_CHUNK):
        db.execute(insert(table).values(rows[start:start + INSERT_CHUNK]))


def _json_text(value):
    return None if value is None else json.dumps(value, ensure_ascii=False, sort_keys=True)


# ---------- ขั้น 1: พักผลเปรียบเทียบ ----------

def _load_existing(db: Session, sheet_keys):
    """{(source, plan_year, item_no): OrderItem} ของชีตที่ระบุ"""
    ids = sheet_ids(db)
    existing = {}
    for source, plan_year in sheet_keys:
        sheet_id = ids.get((source, plan_year))
        if sheet_id is None:
            continue
        for item in db.query(OrderItem).filter(OrderItem.sheet_id == sheet_id):
            existing[(source, plan_year, item.item_no)] = item
    return existing


def _drop_unknown_columns(db: Session, sheet):
    """คอลัมน์ที่ระบบไม่รู้จัก (ไม่เคยมีในชีตนี้) ไม่รับเข้า ตัดออกจากไฟล์ที่อ่านได้ แล้วคืนข้อความเตือน

    ชีตที่ยังไม่เคยนำเข้า (ระบบยังไม่รู้จักคอลัมน์ใดเลย) รับทุกคอลัมน์
    """
    record = find_sheet(db, sheet.source, sheet.plan_year)
    columns = db.query(SheetColumn).filter(SheetColumn.sheet_id == record.id).all() if record else []
    known = {c.col_key for c in columns}
    if not known:
        return []

    present = {c.col_key for c in columns if c.present}
    now = {c.key for c in sheet.columns}
    unknown = now - known
    notes = []
    if unknown:
        sheet.columns = [c for c in sheet.columns if c.key not in unknown]
        for row in sheet.rows:
            for key in unknown:
                row.cells.pop(key, None)
        notes.append(f"New column(s) not used by the system were ignored: {', '.join(sorted(unknown))}")
    if present - now:
        notes.append(f"Column(s) missing from this file: {', '.join(sorted(present - now))} (existing data is kept)")
    return notes


def finished_of(db: Session, item_ids):
    """{order_item_id: จำนวนที่แพ็คแล้ว} จาก view order_item_progress"""
    result = {}
    for part in _chunks(item_ids):
        for item_id, qty in db.query(OrderItemProgress.order_item_id, OrderItemProgress.finished_qty).filter(
            OrderItemProgress.order_item_id.in_(part)
        ):
            result[item_id] = qty or 0
    return result


def _system_owned_notes(db: Session, parsed, existing):
    """Finshed ในไฟล์ต่างจากระบบ: ไม่อัปเดต ใช้ค่าของระบบ แค่แจ้งให้รู้"""
    finished = finished_of(db, [item.id for item in existing.values()])
    notes = []
    for sheet in parsed.sheets:
        found = []
        for row in sheet.rows:
            item = existing.get((sheet.source, sheet.plan_year, row.item_no))
            if row.errors or item is None:
                continue
            fin_file = derive_fields(row.cells)["finished_qty"] or Decimal("0")
            fin_sys = Decimal(finished.get(item.id, 0))
            if fin_file != fin_sys:
                found.append(f"Item {row.item_no}: Finshed {_short(fin_sys)} (file {_short(fin_file)})")
        if found:
            shown = "; ".join(found[:10]) + (f"; and {len(found) - 10} more" if len(found) > 10 else "")
            notes.append({
                "sheet": sheet.sheet,
                "message": f"{len(found)} item(s) have a different Finshed in the file. "
                           f"The system values are kept: {shown}",
            })
    return notes


def _short(number):
    number = float(number)
    return str(int(number)) if number.is_integer() else str(number)


def stage(db: Session, batch: ImportBatch, path: Path, parsed=None) -> dict:
    """อ่านไฟล์แล้วพักผลเปรียบเทียบของ batch นี้ (เรียกซ้ำได้ เพื่อเทียบใหม่กับข้อมูลล่าสุด)

    ถ้าไฟล์ใช้ไม่ได้ทั้งไฟล์ จะ raise ReaderError โดยยังไม่แก้อะไรใน batch
    """
    # อ่านไฟล์ (ช้า ใช้เวลาหลายวินาที) ต้องทำนอกธุรกรรม ไม่งั้นเซิร์ฟเวอร์ตัดการเชื่อมต่อด้วย idle-in-transaction timeout
    # ผู้เรียกที่ใช้ session ซึ่งมีธุรกรรมค้างอยู่ควรอ่านไฟล์เองก่อนแล้วส่ง parsed เข้ามา
    if parsed is None:
        parsed = read_orders(path)
    column_notes = [
        {"sheet": s.sheet, "message": message} for s in parsed.sheets for message in _drop_unknown_columns(db, s)
    ]
    existing = _load_existing(db, {(s.source, s.plan_year) for s in parsed.sheets})
    rows = compare(parsed, existing)

    # ทุกแถวในไฟล์ต้องถูกจัดประเภทครบพอดี (new/same/changed/conflict/error) ไม่เกินไม่ขาด
    classified = sum(1 for r in rows if r.result != "missing")
    in_file = sum(len(s.rows) for s in parsed.sheets)
    if classified != in_file:
        raise ImportProblem(f"Internal error: classified {classified} of {in_file} rows. Import aborted", 500)

    # คำตัดสินที่ผู้ใช้เลือกไว้แล้ว ให้คงไว้ตอนเทียบใหม่
    kept = {
        (r.source, r.plan_year, r.item_no): r.decision
        for r in db.query(ImportRow).filter(
            ImportRow.batch_id == batch.id, ImportRow.decision.isnot(None)
        )
    }
    db.query(ImportRow).filter(ImportRow.batch_id == batch.id).delete(synchronize_session=False)

    staged = [
        {
            "batch_id": batch.id, "source": r.source, "plan_year": r.plan_year,
            "item_no": r.item_no, "row_no": r.row_no, "result": r.result,
            "data": r.data, "diff": r.diff, "messages": r.messages or None,
            "decision": (
                kept.get((r.source, r.plan_year, r.item_no), default_decision(r.diff))
                if r.result == "changed" else None
            ),
        }
        for r in rows
    ]
    insert_rows(db, ImportRow.__table__, staged)

    counts = summarize(rows)
    batch.base_batch_id = latest_committed_id(db)
    batch.blocked = counts["total"]["error"] > 0
    batch.summary = {
        **counts,
        "sheets": [
            {
                "source": s.source, "sheet": s.sheet, "plan_year": s.plan_year, "rows": len(s.rows),
                "columns": [
                    # ย่อให้เล็ก (header ตัดทิ้งถ้าเท่ากับ key) ไม่งั้นก้อน JSON ใหญ่เกิน ~16KB ที่เซิร์ฟเวอร์รับไม่ได้
                    {"key": c.key, **({"header": c.header} if c.header != c.key else {}),
                     "position": c.position, "letter": c.letter,
                     **({"hidden": True} if c.hidden else {}), **({"formula": True} if c.formula else {})}
                    for c in s.columns
                ],
            }
            for s in parsed.sheets
        ],
        "file_warnings": [
            *({"sheet": s.sheet, "message": message} for s in parsed.sheets for message in s.warnings),
            *column_notes,
            *_system_owned_notes(db, parsed, existing),
        ],
    }
    db.flush()
    return batch.summary


# ---------- ขั้น 2: ตัดสินใจ ----------

def set_decisions(db: Session, batch: ImportBatch, all_changed=None, rows=None) -> int:
    """all_changed: ตั้งทุกแถว "เปลี่ยน" ทีเดียว / rows: [{"id":..., "decision":...}] รายแถว คืนจำนวนที่แก้"""
    if batch.state != "pending":
        raise ImportProblem("This import batch is not awaiting confirmation", 409)

    touched = 0

    if all_changed is not None:
        if all_changed not in DECISIONS:
            raise ImportProblem("decision must be apply or keep")
        touched += (
            db.query(ImportRow)
            .filter(ImportRow.batch_id == batch.id, ImportRow.result == "changed")
            .update({ImportRow.decision: all_changed}, synchronize_session=False)
        )

    for entry in rows or []:
        if entry["decision"] not in DECISIONS:
            raise ImportProblem("decision must be apply or keep")
        touched += (
            db.query(ImportRow)
            .filter(
                ImportRow.batch_id == batch.id,
                ImportRow.id == entry["id"],
                ImportRow.result == "changed",
            )
            .update({ImportRow.decision: entry["decision"]}, synchronize_session=False)
        )

    db.commit()
    return touched


# ---------- ขั้น 3: บันทึก / ยกเลิก ----------

def _lock(db: Session):
    # กันสองคนกดบันทึกพร้อมกัน (PostgreSQL เท่านั้น)
    if db.get_bind().dialect.name == "postgresql":
        db.execute(func.pg_advisory_xact_lock(ADVISORY_LOCK_KEY))


def _chunks(values):
    values = list(values)
    for start in range(0, len(values), CHUNK):
        yield values[start:start + CHUNK]


def _group(rows):
    groups = {}
    for row in rows:
        groups.setdefault((row.source, row.plan_year), []).append(row)
    return groups


def _is_empty(value):
    return value is None or (isinstance(value, str) and not value.strip())


def _ensure_sheets(db: Session, batch: ImportBatch):
    """ชีตของไฟล์นี้มีแถวใน order_sheets (ชีตใหม่สร้างให้) ชื่อชีตอัปเดตตามไฟล์ล่าสุด  คืน {(source, year): id}"""
    for sheet in (batch.summary or {}).get("sheets", []):
        record = find_sheet(db, sheet["source"], sheet["plan_year"])
        if record is None:
            record = OrderSheet(source=sheet["source"], plan_year=sheet["plan_year"], sheet_name=sheet["sheet"])
            db.add(record)
        record.sheet_name = sheet["sheet"]
        record.last_batch_id = batch.id
    db.flush()
    return sheet_ids(db)


def _upsert_columns(db: Session, batch: ImportBatch, ids):
    for sheet in (batch.summary or {}).get("sheets", []):
        sheet_id = ids[(sheet["source"], sheet["plan_year"])]
        existing = {c.col_key: c for c in db.query(SheetColumn).filter(SheetColumn.sheet_id == sheet_id)}
        in_file = set()
        for col in sheet["columns"]:
            in_file.add(col["key"])
            record = existing.get(col["key"])
            if record is None:
                record = SheetColumn(sheet_id=sheet_id, col_key=col["key"])
                db.add(record)
            record.header = col.get("header", col["key"])
            record.position = col["position"]
            record.letter = col["letter"]
            record.hidden = col.get("hidden", False)
            record.is_formula = col.get("formula", False)
            record.present = True
            record.last_batch_id = batch.id
        for key, record in existing.items():
            if key not in in_file:
                record.present = False


def _verify_written(db: Session, expected, must_exist, ids):
    """อ่านกลับจากฐานข้อมูลโดยตรง (ไม่ผ่านแคชของ ORM) เทียบกับสิ่งที่ตั้งใจเขียน

    expected:   {(source, year, item_no): cells} แถวที่เขียนหรือแก้ครั้งนี้ ต้องตรงทุกช่อง
    must_exist: {(source, year, item_no)} แถวที่ต้องมีอยู่ในฐานข้อมูลหลังบันทึก
    """
    stored = {}
    by_sheet = {}
    for source, year, item_no in must_exist | set(expected):
        by_sheet.setdefault((source, year), []).append(item_no)

    for (source, year), item_nos in by_sheet.items():
        for part in _chunks(item_nos):
            for item_no, cells, *typed in db.execute(
                select(OrderItem.item_no, OrderItem.cells, *_TYPED_COLUMNS).where(
                    OrderItem.sheet_id == ids.get((source, year)), OrderItem.item_no.in_(part),
                )
            ):
                stored[(source, year, item_no)] = cells
                # คอลัมน์ที่ระบบใช้ต้องตรงกับ cells เสมอ (ได้จากฟังก์ชันเดียวกัน)
                if dict(zip(_TYPED_NAMES, typed)) != item_values(cells):
                    raise ImportProblem(f"Read-back check failed: item {item_no} ({source}) columns do not match its cells", 500)

    missing = sorted(key for key in must_exist if key not in stored)
    if missing:
        raise ImportProblem(f"Read-back check failed: {len(missing)} item(s) not found in the database (e.g. {missing[:3]})", 500)

    wrong = sorted(key for key, cells in expected.items() if stored.get(key) != stored_cells(cells))
    if wrong:
        raise ImportProblem(
            f"Read-back check failed: {len(wrong)} item(s) written do not match the file (e.g. {wrong[:3]}). Save cancelled", 500
        )


_TYPED_NAMES = tuple(item_values({}))
_TYPED_COLUMNS = tuple(getattr(OrderItem, name) for name in _TYPED_NAMES)


def _write_values(item, cells):
    """แก้รายการด้วย cells ชุดใหม่ (คอลัมน์ที่ระบบใช้คำนวณจาก cells เสมอ)"""
    item.cells = stored_cells(cells)
    for name, value in item_values(cells).items():
        setattr(item, name, value)


ACTIONS = {"changed": ("keep", "apply", "edit"), "conflict": ("keep", "apply", "edit"), "missing": ("keep", "delete")}


def _coerce(text, *samples):
    """ค่าที่ผู้ใช้พิมพ์ -> ชนิดเดียวกับค่าเดิมของช่อง (แปลงไม่ได้ให้คงเป็นข้อความ แล้วให้ตัวตรวจแถวปฏิเสธ)"""
    if text is None or not str(text).strip():
        return None
    text = str(text).strip()
    sample = next((s for s in samples if s is not None), None)
    try:
        if isinstance(sample, dict) and ("$d" in sample or "$dt" in sample):
            return {"$d": date.fromisoformat(text).isoformat()}
        if isinstance(sample, (int, float)) and not isinstance(sample, bool):
            number = float(text)
            if number != number or number in (float("inf"), float("-inf")):
                return text
            return int(number) if number.is_integer() else number
    except ValueError:
        pass
    return text


def _edited_cells(item, row, values):
    """cells เดิมของระบบ + ค่าที่ผู้ใช้กรอก แก้ได้เฉพาะคอลัมน์ที่ต่างกันในรอบนี้"""
    merged = dict(item.cells or {})
    changed = []
    for name, text in (values or {}).items():
        if name not in (row.diff or {}):
            raise ImportProblem(f"Item {row.item_no}: column {name} cannot be edited")
        new = _coerce(text, merged.get(name), (row.data or {}).get(name))
        old = merged.get(name)
        if new is None:
            merged.pop(name, None)
        else:
            merged[name] = new
        if old != new:
            changed.append((name, old, new))

    check = ParsedRow(row_no=row.row_no, item_no=row.item_no, cells=merged, fields=derive_fields(merged))
    _validate_row(check)
    if check.errors:
        raise ImportProblem(f"Item {row.item_no}: {'; '.join(check.errors)}")
    return merged, changed


def commit(db: Session, batch_id: int, user_id=None, choices=None) -> dict:
    """บันทึกผลที่พักไว้เข้า order_items ทั้งชุดในธุรกรรมเดียว คืนสรุปจำนวน

    choices = {"bulk": {result: action}, "rows": {row_id: {"action":..., "values": {...}}}}
      None = แบบเดิม (ช่องว่างเติมให้ ช่องที่ทับตาม decision, conflict ข้าม, missing ติดป้าย)
      มีค่า = ทำตามที่ผู้ใช้เลือกเท่านั้น "keep" คือไม่แก้อะไรเลย
    ไฟล์ต้นฉบับไม่ถูกแก้ ค่าที่เลือกต่างจากไฟล์จะไปอยู่ในไฟล์ export แทน
    """
    try:
        _lock(db)
        batch = db.get(ImportBatch, batch_id, populate_existing=True)

        if not batch:
            raise ImportProblem("Import batch not found", 404)
        if batch.state != "pending":
            raise ImportProblem("This import batch has already been saved or cancelled", 409)
        if batch.blocked:
            raise ImportProblem("The file still has rows with errors. Fix the file and upload it again", 409)
        if latest_committed_id(db) != batch.base_batch_id:
            raise ImportProblem(
                "System data changed while awaiting confirmation (another import was saved first). Please compare again", 409
            )

        now = datetime.now(timezone.utc)
        staged = db.query(ImportRow).filter(ImportRow.batch_id == batch.id).all()
        by_result = {}
        for row in staged:
            by_result.setdefault(row.result, []).append(row)

        # จำนวนที่พักไว้ต้องตรงกับสรุปที่ผู้ใช้เห็นตอนตัดสินใจ
        shown = (batch.summary or {}).get("total", {})
        for name in ("new", "same", "changed", "conflict", "error", "missing"):
            if len(by_result.get(name, [])) != shown.get(name, 0):
                raise ImportProblem(f"Staged results do not match the summary ({name}). Please compare again", 409)

        applied = {
            "new": 0, "changed_applied": 0, "changed_kept": 0, "fields_applied": 0, "fields_kept": 0,
            "same": len(by_result.get("same", [])),
            "conflict_skipped": len(by_result.get("conflict", [])),
            "missing_flagged": 0,
            "conflict_applied": 0, "missing_deleted": 0, "delete_skipped": [],
        }
        bulk = (choices or {}).get("bulk") or {}
        picked = (choices or {}).get("rows") or {}
        for result, action in bulk.items():
            if action not in ACTIONS.get(result, ()):
                raise ImportProblem(f"Invalid action for {result}: {action}")
        if set(picked) - {r.id for r in staged}:
            raise ImportProblem("The review list is out of date. Please upload the file again", 409)

        def action_of(row):
            action = (picked.get(row.id) or {}).get("action") or bulk.get(row.result)
            if action is None:
                if row.result == "changed":
                    return row.decision or "keep"
                return "keep"
            if action not in ACTIONS[row.result]:
                raise ImportProblem(f"Invalid action for {row.result}: {action}")
            return action

        def values_of(row):
            return (picked.get(row.id) or {}).get("values")

        expected = {}     # แถวที่เขียนหรือแก้ครั้งนี้: ต้องอ่านกลับมาตรงทุกช่อง
        must_exist = set()
        touched = {}      # (source, plan_year) -> item_no ที่ยังอยู่ในไฟล์

        def history(item, field, old, new):
            db.add(ItemHistory(
                item_id=item.id, field=field,
                old_value=_json_text(old), new_value=_json_text(new),
                source="import", batch_id=batch.id, changed_by=user_id, changed_at=now,
            ))

        ids = _ensure_sheets(db, batch)

        # --- เพิ่มรายการใหม่ ---
        new_rows = []
        for row in by_result.get("new", []):
            cells = row.data or {}
            new_rows.append({
                "sheet_id": ids[(row.source, row.plan_year)], "item_no": row.item_no,
                "cells": stored_cells(cells),
                **item_values(cells),
                "imported_finished_qty": whole(derive_fields(cells)["finished_qty"]) or 0,
                "missing": False,
                "first_batch_id": batch.id, "last_batch_id": batch.id,
                "created_at": now, "updated_at": now,
            })
            expected[(row.source, row.plan_year, row.item_no)] = cells
            applied["new"] += 1
        insert_rows(db, OrderItem.__table__, new_rows)

        # --- รายการที่ไม่เปลี่ยน ---
        for row in by_result.get("same", []):
            touched.setdefault((row.source, row.plan_year), []).append(row.item_no)
            must_exist.add((row.source, row.plan_year, row.item_no))

        # --- รายการที่เปลี่ยน: fill ใส่เสมอ / overwrite และ clear ตามที่ผู้ใช้เลือก ---
        for (source, plan_year), group in _group(by_result.get("changed", [])).items():
            items = {
                i.item_no: i
                for i in db.query(OrderItem).filter(
                    OrderItem.sheet_id == ids[(source, plan_year)],
                    OrderItem.item_no.in_([r.item_no for r in group]),
                )
            }
            for row in group:
                touched.setdefault((source, plan_year), []).append(row.item_no)
                key = (source, plan_year, row.item_no)
                item = items.get(row.item_no)
                if item is None:
                    raise ImportProblem(f"Item {row.item_no} was removed from the system while awaiting confirmation. Please compare again", 409)

                data = row.data or {}
                merged = dict(item.cells or {})
                done = []
                action = action_of(row)
                if action == "edit":
                    merged, done = _edited_cells(item, row, values_of(row))
                    applied["fields_applied"] += len(done)
                for name, (old, new, kind) in (row.diff or {}).items():
                    if action == "edit":
                        break
                    if action == "apply" or (choices is None and kind == "fill"):
                        if _is_empty(plain(new) if not is_formula_cell(new) else new):
                            merged.pop(name, None)
                        else:
                            merged[name] = new
                        done.append((name, old, new))
                        applied["fields_applied"] += 1
                    else:
                        applied["fields_kept"] += 1

                if not done:
                    applied["changed_kept"] += 1
                    must_exist.add(key)
                    continue

                # สูตร (ค่าที่คำนวณไว้) รีเฟรชตามไฟล์ใหม่ เฉพาะแถวที่มีการแก้จริง
                for name, value in data.items():
                    if is_formula_cell(value):
                        merged[name] = value

                _write_values(item, merged)
                item.updated_at = now
                for name, old, new in done:
                    history(item, name, old, new)
                expected[key] = merged
                applied["changed_applied"] += 1

        in_packing = {item_id for (item_id,) in db.query(PackingListItem.order_item_id)}

        # --- Sales Document / Material Code ไม่ตรง: คงของระบบ / ใช้ของไฟล์ทั้งแถว / กรอกเอง ---
        for (source, plan_year), group in _group(by_result.get("conflict", [])).items():
            items = _load_existing(db, {(source, plan_year)})
            for row in group:
                key = (source, plan_year, row.item_no)
                item = items.get(key)
                if item is None:
                    raise ImportProblem(f"Item {row.item_no} was removed from the system while awaiting confirmation. Please compare again", 409)
                touched.setdefault((source, plan_year), []).append(row.item_no)
                action = action_of(row)
                data = row.data or {}

                if action == "keep":
                    must_exist.add(key)
                    continue

                if action == "apply":
                    if item.id in in_packing:
                        raise ImportProblem(
                            f"Item {row.item_no} ({source}) is in a packing list, so it cannot be replaced by a different order. "
                            "Remove it from the packing list first, or keep the system value", 409)
                    done = [(n, (item.cells or {}).get(n), data.get(n)) for n in (row.diff or {})]
                    merged = dict(data)
                    # คนละออเดอร์กับของเดิม จำนวนที่แพ็คจึงเริ่มตามไฟล์
                    item.imported_finished_qty = whole(derive_fields(data)["finished_qty"]) or 0
                else:
                    merged, done = _edited_cells(item, row, values_of(row))

                _write_values(item, merged)
                item.updated_at = now
                for name, old, new in done:
                    history(item, name, old, new)
                expected[key] = merged
                applied["conflict_applied"] += 1

        applied["conflict_skipped"] -= applied["conflict_applied"]

        for key in expected:
            must_exist.add(key)

        db.flush()

        # --- รายการที่ยังอยู่ในไฟล์: อัปเดตรอบล่าสุด และปลดป้าย "หาย" ---
        for (source, plan_year), item_nos in touched.items():
            for part in _chunks(item_nos):
                db.execute(
                    update(OrderItem)
                    .where(OrderItem.sheet_id == ids[(source, plan_year)], OrderItem.item_no.in_(part))
                    .values(last_batch_id=batch.id, missing=False)
                )

        # --- รายการที่หายจากไฟล์: ติดป้าย ไม่ลบ ---
        deleted = {}
        for (source, plan_year), group in _group(by_result.get("missing", [])).items():
            items = _load_existing(db, {(source, plan_year)})
            flagged = []
            for row in group:
                item = items.get((source, plan_year, row.item_no))
                if item is None or action_of(row) != "delete":
                    flagged.append(row.item_no)
                elif item.imported_finished_qty or item.id in in_packing:
                    # แพ็คไปแล้ว / อยู่ในใบ Packing List ลบไม่ได้ (ต้องเอาออกจากใบก่อน)
                    flagged.append(row.item_no)
                    applied["delete_skipped"].append(f"{source} item {row.item_no}")
                else:
                    deleted.setdefault((source, plan_year), []).append(row.item_no)
                    db.query(ItemHistory).filter(ItemHistory.item_id == item.id).delete(synchronize_session=False)
                    db.delete(item)
                    applied["missing_deleted"] += 1
            for part in _chunks(flagged):
                db.execute(
                    update(OrderItem)
                    .where(OrderItem.sheet_id == ids[(source, plan_year)], OrderItem.item_no.in_(part))
                    .values(missing=True)
                )
            applied["missing_flagged"] += len(flagged)

        _upsert_columns(db, batch, ids)
        db.flush()

        # --- ด่านสุดท้าย: อ่านกลับจากฐานข้อมูลเทียบกับไฟล์ ---
        _verify_written(db, expected, must_exist, ids)
        for (source, plan_year), item_nos in deleted.items():
            for part in _chunks(item_nos):
                if db.query(OrderItem.id).filter(
                    OrderItem.sheet_id == ids[(source, plan_year)], OrderItem.item_no.in_(part)
                ).first():
                    raise ImportProblem("Unable to delete the selected items", 500)

        batch.state = "committed"
        batch.committed_at = now
        batch.summary = {**(batch.summary or {}), "applied": applied, "verified_rows": len(expected)}

        db.query(ImportRow).filter(ImportRow.batch_id == batch.id).delete(synchronize_session=False)
        db.commit()
        return applied

    except Exception:
        db.rollback()
        raise


def cancel(db: Session, batch: ImportBatch):
    """ยกเลิกรอบที่รอยืนยัน: ลบรอบนี้และแถวไฟล์ทิ้ง (import_rows ลบตาม) คืนชื่อไฟล์ใน storage ที่ผู้เรียกต้องลบ"""
    if batch.state != "pending":
        raise ImportProblem("This import batch has already been saved or cancelled", 409)

    file = db.get(UploadedFile, batch.file_id)
    stored = file.stored_filename if file else None
    db.query(ImportRow).filter(ImportRow.batch_id == batch.id).delete(synchronize_session=False)
    db.delete(batch)
    if file:
        db.delete(file)
    db.commit()
    return stored


# ---------- ดูข้อมูลที่เก็บไว้ (เหมือน Excel) ----------

def display_cell(value):
    """ค่าในช่องสำหรับแสดงผล: วันที่เป็นข้อความ ISO สูตรแสดงค่าที่คำนวณไว้"""
    if is_formula_cell(value):
        value = value.get("v")
    if isinstance(value, dict):
        return next(iter(value.values()))
    return value


def sheet_view(db: Session, source: str, plan_year: int, offset: int, limit: int, include_hidden=True):
    """คอลัมน์ + แถวตามลำดับ Item เหมือนหน้า Excel (ค่า Finshed / Status Sent แสดงค่าปัจจุบันของระบบ)"""
    sheet = find_sheet(db, source, plan_year)
    sheet_id = sheet.id if sheet else -1
    columns = (
        db.query(SheetColumn)
        .filter(SheetColumn.sheet_id == sheet_id)
        .order_by(SheetColumn.present.desc(), SheetColumn.position)
        .all()
    )
    if not include_hidden:
        columns = [c for c in columns if not c.hidden]

    query = db.query(OrderItem).filter(OrderItem.sheet_id == sheet_id)
    total = query.count()
    items = query.order_by(OrderItem.item_no).offset(offset).limit(limit).all()
    finished = finished_of(db, [item.id for item in items])

    def live(item, key, value):
        if base_key(key) in SYSTEM_OWNED:
            return finished.get(item.id, 0)
        return display_cell(value)

    return {
        "total": total,
        "columns": [
            {"key": c.col_key, "header": c.header, "letter": c.letter, "position": c.position,
             "hidden": c.hidden, "formula": c.is_formula, "present": c.present}
            for c in columns
        ],
        "rows": [
            {
                "item_no": item.item_no,
                "missing": item.missing,
                "cells": {c.col_key: live(item, c.col_key, (item.cells or {}).get(c.col_key)) for c in columns},
            }
            for item in items
        ],
    }
