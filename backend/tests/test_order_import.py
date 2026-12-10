import os
import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("FILE_STORAGE", "local")

from openpyxl import Workbook
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.connection import Base
from app.models import order_import as m  # noqa: F401
from app.models.order_import import ImportBatch, ImportRow, ItemHistory, OrderItem, SheetColumn
from app.models.uploaded_file import UploadedFile
from app.services import order_import as svc
from app.services.order_reader import ReaderError, read_orders

HEAD = ["Item", "WEEK", "Create Date", "Req. Delivery date", "Sales Document", "Material Code",
        "Pending", "Finshed", "Status Sent", "Remark", "Remark", "Update"]
SAMPLE = Path(os.environ.get("ORDER_SAMPLE_DIR", r"C:/Users/natta/Downloads/CustomerService/copy"))


def row(item, week="W01", sd="100", mat="M1", qty=10, fin=0, sent=None, r1=None, r2=None, upd=None):
    return [item, week, datetime(2026, 1, 5), datetime(2026, 2, 9), sd, mat, qty, fin, sent, r1, r2, upd]


def make(path, rows, sheet="DOOR FOAM 2026", head=HEAD, hidden_col=None):
    wb = Workbook()
    ws = wb.active
    ws.title = sheet
    ws.append(["title"])
    ws.append(head)
    for r in rows:
        ws.append(r)
    if hidden_col:
        ws.column_dimensions[hidden_col].hidden = True
    wb.save(path)
    return Path(path)


