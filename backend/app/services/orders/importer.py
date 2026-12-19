"""ขั้นตอนนำเข้าไฟล์ order: พักผลเปรียบเทียบ -> ผู้ใช้ตัดสินใจ -> บันทึก/ยกเลิก

ลำดับ
  1. stage()          อ่านไฟล์ เทียบกับ orders แล้วพักผลไว้ใน import_rows (ยังไม่แตะข้อมูลจริง)
  2. set_decisions()  เลือกช่องที่ "ทับค่าเดิม" ว่าจะใช้ค่าใหม่หรือคงเดิม (ค่าเริ่มต้น = คงเดิม)
  3. commit()         บันทึกทั้งชุดในธุรกรรมเดียว แล้วอ่านกลับมาตรวจว่าตรงกับที่ตั้งใจทุกช่อง  หรือ  cancel()

ด่านกันข้อมูลผิด
  - ไฟล์/แถวผิดรูปแบบ (blocked) บันทึกไม่ได้
  - ทุกแถวในไฟล์ต้องถูกจัดประเภทครบ ไม่เกินไม่ขาด (ตรวจตอน stage และตอน commit)
  - ตอน commit ตรวจว่าไม่มีรอบอื่นบันทึกแทรก (ล็อกกันกดพร้อมกัน)
  - เขียนเสร็จ อ่านกลับจากฐานข้อมูลเทียบ ถ้าไม่ตรงแม้ช่องเดียวยกเลิกทั้งธุรกรรม
  - ฐานข้อมูลมี CHECK / UNIQUE / FK กันอีกชั้น

จำนวนที่แพ็คไม่ได้มาจากไฟล์ มาจากใบ Packing List ที่ยืนยัน (view order_progress)
"""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import func, insert, select, update
from sqlalchemy.orm import Session

from app.models.order_import import Import, ImportRow, Order, OrderHistory, OrderProgress
from app.models.packing_list import PackingListItem
from app.services.orders.columns import FILE_COLUMNS, FIELDS, column_of
from app.services.orders.diff import compare, default_decision, summarize
from app.services.orders.reader import from_cells, order_cells, parse_input, read_orders, validate_fields


ADVISORY_LOCK_KEY = 4217001
CHUNK = 500
# แทรกเป็น INSERT หลายแถวต่อคำสั่ง ทีละก้อนเล็ก ไม่ใช้ executemany
# (เซิร์ฟเวอร์ DB ของโปรเจกต์ตัดการเชื่อมต่อเมื่อใช้ executemany แบบ pipeline หรือพารามิเตอร์เดี่ยวเกิน ~16KB)
INSERT_CHUNK = 50

DECISIONS = ("apply", "keep")
ACTIONS = {"changed": ("keep", "apply", "edit"), "conflict": ("keep", "apply", "edit"), "missing": ("keep", "delete")}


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
    return db.query(func.max(Import.id)).filter(Import.status == "committed").scalar()


def find_committed_by_hash(db: Session, digest: str):
    return db.query(Import).filter(Import.sha256 == digest, Import.status == "committed").first()


def insert_rows(db: Session, table, rows):
    for start in range(0, len(rows), INSERT_CHUNK):
        db.execute(insert(table).values(rows[start:start + INSERT_CHUNK]))


def _chunks(values):
    values = list(values)
    for start in range(0, len(values), CHUNK):
        yield values[start:start + CHUNK]


def _json_text(value):
    return None if value is None else json.dumps(value, ensure_ascii=False, sort_keys=True)


def _load_existing(db: Session, keys):
    """{(source, plan_year, item_no): Order} ของ (source, plan_year) ที่ระบุ"""
    existing = {}
    for source, plan_year in keys:
        for order in db.query(Order).filter(Order.source == source, Order.plan_year == plan_year):
            existing[(source, plan_year, order.item_no)] = order
    return existing


def finished_of(db: Session, order_ids):
    """{order_id: จำนวนที่แพ็คแล้ว} จาก view order_progress"""
    result = {}
    for part in _chunks(order_ids):
        for order_id, qty in db.query(OrderProgress.order_id, OrderProgress.finished_qty).filter(
            OrderProgress.order_id.in_(part)
        ):
            result[order_id] = qty or 0
    return result


