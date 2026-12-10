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

ข้อมูลที่ระบบเป็นเจ้าของ (Finshed, Status Sent) ตั้งจากไฟล์เฉพาะตอนเพิ่มรายการใหม่
หลังจากนั้นไฟล์ทับไม่ได้
"""
import hashlib
import json
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

from sqlalchemy import func, insert, select, update
from sqlalchemy.orm import Session

from app.models.order_import import ImportBatch, ImportRow, ItemHistory, OrderItem, SheetColumn
from app.models.uploaded_file import UploadedFile
from app.services.order_diff import compare, default_decision, summarize
from app.services.order_reader import (
    ParsedRow, _validate_row, base_key, derive_fields, is_formula_cell, plain, read_orders,
)


ADVISORY_LOCK_KEY = 4217001
CHUNK = 500
# แทรกเป็น INSERT หลายแถวต่อคำสั่ง (VALUES (...),(...)) ทีละก้อนเล็ก ไม่ใช้ RETURNING และไม่ใช้ executemany
# เพราะเซิร์ฟเวอร์ DB ของโปรเจกต์นี้ (PostgreSQL 19.0 รุ่นทดลอง) ตัดการเชื่อมต่อเมื่อใช้ executemany (pipeline)
# หรือเมื่อมีพารามิเตอร์เดี่ยวเกิน ~16KB ดังนั้นห้ามเก็บ JSON ก้อนเดียวใหญ่ๆ ลงคอลัมน์เดียว
INSERT_CHUNK = 50

DECISIONS = ("apply", "keep")

# คอลัมน์ที่ระบบเป็นเจ้าของ ไม่ควรถูกกวาดไปเขียนทับใน cells ตอนแก้รายการ (cells เก็บค่าตามไฟล์ครั้งแรก)
TYPED_FROM_CELLS = ("sales_doc", "material_code", "week", "create_date", "req_date",
                    "order_qty", "customer_po", "order_type", "job")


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
        .filter(ImportBatch.file_hash == digest, ImportBatch.state == "committed", ImportBatch.file_id.isnot(None))
        .order_by(ImportBatch.id.desc())
        .first()
    )


def insert_rows(db: Session, table, rows):
    for start in range(0, len(rows), INSERT_CHUNK):
        db.execute(insert(table).values(rows[start:start + INSERT_CHUNK]))


def _json_text(value):
    return None if value is None else json.dumps(value, ensure_ascii=False, sort_keys=True)


# ---------- ขั้น 1: พักผลเปรียบเทียบ ----------

def _load_existing(db: Session, sheet_keys):
    existing = {}
    for source, plan_year in sheet_keys:
        for item in db.query(OrderItem).filter(
            OrderItem.source == source, OrderItem.plan_year == plan_year
        ):
            existing[(item.source, item.plan_year, item.item_no)] = item
    return existing


def _drop_unknown_columns(db: Session, sheet):
    """คอลัมน์ที่ระบบไม่รู้จัก (ไม่เคยมีในชีตนี้) ไม่รับเข้า ตัดออกจากไฟล์ที่อ่านได้ แล้วคืนข้อความเตือน

    ชีตที่ยังไม่เคยนำเข้า (ระบบยังไม่รู้จักคอลัมน์ใดเลย) รับทุกคอลัมน์
    """
    known = {
        c.col_key for c in db.query(SheetColumn).filter(
            SheetColumn.source == sheet.source, SheetColumn.plan_year == sheet.plan_year,
        )
    }
    if not known:
        return []

    present = {
        c.col_key for c in db.query(SheetColumn).filter(
            SheetColumn.source == sheet.source, SheetColumn.plan_year == sheet.plan_year,
            SheetColumn.present.is_(True),
        )
    }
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


def _system_owned_notes(parsed, existing):
    """Finshed / Status Sent ในไฟล์ต่างจากระบบ: ไม่อัปเดต ใช้ค่าของระบบ แค่แจ้งให้รู้"""
    notes = []
    for sheet in parsed.sheets:
        found = []
        for row in sheet.rows:
            item = existing.get((sheet.source, sheet.plan_year, row.item_no))
            if row.errors or item is None:
                continue
            fields = derive_fields(row.cells)
            fin_file = fields["finished_qty"] or Decimal("0")
            fin_sys = item.finished_qty or Decimal("0")
            sent_file, sent_sys = fields["status_sent"] or "", item.status_sent or ""
            parts = []
            if fin_file != fin_sys:
                parts.append(f"Finshed {_short(fin_sys)} (file {_short(fin_file)})")
            if sent_file.strip() != sent_sys.strip():
                parts.append(f"Status Sent {sent_sys or '-'} (file {sent_file or '-'})")
            if parts:
                found.append(f"Item {row.item_no}: {', '.join(parts)}")
        if found:
            shown = "; ".join(found[:10]) + (f"; and {len(found) - 10} more" if len(found) > 10 else "")
            notes.append({
                "sheet": sheet.sheet,
                "message": f"{len(found)} item(s) have different Finshed / Status Sent in the file. "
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
            *_system_owned_notes(parsed, existing),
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


def _typed(cells):
    """ค่าคอลัมน์ที่ใช้ค้นหา/กรอง จาก cells (ใช้ฟังก์ชันเดียวกับตอนอ่านไฟล์)"""
    fields = derive_fields(cells)
    return {name: fields[name] for name in TYPED_FROM_CELLS}


def _is_empty(value):
    return value is None or (isinstance(value, str) and not value.strip())


def _upsert_columns(db: Session, batch: ImportBatch):
    for sheet in (batch.summary or {}).get("sheets", []):
        existing = {
            c.col_key: c for c in db.query(SheetColumn).filter(
                SheetColumn.source == sheet["source"], SheetColumn.plan_year == sheet["plan_year"]
            )
        }
        in_file = set()
        for col in sheet["columns"]:
            in_file.add(col["key"])
            record = existing.get(col["key"])
            if record is None:
                record = SheetColumn(source=sheet["source"], plan_year=sheet["plan_year"], col_key=col["key"])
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


def _verify_written(db: Session, expected, must_exist):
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
            for item_no, cells in db.execute(
                select(OrderItem.item_no, OrderItem.cells).where(
                    OrderItem.source == source, OrderItem.plan_year == year,
                    OrderItem.item_no.in_(part),
                )
            ):
                stored[(source, year, item_no)] = cells

    missing = sorted(key for key in must_exist if key not in stored)
    if missing:
        raise ImportProblem(f"Read-back check failed: {len(missing)} item(s) not found in the database (e.g. {missing[:3]})", 500)

    wrong = sorted(key for key, cells in expected.items() if stored.get(key) != cells)
    if wrong:
        raise ImportProblem(
            f"Read-back check failed: {len(wrong)} item(s) written do not match the file (e.g. {wrong[:3]}). Save cancelled", 500
        )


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


def _file_patches(row, item, final_cells, include_system):
    """ช่องในไฟล์ที่ต้องเขียนทับ เพื่อให้ไฟล์ที่เก็บไว้ตรงกับค่าที่ระบบบันทึก"""
    data = row.data or {}
    patches = []
    for name in (row.diff or {}):
        if final_cells.get(name) != data.get(name):
            patches.append((row.source, row.plan_year, row.row_no, name, final_cells.get(name)))
    if include_system:
        for name in data.keys() | (item.cells or {}).keys():
            if base_key(name) in ("finshed", "finished"):
                patches.append((row.source, row.plan_year, row.row_no, name, float(item.finished_qty or 0)))
            elif base_key(name) == "status sent":
                patches.append((row.source, row.plan_year, row.row_no, name, item.status_sent))
    return patches


def commit(db: Session, batch_id: int, user_id=None, user_name=None, choices=None, write_back=None) -> dict:
    """บันทึกผลที่พักไว้เข้า order_items ทั้งชุดในธุรกรรมเดียว คืนสรุปจำนวน

    choices = {"bulk": {result: action}, "rows": {row_id: {"action":..., "values": {...}}}}
      None = แบบเดิม (ช่องว่างเติมให้ ช่องที่ทับตาม decision, conflict ข้าม, missing ติดป้าย)
      มีค่า = ทำตามที่ผู้ใช้เลือกเท่านั้น "keep" คือไม่แก้อะไรเลย
    write_back(batch, patches) ถูกเรียกก่อน commit เพื่อแก้ไฟล์ให้ตรงกับค่าที่บันทึก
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

        patches = []
        expected = {}     # แถวที่เขียนหรือแก้ครั้งนี้: ต้องอ่านกลับมาตรงทุกช่อง
        must_exist = set()
        touched = {}      # (source, plan_year) -> item_no ที่ยังอยู่ในไฟล์

        def history(item, field, old, new):
            db.add(ItemHistory(
                item_id=item.id, field=field,
                old_value=_json_text(old), new_value=_json_text(new),
                source="import", batch_id=batch.id,
                changed_by_id=user_id, changed_by_name=user_name, changed_at=now,
            ))

        # --- เพิ่มรายการใหม่ ---
        new_rows = []
        for row in by_result.get("new", []):
            cells = row.data or {}
            fields = derive_fields(cells)
            new_rows.append({
                "source": row.source, "plan_year": row.plan_year, "item_no": row.item_no,
                "cells": cells,
                **_typed(cells),
                "finished_qty": fields["finished_qty"] or Decimal("0"),
                "status_sent": fields["status_sent"],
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
                    OrderItem.source == source, OrderItem.plan_year == plan_year,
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

                if choices is not None:
                    patches += _file_patches(row, item, merged, include_system=False)

                if not done:
                    applied["changed_kept"] += 1
                    must_exist.add(key)
                    continue

                # สูตร (ค่าที่คำนวณไว้) รีเฟรชตามไฟล์ใหม่ เฉพาะแถวที่มีการแก้จริง
                for name, value in data.items():
                    if is_formula_cell(value):
                        merged[name] = value

                item.cells = merged
                for name, value in _typed(merged).items():
                    setattr(item, name, value)
                item.updated_at = now
                for name, old, new in done:
                    history(item, name, old, new)
                expected[key] = merged
                applied["changed_applied"] += 1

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
                    if choices is not None:
                        patches += _file_patches(row, item, item.cells or {}, include_system=True)
                    must_exist.add(key)
                    continue

                if action == "apply":
                    fields = derive_fields(data)
                    done = [(n, (item.cells or {}).get(n), data.get(n)) for n in (row.diff or {})]
                    merged = dict(data)
                    # คนละออเดอร์กับของเดิม จำนวนที่แพ็คและสถานะส่งจึงเริ่มตามไฟล์
                    item.finished_qty = fields["finished_qty"] or Decimal("0")
                    item.status_sent = fields["status_sent"]
                else:
                    merged, done = _edited_cells(item, row, values_of(row))
                    patches += _file_patches(row, item, merged, include_system=True)

                item.cells = merged
                for name, value in _typed(merged).items():
                    setattr(item, name, value)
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
                    .where(
                        OrderItem.source == source, OrderItem.plan_year == plan_year,
                        OrderItem.item_no.in_(part),
                    )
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
                elif item.finished_qty:
                    # แพ็คไปแล้วลบไม่ได้ ไม่งั้นยกเลิกใบ packing ภายหลังไม่ได้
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
                    .where(
                        OrderItem.source == source, OrderItem.plan_year == plan_year,
                        OrderItem.item_no.in_(part),
                    )
                    .values(missing=True)
                )
            applied["missing_flagged"] += len(flagged)

        _upsert_columns(db, batch)
        db.flush()

        # --- ด่านสุดท้าย: อ่านกลับจากฐานข้อมูลเทียบกับไฟล์ ---
        _verify_written(db, expected, must_exist)
        for (source, plan_year), item_nos in deleted.items():
            for part in _chunks(item_nos):
                if db.query(OrderItem.id).filter(
                    OrderItem.source == source, OrderItem.plan_year == plan_year, OrderItem.item_no.in_(part)
                ).first():
                    raise ImportProblem("Unable to delete the selected items", 500)

        # ไฟล์ขึ้นรายการไฟล์ของหน้าเว็บ (ที่ใช้เลือก "ไฟล์ล่าสุด") ตอนบันทึกจริงเท่านั้น
        if batch.stored_filename and not batch.file_id:
            uploaded = UploadedFile(
                original_filename=batch.original_filename or batch.stored_filename,
                stored_filename=batch.stored_filename,
                file_size=batch.file_size or 0,
                content_type=batch.content_type,
                week_no=batch.lot_week,
            )
            db.add(uploaded)
            db.flush()
            batch.file_id = uploaded.id

        batch.state = "committed"
        batch.committed_at = now
        batch.summary = {**(batch.summary or {}), "applied": applied, "verified_rows": len(expected)}

        db.query(ImportRow).filter(ImportRow.batch_id == batch.id).delete(synchronize_session=False)
        if write_back and patches:
            db.flush()
            write_back(batch, patches)
        db.commit()
        return applied

    except Exception:
        db.rollback()
        raise


def cancel(db: Session, batch: ImportBatch):
    """ยกเลิกรอบที่รอยืนยัน คืนชื่อไฟล์ใน storage ที่ผู้เรียกต้องลบ (ไม่ได้ขึ้นรายการไฟล์ จึงไม่มีใครใช้อีก)"""
    if batch.state != "pending":
        raise ImportProblem("This import batch has already been saved or cancelled", 409)

    stored = batch.stored_filename
    db.query(ImportRow).filter(ImportRow.batch_id == batch.id).delete(synchronize_session=False)
    batch.state = "cancelled"
    batch.stored_filename = None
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
    columns = (
        db.query(SheetColumn)
        .filter(SheetColumn.source == source, SheetColumn.plan_year == plan_year)
        .order_by(SheetColumn.present.desc(), SheetColumn.position)
        .all()
    )
    if not include_hidden:
        columns = [c for c in columns if not c.hidden]

    query = db.query(OrderItem).filter(OrderItem.source == source, OrderItem.plan_year == plan_year)
    total = query.count()
    items = query.order_by(OrderItem.item_no).offset(offset).limit(limit).all()

    def live(item, key, value):
        name = base_key(key)
        if name in ("finshed", "finished"):
            number = float(item.finished_qty or 0)
            return int(number) if number.is_integer() else number
        if name == "status sent" and item.status_sent is not None:
            return item.status_sent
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