class Base_(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def f(self, name):
        return os.path.join(self.tmp.name, name)

    def upload(self, path, name="a.xlsx"):
        b = ImportBatch(stored_filename=name, original_filename=name, file_size=1, lot_year=2026,
                        lot_week=1, state="pending", file_hash=svc.file_sha256(path))
        self.db.add(b)
        self.db.flush()
        svc.stage(self.db, b, path)
        self.db.commit()
        return b

    def item(self, no):
        return self.db.query(OrderItem).filter_by(item_no=no).one()


class ReaderTests(Base_):
    def test_all_columns_hidden_and_duplicate_headers(self):
        p = make(self.f("a.xlsx"), [row(1, r1="x", r2="y")], hidden_col="J")
        s = read_orders(p).sheets[0]
        keys = [c.key for c in s.columns]
        self.assertIn("Remark", keys)
        self.assertIn("Remark (2)", keys)
        self.assertTrue(next(c for c in s.columns if c.key == "Remark").hidden)
        self.assertEqual(s.rows[0].cells["Remark"], "x")
        self.assertEqual(s.rows[0].cells["Remark (2)"], "y")
        self.assertEqual(s.rows[0].cells["Create Date"], {"$d": "2026-01-05"})

    def test_errors_block(self):
        rows = [row(1), row(1), row(2, qty="abc"), row(3, qty=-1), row(None), row(5, sd=None)]
        rows[4][1:] = ["W01", datetime(2026, 1, 1), datetime(2026, 1, 2), "1", "M", 1, 0, None, None, None, None]
        rows.append(row(6, mat="#REF!"))
        s = read_orders(make(self.f("a.xlsx"), rows)).sheets[0]
        by = {r.row_no: r for r in s.rows}
        self.assertTrue(all(r.errors for r in s.rows if r.item_no in (1, 2, 3, 5)))
        self.assertTrue(by[7].errors)  # ไม่มี Item
        self.assertTrue(by[9].errors)  # ค่า error ของ Excel

    def test_warnings_do_not_block(self):
        r = row(1, week="w01")
        r[3] = datetime(2025, 1, 1)
        s = read_orders(make(self.f("a.xlsx"), [r])).sheets[0]
        self.assertFalse(s.rows[0].errors)
        self.assertEqual(len(s.rows[0].warnings), 2)

    def test_missing_required_column(self):
        head = [h for h in HEAD if h != "Material Code"]
        with self.assertRaises(ReaderError):
            read_orders(make(self.f("a.xlsx"), [], head=head))

    def test_no_target_sheet(self):
        with self.assertRaises(ReaderError):
            read_orders(make(self.f("a.xlsx"), [row(1)], sheet="Other"))

    def test_formula_kept_with_cached_value(self):
        wb = Workbook()
        ws = wb.active
        ws.title = "DOOR FOAM 2026"
        ws.append(["t"])
        ws.append(HEAD + ["Calc"])
        ws.append(row(1) + ["=G3*2"])
        wb.save(self.f("f.xlsx"))
        s = read_orders(Path(self.f("f.xlsx"))).sheets[0]
        cell = s.rows[0].cells["Calc"]
        self.assertEqual(cell["$f"], "=G3*2")  # ไม่มีค่าคำนวณเพราะไม่ได้ผ่าน Excel
        self.assertTrue(next(c for c in s.columns if c.key == "Calc").formula)


class ImportFlowTests(Base_):
    def test_first_import_new_and_idempotent(self):
        p = make(self.f("a.xlsx"), [row(1), row(2, sd="200")])
        b = self.upload(p)
        self.assertEqual(b.summary["total"]["new"], 2)
        applied = svc.commit(self.db, b.id)
        self.assertEqual(applied["new"], 2)
        self.assertEqual(self.db.query(OrderItem).count(), 2)
        self.assertEqual(self.db.query(UploadedFile).count(), 1)
        self.assertEqual(self.db.query(ImportRow).count(), 0)
        self.assertEqual(self.item(1).cells["Sales Document"], "100")
        # อัปไฟล์เดิมอีกครั้ง = ไม่มีอะไรเปลี่ยน
        b2 = self.upload(p, "b.xlsx")
        self.assertEqual(b2.summary["total"]["same"], 2)
        self.assertEqual(b2.summary["total"]["new"], 0)

    def test_pending_not_in_uploaded_files_and_cancel(self):
        b = self.upload(make(self.f("a.xlsx"), [row(1)]))
        self.assertEqual(self.db.query(UploadedFile).count(), 0)
        self.assertEqual(svc.cancel(self.db, b), "a.xlsx")
        self.assertEqual(self.db.query(OrderItem).count(), 0)
        with self.assertRaises(svc.ImportProblem):
            svc.commit(self.db, b.id)

    def test_blocked_cannot_commit(self):
        b = self.upload(make(self.f("a.xlsx"), [row(1), row(1)]))
        self.assertTrue(b.blocked)
        with self.assertRaises(svc.ImportProblem):
            svc.commit(self.db, b.id)
        self.assertEqual(self.db.query(OrderItem).count(), 0)

    def test_system_owned_not_overwritten_and_new_rows_added(self):
        b = self.upload(make(self.f("a.xlsx"), [row(1, fin=2, sent="X")]))
        svc.commit(self.db, b.id)
        it = self.item(1)
        it.finished_qty = 7
        it.status_sent = "Sent"
        self.db.commit()
        # ไฟล์ใหม่: Finshed/Status Sent ต่างกัน + มีแถวใหม่ + Update ขยับ
        p = make(self.f("b.xlsx"), [row(1, fin=0, sent=None, upd=datetime(2026, 3, 1)), row(2, sd="200")])
        b2 = self.upload(p, "b.xlsx")
        t = b2.summary["total"]
        # Finshed/Status Sent (ระบบเป็นเจ้าของ) และ Update (ไม่เทียบ) ต่างกัน = ยังนับว่าเหมือนเดิม
        self.assertEqual((t["new"], t["same"], t["changed"]), (1, 1, 0))
        svc.commit(self.db, b2.id)
        it = self.item(1)
        self.assertEqual(float(it.finished_qty), 7)
        self.assertEqual(it.status_sent, "Sent")
        self.assertEqual(self.db.query(OrderItem).count(), 2)

    def test_overwrite_defaults_keep_then_apply(self):
        svc.commit(self.db, self.upload(make(self.f("a.xlsx"), [row(1, qty=10)])).id)
        b = self.upload(make(self.f("b.xlsx"), [row(1, qty=99)]), "b.xlsx")
        r = self.db.query(ImportRow).filter_by(batch_id=b.id, result="changed").one()
        self.assertEqual(r.decision, "keep")
        svc.commit(self.db, b.id)
        self.assertEqual(float(self.item(1).order_qty), 10)
        b = self.upload(make(self.f("c.xlsx"), [row(1, qty=99)]), "c.xlsx")
        svc.set_decisions(self.db, b, all_changed="apply")
        svc.commit(self.db, b.id)
        it = self.item(1)
        self.assertEqual(float(it.order_qty), 99)
        self.assertEqual(it.cells["Pending"], 99)
        self.assertEqual(self.db.query(ItemHistory).filter_by(item_id=it.id, field="Pending").count(), 1)

    def test_conflict_skipped(self):
        svc.commit(self.db, self.upload(make(self.f("a.xlsx"), [row(1)])).id)
        b = self.upload(make(self.f("b.xlsx"), [row(1, sd="999")]), "b.xlsx")
        self.assertEqual(b.summary["total"]["conflict"], 1)
        svc.commit(self.db, b.id)
        self.assertEqual(self.item(1).sales_doc, "100")

    def test_missing_flagged_not_deleted_and_returns(self):
        svc.commit(self.db, self.upload(make(self.f("a.xlsx"), [row(1), row(2, sd="2")])).id)
        b = self.upload(make(self.f("b.xlsx"), [row(1)]), "b.xlsx")
        self.assertEqual(b.summary["total"]["missing"], 1)
        svc.commit(self.db, b.id)
        self.assertTrue(self.item(2).missing)
        b = self.upload(make(self.f("c.xlsx"), [row(1), row(2, sd="2")]), "c.xlsx")
        svc.commit(self.db, b.id)
        self.assertFalse(self.item(2).missing)

    def test_base_changed_conflict(self):
        p1 = make(self.f("a.xlsx"), [row(1)])
        p2 = make(self.f("b.xlsx"), [row(1), row(2, sd="2")])
        b1, b2 = self.upload(p1), self.upload(p2, "b.xlsx")
        svc.commit(self.db, b1.id)
        with self.assertRaises(svc.ImportProblem) as ctx:
            svc.commit(self.db, b2.id)
        self.assertEqual(ctx.exception.status_code, 409)
        svc.stage(self.db, self.db.get(ImportBatch, b2.id), p2)
        svc.commit(self.db, b2.id)
        self.assertEqual(self.db.query(OrderItem).count(), 2)

    def test_double_commit_rejected(self):
        b = self.upload(make(self.f("a.xlsx"), [row(1)]))
        svc.commit(self.db, b.id)
        with self.assertRaises(svc.ImportProblem):
            svc.commit(self.db, b.id)

    def test_verify_detects_mismatch(self):
        b = self.upload(make(self.f("a.xlsx"), [row(1)]))
        orig = svc._verify_written

        def tamper(db, expected, must_exist):
            db.execute(OrderItem.__table__.update().values(cells={"x": 1}))
            return orig(db, expected, must_exist)

        svc._verify_written = tamper
        try:
            with self.assertRaises(svc.ImportProblem):
                svc.commit(self.db, b.id)
        finally:
            svc._verify_written = orig
        self.assertEqual(self.db.query(OrderItem).count(), 0)
        self.assertEqual(self.db.get(ImportBatch, b.id).state, "pending")
        self.assertEqual(self.db.query(UploadedFile).count(), 0)

    def test_sheet_view_shows_live_system_values(self):
        svc.commit(self.db, self.upload(make(self.f("a.xlsx"), [row(1)])).id)
        it = self.item(1)
        it.finished_qty = 4
        self.db.commit()
        v = svc.sheet_view(self.db, "DOOR", 2026, 0, 10)
        self.assertEqual(v["rows"][0]["cells"]["Finshed"], 4)
        self.assertEqual(v["rows"][0]["cells"]["Create Date"], "2026-01-05")
        self.assertEqual(self.db.query(SheetColumn).count(), len(v["columns"]))


@unittest.skipUnless((SAMPLE / "Spare Part Tacking SP RF 2026_demo_week.xlsx").exists(), "no sample")
class RealFileTests(Base_):
    def test_real_files(self):
        a = SAMPLE / "Spare Part Tacking SP RF 2026_demo_week.xlsx"
        b = SAMPLE / "Spare Part Tacking SP RF 2026_add_Col.xlsx"
        b1 = self.upload(a, "a.xlsx")
        self.assertFalse(b1.blocked)
        self.assertEqual(b1.summary["total"]["new"], 704 + 3267)
        svc.commit(self.db, b1.id)
        self.assertEqual(self.db.query(OrderItem).count(), 3971)
        # ทุกแถวอ่านกลับต้องเท่าเดิม
        parsed = read_orders(a)
        for s in parsed.sheets:
            stored = {i.item_no: i.cells for i in self.db.query(OrderItem).filter_by(source=s.source)}
            for r in s.rows:
                self.assertEqual(stored[r.item_no], r.cells)
        b2 = self.upload(b, "b.xlsx")
        t = b2.summary["total"]
        self.assertEqual((t["new"], t["conflict"], t["missing"], t["error"]), (0, 0, 0, 0))


if __name__ == "__main__":
    unittest.main()


def _has_testclient():
    try:
        from fastapi.testclient import TestClient  # noqa
        return True
    except Exception:
        return False


@unittest.skipUnless(_has_testclient(), 'ไม่มีแพ็กเกจสำหรับ TestClient')
class HttpTests(Base_):
    def setUp(self):
        super().setUp()
        from types import SimpleNamespace
        from fastapi.testclient import TestClient
        from app.core.auth import get_current_user
        from app.database.connection import get_db
        from app.main import app
        from app.routers import order_import as router_mod
        from app.services import file_service

        self.upload_dir = Path(self.tmp.name) / "up"
        self.upload_dir.mkdir()
        self._old_dir = file_service.UPLOAD_DIR
        file_service.UPLOAD_DIR = self.upload_dir
        router_mod._tables_ready = False
        self.app = app
        maker = sessionmaker(bind=self.engine)

        def db():
            s = maker()
            try:
                yield s
            finally:
                s.close()

        app.dependency_overrides[get_db] = db
        app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(user_id="E1", full_name="Tester")
        self.client = TestClient(app)

    def tearDown(self):
        from app.services import file_service
        file_service.UPLOAD_DIR = self._old_dir
        self.app.dependency_overrides.clear()
        super().tearDown()

    def post(self, path, name="a.xlsx"):
        with open(path, "rb") as h:
            return self.client.post(
                "/imports/preview", data={"lot_year": "2026", "lot_week": "5"},
                files={"file": (name, h, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})

    def stored(self):
        return list(self.upload_dir.glob("*.xlsx"))

    def test_http_flow(self):
        p = make(self.f("a.xlsx"), [row(1), row(2, sd="2")])
        r = self.post(p)
        self.assertEqual(r.status_code, 200, r.text)
        bid = r.json()["id"]
        self.assertEqual(r.json()["state"], "pending")
        self.assertEqual(len(self.stored()), 1)
        self.assertEqual(self.db.query(UploadedFile).count(), 0)

        rows = self.client.get(f"/imports/{bid}/rows", params={"result": "new"}).json()
        self.assertEqual(rows["total"], 2)
        self.assertEqual(rows["rows"][0]["label"]["sales_doc"], "100")

        self.assertEqual(self.client.put(f"/imports/{bid}/decisions", json={"all_changed": "apply"}).status_code, 200)
        c = self.client.post(f"/imports/{bid}/commit")
        self.assertEqual(c.status_code, 200, c.text)
        self.assertEqual(c.json()["applied"]["new"], 2)
        self.db.expire_all()
        self.assertEqual(self.db.query(UploadedFile).count(), 1)

        s = self.client.get("/imports/sheet", params={"source": "DOOR", "year": 2026})
        self.assertEqual(s.status_code, 200, s.text)
        self.assertEqual(s.json()["total"], 2)
        self.assertEqual(self.client.get("/imports/").status_code, 200)
        self.assertEqual(self.client.get(f"/imports/{bid}").json()["state"], "committed")

        dup = self.post(p, "again.xlsx")
        self.assertEqual(dup.status_code, 409)
        self.assertEqual(len(self.stored()), 1)  # ไฟล์ซ้ำถูกลบทิ้ง

    def test_http_bad_file_and_cancel(self):
        bad = make(self.f("bad.xlsx"), [row(1)], head=[h for h in HEAD if h != "Material Code"])
        r = self.post(bad, "bad.xlsx")
        self.assertEqual(r.status_code, 400)
        self.assertTrue(r.json()["detail"]["errors"])
        self.assertEqual(self.stored(), [])

        ok = self.post(make(self.f("a.xlsx"), [row(1)]))
        bid = ok.json()["id"]
        self.assertEqual(len(self.stored()), 1)
        self.assertEqual(self.client.post(f"/imports/{bid}/cancel").status_code, 200)
        self.assertEqual(self.stored(), [])
        self.assertEqual(self.client.post(f"/imports/{bid}/commit").status_code, 409)

    def test_503_without_tables(self):
        from app.routers import order_import as router_mod
        Base.metadata.drop_all(self.engine, tables=[ImportRow.__table__])
        router_mod._tables_ready = False
        self.assertEqual(self.client.get("/imports/").status_code, 503)


class SyncTests(Base_):
    def setUp(self):
        super().setUp()
        from app.services import order_sync
        self.sync = order_sync
        order_sync._ready = False
        b = self.upload(make(self.f("a.xlsx"), [row(1, qty=10), row(2, sd="2", qty=5)]))
        svc.commit(self.db, b.id)
        self.fid = self.db.get(ImportBatch, b.id).file_id

    def page(self, sheet="DOOR FOAM 2026"):
        # รูปแบบเดียวกับ read_sheet: แถว 1 = title, 2 = header
        return {"active_sheet": sheet, "offset": 0, "header_row": 2, "rows": [
            ["title"] + [None] * 11, list(HEAD), row(1, fin=0), row(2, sd="2", fin=0)]}

    def test_overlay_uses_db_values(self):
        it = self.item(1)
        it.finished_qty, it.status_sent = 3, "Sent"
        self.db.commit()
        d = self.sync.overlay_preview(self.db, self.fid, self.page())
        self.assertEqual(d["rows"][2][7], 3)
        self.assertEqual(d["rows"][2][8], "Sent")
        self.assertEqual(d["rows"][3][7], 0)

    def test_overlay_skips_other_file(self):
        self.item(1).finished_qty = 3
        self.db.commit()
        d = self.sync.overlay_preview(self.db, self.fid + 1, self.page())
        self.assertEqual(d["rows"][2][7], 0)

    def test_apply_and_restore(self):
        line = {"row": 3, "item": 1, "so": "100", "part": "M1", "value": 4}
        out = self.sync.apply_packed(self.db, self.fid, "DOOR FOAM 2026", [line], "E1", "T")
        self.db.commit()
        self.assertEqual(out[0]["after"], 4)
        self.assertEqual(float(self.item(1).finished_qty), 4)
        line["value"] = 99  # เกิน Pending ต้องถูกจำกัด
        self.sync.apply_packed(self.db, self.fid, "DOOR FOAM 2026", [line])
        self.assertEqual(float(self.item(1).finished_qty), 10)
        line["value"] = 0
        self.sync.apply_packed(self.db, self.fid, "DOOR FOAM 2026", [line])
        self.assertEqual(float(self.item(1).finished_qty), 0)

    def test_apply_rejects_mismatch_and_writes_nothing(self):
        good = {"row": 3, "item": 1, "so": "100", "part": "M1", "value": 4}
        bad = {"row": 4, "item": 2, "so": "WRONG", "part": "M1", "value": 1}
        with self.assertRaises(ValueError):
            self.sync.apply_packed(self.db, self.fid, "DOOR FOAM 2026", [good, bad])
        self.db.rollback()
        self.assertEqual(float(self.item(1).finished_qty), 0)

    def test_apply_noop_for_non_import_file(self):
        line = {"row": 3, "item": 1, "so": "100", "part": "M1", "value": 4}
        self.assertEqual(self.sync.apply_packed(self.db, self.fid + 5, "DOOR FOAM 2026", [line]), [])


class WiringTests(Base_):
    """ปุ่มอัปเดิม + ยืนยัน/ยกเลิก packing ต้องเขียนทั้ง DB และไฟล์ Excel สอดคล้องกัน"""

    def setUp(self):
        super().setUp()
        import asyncio
        from types import SimpleNamespace
        from starlette.datastructures import Headers, UploadFile
        from app.models.packing_list import PackingList  # noqa
        from app.routers import files as files_router, packing as packing_router
        from app.services import file_service, order_sync
        Base.metadata.create_all(self.engine)
        order_sync._ready = False
        self.fr, self.pr, self.fs = files_router, packing_router, file_service
        self.up = Path(self.tmp.name) / "up"
        self.up.mkdir()
        self._old = file_service.UPLOAD_DIR
        file_service.UPLOAD_DIR = self.up
        self.user = SimpleNamespace(user_id="E1", id="E1", full_name="Tester")
        self.UploadFile, self.Headers, self.asyncio = UploadFile, Headers, asyncio

    def tearDown(self):
        self.fs.UPLOAD_DIR = self._old
        super().tearDown()

    def upload_btn(self, path, name="a.xlsx"):
        h = open(path, "rb")
        up = self.UploadFile(h, filename=name, headers=self.Headers({"content-type": "application/octet-stream"}))
        try:
            return self.asyncio.run(self.fr.upload_file(up, self.db, self.user))
        finally:
            h.close()

    def body(self, fid, value, item=1):
        P = self.pr
        return P.PackingBody(
            key="k1", file_id=fid, sheet="DOOR FOAM 2026", customer="c", po_no="p", so="100", week="W01",
            boxes=[P.PackingBox(items=[P.PackingItem(qty=value, haierPartNo="M1")])],
            lines=[P.PackingLine(row=3, item=item, so="100", haierPartNo="M1", pending=10, packed=value)])

    def excel_fin(self, fid):
        from app.services.excel_service import read_sheet
        f = self.db.get(UploadedFile, fid)
        with self.fs.open_stored_file(f.stored_filename) as p:
            return read_sheet(p, "DOOR FOAM 2026", 0, 50)["rows"][2][7]

    def test_upload_button_fills_db_and_shape_unchanged(self):
        f = self.upload_btn(make(self.f("a.xlsx"), [row(1, qty=10), row(2, sd="2")]))
        self.assertEqual(f.original_filename, "a.xlsx")
        self.assertEqual(self.db.query(OrderItem).count(), 2)
        self.assertEqual(self.db.query(UploadedFile).count(), 1)

    def test_upload_button_errors_are_plain_text_and_cleanup(self):
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as c:
            self.upload_btn(make(self.f("a.xlsx"), [row(1), row(1)]))
        self.assertIsInstance(c.exception.detail, str)
        self.assertIn("row", c.exception.detail)
        self.assertEqual(list(self.up.glob("*.xlsx")), [])
        self.assertEqual(self.db.query(OrderItem).count(), 0)
        p = make(self.f("b.xlsx"), [row(1)])
        self.upload_btn(p)
        with self.assertRaises(HTTPException) as c:
            self.upload_btn(p, "again.xlsx")
        self.assertEqual(c.exception.status_code, 409)
        self.assertEqual(len(list(self.up.glob("*.xlsx"))), 1)

    def test_confirm_reopen_keep_db_and_excel_in_step(self):
        f = self.upload_btn(make(self.f("a.xlsx"), [row(1, qty=10)]))
        it = self.item(1)
        it.finished_qty = 5  # DB ต่างจากไฟล์ Excel (ที่ยังเป็น 0)
        self.db.commit()
        self.pr.confirm_packing(self.body(f.id, 8), self.db, self.user)
        self.db.expire_all()
        self.assertEqual(float(self.item(1).finished_qty), 8)
        self.assertEqual(str(self.excel_fin(f.id)), "8")
        self.pr.reopen_packing(self.pr.KeyBody(key="k1"), self.db)
        self.db.expire_all()
        self.assertEqual(float(self.item(1).finished_qty), 5)  # คืนค่า DB เดิม ไม่ใช่ 0 จากไฟล์
        self.assertEqual(str(self.excel_fin(f.id)), "0")

    def test_confirm_mismatch_writes_nothing(self):
        from fastapi import HTTPException
        f = self.upload_btn(make(self.f("a.xlsx"), [row(1, qty=10)]))
        bad = self.body(f.id, 8)
        bad.lines[0].so = "WRONG"
        with self.assertRaises(HTTPException) as c:
            self.pr.confirm_packing(bad, self.db, self.user)
        self.assertEqual(c.exception.status_code, 409)
        self.db.expire_all()
        self.assertEqual(float(self.item(1).finished_qty), 0)
        self.assertEqual(str(self.excel_fin(f.id)), "0")

    def test_confirm_unknown_item_rejected(self):
        from fastapi import HTTPException
        f = self.upload_btn(make(self.f("a.xlsx"), [row(1, qty=10)]))
        with self.assertRaises(HTTPException):
            self.pr.confirm_packing(self.body(f.id, 8, item=999), self.db, self.user)
        self.db.expire_all()
        self.assertEqual(str(self.excel_fin(f.id)), "0")


class RouterDirectTests(Base_):
    """เรียกฟังก์ชัน endpoint ตรงๆ (ไม่ผ่าน HTTP) ด้วย UploadFile จริง ใช้ได้แม้ไม่มี TestClient"""

    def setUp(self):
        super().setUp()
        from types import SimpleNamespace
        from app.routers import order_import as r
        from app.services import file_service
        self.r, self.fs = r, file_service
        self.up = Path(self.tmp.name) / "up"
        self.up.mkdir()
        self._old = file_service.UPLOAD_DIR
        file_service.UPLOAD_DIR = self.up
        self.user = SimpleNamespace(user_id="E1", full_name="Tester")

    def tearDown(self):
        self.fs.UPLOAD_DIR = self._old
        super().tearDown()

    def preview(self, path, name="a.xlsx"):
        import asyncio
        from starlette.datastructures import Headers, UploadFile
        h = open(path, "rb")
        up = UploadFile(h, filename=name, headers=Headers({"content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}))
        try:
            return asyncio.run(self.r.preview_import(up, 2026, 5, self.db, self.user))
        finally:
            h.close()

    def stored(self):
        return list(self.up.glob("*.xlsx"))

    def test_flow(self):
        from fastapi import HTTPException
        p = make(self.f("a.xlsx"), [row(1), row(2, sd="2")])
        d = self.preview(p)
        self.assertEqual((d["state"], d["lot_week"]), ("pending", 5))
        self.assertEqual(len(self.stored()), 1)
        self.assertEqual(self.db.query(UploadedFile).count(), 0)
        self.assertEqual(self.db.get(ImportBatch, d["id"]).uploaded_by_id, "E1")
        rows = self.r.get_rows(d["id"], "new", None, 0, 200, self.db)
        self.assertEqual(rows["total"], 2)
        self.assertEqual(rows["rows"][0]["label"]["sales_doc"], "100")
        out = self.r.commit_batch(d["id"], self.db, self.user)
        self.assertEqual(out["applied"]["new"], 2)
        self.assertEqual(self.db.query(UploadedFile).count(), 1)
        v = self.r.view_sheet("DOOR", 2026, 0, 200, True, self.db)
        self.assertEqual(v["total"], 2)
        with self.assertRaises(HTTPException) as c:
            self.preview(p, "again.xlsx")
        self.assertEqual(c.exception.status_code, 409)
        self.assertEqual(len(self.stored()), 1)

    def test_bad_file_and_cancel(self):
        from fastapi import HTTPException
        bad = make(self.f("bad.xlsx"), [row(1)], head=[h for h in HEAD if h != "Material Code"])
        with self.assertRaises(HTTPException) as c:
            self.preview(bad, "bad.xlsx")
        self.assertEqual(c.exception.status_code, 400)
        self.assertTrue(c.exception.detail["errors"])
        self.assertEqual(self.stored(), [])
        d = self.preview(make(self.f("a.xlsx"), [row(1)]))
        self.assertEqual(len(self.stored()), 1)
        self.r.cancel_batch(d["id"], self.db)
        self.assertEqual(self.stored(), [])
        with self.assertRaises(HTTPException) as c:
            self.r.commit_batch(d["id"], self.db, self.user)
        self.assertEqual(c.exception.status_code, 409)


class ChoiceTests(Base_):
    """ผู้ใช้เลือกรายรายการ: คงเดิม / ใช้ค่าจากไฟล์ / กรอกเอง / ลบรายการที่หาย + เขียนไฟล์ให้ตรง"""

    def setUp(self):
        super().setUp()
        svc.commit(self.db, self.upload(make(self.f("a.xlsx"), [row(1, qty=10), row(2, sd="2"), row(3, sd="3")])).id)

    def rows_of(self, b, result):
        return {r.item_no: r for r in self.db.query(ImportRow).filter_by(batch_id=b.id, result=result)}

    def test_changed_keep_apply_edit(self):
        b = self.upload(make(self.f("b.xlsx"), [row(1, qty=20), row(2, sd="2", qty=30), row(3, sd="3", qty=40)]), "b.xlsx")
        ch = self.rows_of(b, "changed")
        svc.commit(self.db, b.id, choices={"rows": {
            ch[1].id: {"action": "keep"}, ch[2].id: {"action": "apply"},
            ch[3].id: {"action": "edit", "values": {"Pending": "7"}}}})
        self.assertEqual([float(self.item(i).order_qty) for i in (1, 2, 3)], [10, 30, 7])
        self.assertEqual(self.item(3).cells["Pending"], 7)

    def test_edit_invalid_rejected(self):
        b = self.upload(make(self.f("b.xlsx"), [row(1, qty=20), row(2, sd="2"), row(3, sd="3")]), "b.xlsx")
        r = self.rows_of(b, "changed")[1]
        with self.assertRaises(svc.ImportProblem):
            svc.commit(self.db, b.id, choices={"rows": {r.id: {"action": "edit", "values": {"Pending": "abc"}}}})
        with self.assertRaises(svc.ImportProblem):
            svc.commit(self.db, b.id, choices={"rows": {r.id: {"action": "edit", "values": {"WEEK": "W09"}}}})
        self.assertEqual(float(self.item(1).order_qty), 10)

    def test_conflict_keep_apply_edit(self):
        self.item(2).finished_qty = 3
        self.db.commit()
        b = self.upload(make(self.f("b.xlsx"), [row(1, sd="X1"), row(2, sd="X2", fin=1), row(3, mat="M9", sd="3")]), "b.xlsx")
        c = self.rows_of(b, "conflict")
        self.assertEqual(set(c), {1, 2, 3})
        svc.commit(self.db, b.id, choices={"rows": {
            c[1].id: {"action": "keep"}, c[2].id: {"action": "apply"},
            c[3].id: {"action": "edit", "values": {"Material Code": "M5"}}}})
        self.assertEqual(self.item(1).sales_doc, "100")
        self.assertEqual((self.item(2).sales_doc, float(self.item(2).finished_qty)), ("X2", 1))
        self.assertEqual(self.item(3).material_code, "M5")

    def test_missing_keep_delete_and_packed_guard(self):
        self.item(3).finished_qty = 2
        self.db.commit()
        b = self.upload(make(self.f("b.xlsx"), [row(1)]), "b.xlsx")
        m = self.rows_of(b, "missing")
        out = svc.commit(self.db, b.id, choices={"bulk": {"missing": "delete"}})
        self.assertEqual(out["missing_deleted"], 1)
        self.assertEqual(out["delete_skipped"], ["DOOR item 3"])
        self.assertEqual(self.db.query(OrderItem).filter_by(item_no=2).count(), 0)
        self.assertTrue(self.item(3).missing)
        self.assertTrue(m)

    def test_bad_action_rejected(self):
        b = self.upload(make(self.f("b.xlsx"), [row(1)]), "b.xlsx")
        with self.assertRaises(svc.ImportProblem):
            svc.commit(self.db, b.id, choices={"bulk": {"missing": "apply"}})

    def test_write_back_makes_file_match(self):
        from app.routers.order_import import _write_back
        from app.services.excel_service import read_sheet
        p = make(self.f("b.xlsx"), [row(1, qty=20), row(2, sd="X2"), row(3, sd="3")])
        b = self.upload(p, "b.xlsx")
        ch, c = self.rows_of(b, "changed"), self.rows_of(b, "conflict")
        svc.commit(self.db, b.id, choices={"rows": {ch[1].id: {"action": "keep"}, c[2].id: {"action": "keep"}}},
                   write_back=_write_back(p))
        rows = read_sheet(p, "DOOR FOAM 2026", 0, 50)["rows"]
        self.assertEqual(str(rows[2][6]), "10")      # Pending คงค่าระบบ
        self.assertEqual(str(rows[3][4]), "2")       # Sales Document คงค่าระบบ
        self.assertEqual(rows[3][2], read_sheet(p, "DOOR FOAM 2026", 0, 50)["rows"][3][2])


class NoticeTests(Base_):
    def test_unknown_column_ignored_with_warning(self):
        svc.commit(self.db, self.upload(make(self.f("a.xlsx"), [row(1)])).id)
        b = self.upload(make(self.f("b.xlsx"), [row(1) + ["x"], row(2, sd="2") + ["y"]], head=HEAD + ["Extra"]), "b.xlsx")
        t = b.summary["total"]
        self.assertEqual((t["same"], t["new"], t["changed"]), (1, 1, 0))
        self.assertTrue(any("Extra" in w["message"] for w in b.summary["file_warnings"]))
        svc.commit(self.db, b.id)
        self.assertNotIn("Extra", self.item(2).cells)
        self.assertFalse(self.db.query(SheetColumn).filter_by(col_key="Extra").count())

    def test_first_import_keeps_all_columns(self):
        b = self.upload(make(self.f("a.xlsx"), [row(1) + ["x"]], head=HEAD + ["Extra"]))
        svc.commit(self.db, b.id)
        self.assertEqual(self.item(1).cells["Extra"], "x")

    def test_system_owned_difference_warns(self):
        svc.commit(self.db, self.upload(make(self.f("a.xlsx"), [row(1)])).id)
        b = self.upload(make(self.f("b.xlsx"), [row(1, fin=1, sent="Sent")]), "b.xlsx")
        self.assertEqual(b.summary["total"]["same"], 1)
        msg = " ".join(w["message"] for w in b.summary["file_warnings"])
        self.assertIn("Item 1: Finshed 0 (file 1), Status Sent", msg)
        svc.commit(self.db, b.id)
        self.assertEqual(float(self.item(1).finished_qty), 0)