# ---------- ขั้น 1: พักผลเปรียบเทียบ ----------

def stage(db: Session, imp: Import, path: Path, parsed=None) -> dict:
    """อ่านไฟล์แล้วพักผลเปรียบเทียบของการนำเข้านี้ (เรียกซ้ำได้ เพื่อเทียบใหม่กับข้อมูลล่าสุด)

    อ่านไฟล์ช้า ผู้เรียกที่มีธุรกรรมค้างควรอ่านเองก่อน (นอกธุรกรรม) แล้วส่ง parsed เข้ามา
    """
    if parsed is None:
        parsed = read_orders(path, imp.plan_year)
    existing = _load_existing(db, {(s.source, s.plan_year) for s in parsed.sheets})
    rows = compare(parsed, existing)

    classified = sum(1 for r in rows if r.result != "missing")
    in_file = sum(len(s.rows) for s in parsed.sheets)
    if classified != in_file:
        raise ImportProblem(f"Internal error: classified {classified} of {in_file} rows. Import aborted", 500)

    # คำตัดสินที่ผู้ใช้เลือกไว้แล้ว ให้คงไว้ตอนเทียบใหม่
    kept = {
        (r.source, r.item_no): r.decision
        for r in db.query(ImportRow).filter(ImportRow.import_id == imp.id, ImportRow.decision.isnot(None))
    }
    db.query(ImportRow).filter(ImportRow.import_id == imp.id).delete(synchronize_session=False)
    insert_rows(db, ImportRow.__table__, [
        {
            "import_id": imp.id, "source": r.source, "item_no": r.item_no, "row_no": r.row_no,
            "result": r.result, "data": r.data, "diff": r.diff, "messages": r.messages or None,
            "decision": kept.get((r.source, r.item_no), default_decision(r.diff)) if r.result == "changed" else None,
        }
        for r in rows
    ])

    counts = summarize(rows)
    imp.base_import_id = latest_committed_id(db)
    imp.blocked = counts["total"]["error"] > 0
    imp.summary = {
        **counts,
        "sheets": [
            {"source": s.source, "sheet": s.sheet, "plan_year": s.plan_year, "rows": len(s.rows),
             "weeks": sorted({r.fields["week"] for r in s.rows if r.fields.get("week")})}
            for s in parsed.sheets
        ],
        "file_warnings": [{"sheet": s.sheet, "message": m} for s in parsed.sheets for m in s.warnings],
    }
    db.flush()
    return imp.summary


# ---------- ขั้น 2: ตัดสินใจ ----------

def set_decisions(db: Session, imp: Import, all_changed=None, rows=None) -> int:
    """all_changed: ตั้งทุกแถว "เปลี่ยน" ทีเดียว / rows: [{"id":..., "decision":...}] รายแถว คืนจำนวนที่แก้"""
    if imp.status != "pending":
        raise ImportProblem("This import is not awaiting confirmation", 409)

    touched = 0
    base = db.query(ImportRow).filter(ImportRow.import_id == imp.id, ImportRow.result == "changed")
    if all_changed is not None:
        if all_changed not in DECISIONS:
            raise ImportProblem("decision must be apply or keep")
        touched += base.update({ImportRow.decision: all_changed}, synchronize_session=False)
    for entry in rows or []:
        if entry["decision"] not in DECISIONS:
            raise ImportProblem("decision must be apply or keep")
        touched += base.filter(ImportRow.id == entry["id"]).update(
            {ImportRow.decision: entry["decision"]}, synchronize_session=False
        )
    db.commit()
    return touched


# ---------- ขั้น 3: บันทึก / ยกเลิก ----------

def _lock(db: Session):
    # กันสองคนกดบันทึกพร้อมกัน
    if db.get_bind().dialect.name == "postgresql":
        db.execute(func.pg_advisory_xact_lock(ADVISORY_LOCK_KEY))


def _write(order: Order, cells: dict):
    for name, value in from_cells(cells).items():
        if name != "item_no":
            setattr(order, name, value)


def _checked(item_no, cells):
    """ตรวจค่าทั้งแถวก่อนเขียน (ค่าที่ผู้ใช้แก้เอง / ผสมกับค่าเดิม)"""
    errors = []
    validate_fields({**from_cells(cells), "item_no": item_no}, errors, [])
    if errors:
        raise ImportProblem(f"Item {item_no}: {'; '.join(errors)}")
    return cells


def _edited_cells(order, row, values):
    """ค่าเดิมของระบบ + ค่าที่ผู้ใช้กรอก แก้ได้เฉพาะคอลัมน์ที่ต่างกันในรอบนี้"""
    merged = order_cells(order)
    changed = []
    for name, text in (values or {}).items():
        col = column_of(name)
        if name not in (row.diff or {}) or col is None or col.owner != "file":
            raise ImportProblem(f"Item {row.item_no}: column {name} cannot be edited")
        try:
            new = parse_input(col, text)
        except ValueError as error:
            raise ImportProblem(f"Item {row.item_no}: {error}")
        old = merged.get(name)
        if new is None:
            merged.pop(name, None)
        else:
            merged[name] = new
        if old != new:
            changed.append((name, old, new))
    return _checked(row.item_no, merged), changed


def _verify_written(db: Session, plan_year, expected, must_exist):
    """อ่านกลับจากฐานข้อมูลโดยตรง เทียบกับสิ่งที่ตั้งใจเขียน

    expected:   {(source, item_no): cells} แถวที่เขียนหรือแก้ครั้งนี้ ต้องตรงทุกช่อง
    must_exist: {(source, item_no)} แถวที่ต้องมีอยู่หลังบันทึก
    """
    columns = [getattr(Order, name) for name in FIELDS]
    stored = {}
    by_source = {}
    for source, item_no in must_exist | set(expected):
        by_source.setdefault(source, []).append(item_no)
    for source, item_nos in by_source.items():
        for part in _chunks(item_nos):
            for values in db.execute(
                select(*columns).where(Order.source == source, Order.plan_year == plan_year, Order.item_no.in_(part))
            ):
                record = dict(zip(FIELDS, values))
                stored[(source, record["item_no"])] = order_cells(type("Row", (), record))

    missing = sorted(key for key in must_exist if key not in stored)
    if missing:
        raise ImportProblem(f"Read-back check failed: {len(missing)} item(s) not found (e.g. {missing[:3]})", 500)
    wrong = sorted(key for key, cells in expected.items() if stored.get(key) != cells)
    if wrong:
        raise ImportProblem(f"Read-back check failed: {len(wrong)} item(s) do not match (e.g. {wrong[:3]}). Save cancelled", 500)


def commit(db: Session, import_id: int, user_id=None, choices=None) -> dict:
    """บันทึกผลที่พักไว้เข้า orders ทั้งชุดในธุรกรรมเดียว คืนสรุปจำนวน

    choices = {"bulk": {result: action}, "rows": {row_id: {"action":..., "values": {...}}}}
      None = แบบเดิม (ช่องว่างเติมให้ ช่องที่ทับตาม decision, conflict ข้าม, missing ติดป้าย)
      มีค่า = ทำตามที่ผู้ใช้เลือก "keep" คือไม่แก้อะไรเลย
    """
    try:
        _lock(db)
        imp = db.get(Import, import_id, populate_existing=True)
        if not imp:
            raise ImportProblem("Import not found", 404)
        if imp.status != "pending":
            raise ImportProblem("This import has already been saved or cancelled", 409)
        if imp.blocked:
            raise ImportProblem("The file still has rows with errors. Fix the file and upload it again", 409)
        if latest_committed_id(db) != imp.base_import_id:
            raise ImportProblem("System data changed while awaiting confirmation (another import was saved first). Please compare again", 409)

        now = datetime.now(timezone.utc)
        year = imp.plan_year
        staged = db.query(ImportRow).filter(ImportRow.import_id == imp.id).all()
        by_result = {}
        for row in staged:
            by_result.setdefault(row.result, []).append(row)

        shown = (imp.summary or {}).get("total", {})
        for name in ("new", "same", "changed", "conflict", "error", "missing"):
            if len(by_result.get(name, [])) != shown.get(name, 0):
                raise ImportProblem(f"Staged results do not match the summary ({name}). Please compare again", 409)

        applied = {
            "new": 0, "changed_applied": 0, "changed_kept": 0, "fields_applied": 0, "fields_kept": 0,
            "same": len(by_result.get("same", [])),
            "conflict_skipped": len(by_result.get("conflict", [])),
            "missing_flagged": 0, "conflict_applied": 0, "missing_deleted": 0, "delete_skipped": [],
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
                return (row.decision or "keep") if row.result == "changed" else "keep"
            if action not in ACTIONS[row.result]:
                raise ImportProblem(f"Invalid action for {row.result}: {action}")
            return action

        def values_of(row):
            return (picked.get(row.id) or {}).get("values")

        expected, must_exist, touched = {}, set(), []

        def history(order, name, old, new):
            db.add(OrderHistory(
                order_id=order.id, field=name, old_value=_json_text(old), new_value=_json_text(new),
                source="import", import_id=imp.id, changed_by=user_id, changed_at=now,
            ))

        existing = _load_existing(db, {(r.source, year) for r in staged})

        def order_of(row):
            order = existing.get((row.source, year, row.item_no))
            if order is None:
                raise ImportProblem(f"Item {row.item_no} was removed from the system while awaiting confirmation. Please compare again", 409)
            return order

        # --- เพิ่มรายการใหม่ ---
        new_rows = []
        for row in by_result.get("new", []):
            cells = _checked(row.item_no, row.data or {})
            values = from_cells(cells)
            values.pop("item_no")
            new_rows.append({
                "source": row.source, "plan_year": year, "item_no": row.item_no, **values,
                "missing": False, "created_import_id": imp.id, "updated_import_id": imp.id,
                "created_at": now, "updated_at": now,
            })
            expected[(row.source, row.item_no)] = cells
            applied["new"] += 1
        insert_rows(db, Order.__table__, new_rows)

        # --- ไม่เปลี่ยน ---
        for row in by_result.get("same", []):
            touched.append((row.source, row.item_no))
            must_exist.add((row.source, row.item_no))

        # --- เปลี่ยน: fill ใส่เสมอ (แบบเดิม) / overwrite และ clear ตามที่ผู้ใช้เลือก ---
        for row in by_result.get("changed", []):
            order = order_of(row)
            key = (row.source, row.item_no)
            touched.append(key)
            action = action_of(row)
            if action == "edit":
                merged, done = _edited_cells(order, row, values_of(row))
                applied["fields_applied"] += len(done)
            else:
                merged, done = order_cells(order), []
                for name, (old, new, kind) in (row.diff or {}).items():
                    if action == "apply" or (choices is None and kind == "fill"):
                        if new is None:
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
            _write(order, _checked(row.item_no, merged))
            order.updated_at = now
            for name, old, new in done:
                history(order, name, old, new)
            expected[key] = merged
            applied["changed_applied"] += 1

        in_packing = {order_id for (order_id,) in db.query(PackingListItem.order_id)}

        # --- Sales Document / Material Code ไม่ตรง: คงของระบบ / ใช้ของไฟล์ทั้งแถว / กรอกเอง ---
        for row in by_result.get("conflict", []):
            order = order_of(row)
            key = (row.source, row.item_no)
            touched.append(key)
            action = action_of(row)
            if action == "keep":
                must_exist.add(key)
                continue
            if action == "apply":
                if order.id in in_packing:
                    raise ImportProblem(
                        f"Item {row.item_no} ({row.source}) is in a packing list, so it cannot be replaced by a different order. "
                        "Remove it from the packing list first, or keep the system value", 409)
                old_cells = order_cells(order)
                merged = _checked(row.item_no, dict(row.data or {}))
                done = [(n, old_cells.get(n), merged.get(n)) for n in (row.diff or {})]
            else:
                merged, done = _edited_cells(order, row, values_of(row))
            _write(order, merged)
            order.updated_at = now
            for name, old, new in done:
                history(order, name, old, new)
            expected[key] = merged
            applied["conflict_applied"] += 1
        applied["conflict_skipped"] -= applied["conflict_applied"]

        must_exist |= set(expected)
        db.flush()

        # --- รายการที่อยู่ในไฟล์: อัปเดตการนำเข้าล่าสุด และปลดป้าย "หาย" ---
        for source in {s for s, _ in touched}:
            for part in _chunks([n for s, n in touched if s == source]):
                db.execute(
                    update(Order)
                    .where(Order.source == source, Order.plan_year == year, Order.item_no.in_(part))
                    .values(updated_import_id=imp.id, missing=False)
                )

        # --- รายการที่หายจากไฟล์ (ใน WEEK ที่ไฟล์มี): ติดป้าย หรือลบตามที่เลือก ---
        deleted = []
        for row in by_result.get("missing", []):
            order = existing.get((row.source, year, row.item_no))
            if order is None:
                continue
            if action_of(row) == "delete":
                if order.id in in_packing:
                    applied["delete_skipped"].append(f"{row.source} item {row.item_no}")
                else:
                    db.delete(order)   # order_history ลบตาม (ON DELETE CASCADE)
                    deleted.append(order.id)
                    applied["missing_deleted"] += 1
                    continue
            order.missing = True
            applied["missing_flagged"] += 1
        db.flush()

        # --- ด่านสุดท้าย: อ่านกลับจากฐานข้อมูล ---
        _verify_written(db, year, expected, must_exist)
        if deleted and db.query(Order.id).filter(Order.id.in_(deleted)).first():
            raise ImportProblem("Unable to delete the selected items", 500)

        imp.status = "committed"
        imp.committed_at = now
        imp.committed_by = user_id
        imp.summary = {**(imp.summary or {}), "applied": applied, "verified_rows": len(expected)}
        db.query(ImportRow).filter(ImportRow.import_id == imp.id).delete(synchronize_session=False)
        db.commit()
        return applied

    except Exception:
        db.rollback()
        raise


def cancel(db: Session, imp: Import):
    """ยกเลิกการนำเข้าที่รอยืนยัน: ลบทิ้ง (import_rows ลบตาม) คืนชื่อไฟล์ใน storage ที่ผู้เรียกต้องลบ"""
    _lock(db)
    # อ่านสถานะใหม่หลังได้ lock กันลบรายการที่เพิ่งถูกบันทึก/ยกเลิกไปแล้ว
    status = db.execute(select(Import.status).where(Import.id == imp.id)).scalar()
    if status != "pending":
        db.rollback()
        raise ImportProblem("This import has already been saved or cancelled", 409)
    stored = imp.stored_filename
    db.delete(imp)
    db.commit()
    return stored


# ---------- ดูข้อมูลที่เก็บไว้ ----------

def display_cell(value):
    """ค่าใน cells สำหรับแสดงผล: วันที่เป็นข้อความ ISO"""
    if isinstance(value, dict):
        return next(iter(value.values()))
    return value


def sheet_view(db: Session, source: str, plan_year: int, offset: int, limit: int, include_hidden=True):
    """คอลัมน์ + แถวตามลำดับ Item (คอลัมน์ระบบแสดงค่าปัจจุบันของระบบ)"""
    from app.services.orders.view import system_values

    from app.services.orders.columns import columns_for
    columns = columns_for(source)
    query = db.query(Order).filter(Order.source == source, Order.plan_year == plan_year)
    total = query.count()
    orders = query.order_by(Order.item_no).offset(offset).limit(limit).all()
    extra = system_values(db, orders)

    return {
        "total": total,
        "columns": [
            {"key": c.header, "header": c.header, "letter": None, "position": i, "hidden": False,
             "formula": False, "present": True}
            for i, c in enumerate(columns, 1)
        ],
        "rows": [
            {
                "item_no": o.item_no,
                "missing": o.missing,
                "cells": {
                    c.header: (display_cell(order_cells(o).get(c.header)) if c.owner == "file" else extra[o.id].get(c.header))
                    for c in columns
                },
            }
            for o in orders
        ],
    }
