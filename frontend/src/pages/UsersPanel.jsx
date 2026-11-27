import { useEffect, useMemo, useState } from "react";
import { Power, Search } from "lucide-react";
import { getErrorMessage, getUsers, updateUser } from "../services/api";

const formatDate = (value) =>
  value ? new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";

// รายการผู้ใช้ทั้งหมด: เปิด/ปิดใช้งาน เปลี่ยนแผนก
export default function UsersPanel({ roles, onError }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    getUsers()
      .then((data) => !cancelled && setUsers(data))
      .catch((err) => !cancelled && onError(getErrorMessage(err, "โหลดรายชื่อผู้ใช้ไม่สำเร็จ")))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [onError]);

  const roleLabel = (code) => roles.find((r) => r.name === code)?.name_th || code;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter === "active" && !u.is_active) return false;
      if (statusFilter === "inactive" && u.is_active) return false;
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return [u.id, u.full_name, u.email].some((v) => v?.toLowerCase().includes(q));
    });
  }, [users, query, statusFilter, roleFilter]);

  const counts = useMemo(
    () => ({ all: users.length, active: users.filter((u) => u.is_active).length }),
    [users]
  );

  const run = async (id, action) => {
    setBusyId(id);
    onError("");
    try {
      await action();
    } catch (err) {
      onError(getErrorMessage(err, "ดำเนินการไม่สำเร็จ"));
    } finally {
      setBusyId(null);
    }
  };

  const replace = (updated) => setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));

  const toggleActive = (u) => {
    const msg = u.is_active
      ? `ปิดใช้งานบัญชี ${u.full_name}? ผู้ใช้จะถูกออกจากระบบทันทีและเข้าสู่ระบบไม่ได้`
      : `เปิดใช้งานบัญชี ${u.full_name}?`;
    if (!window.confirm(msg)) return;
    run(u.id, async () => replace(await updateUser(u.id, { is_active: !u.is_active })));
  };

  const changeRole = (u, role) => {
    if (role === u.role) return;
    if (!window.confirm(`เปลี่ยนแผนกของ ${u.full_name} เป็น ${roleLabel(role)}?`)) return;
    run(u.id, async () => replace(await updateUser(u.id, { role })));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute w-3.5 h-3.5 text-slate-400 left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหารหัส / ชื่อ / อีเมล"
            className="py-2 pr-3 text-xs bg-white border border-slate-200 rounded-xl pl-8 w-64"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl">
          <option value="all">ทุกสถานะ</option>
          <option value="active">ใช้งานอยู่</option>
          <option value="inactive">ปิดใช้งาน</option>
        </select>
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl">
          <option value="all">ทุกแผนก</option>
          {roles.map((r) => <option key={r.id} value={r.name}>{r.name_th}</option>)}
        </select>
        <span className="ml-auto text-xs text-slate-500">
          ใช้งานอยู่ {counts.active} / ทั้งหมด {counts.all} บัญชี
        </span>
      </div>

      <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl">
        <table className="w-full text-xs">
          <thead className="text-left text-slate-500 bg-slate-50">
            <tr>
              <th className="px-4 py-3">รหัสพนักงาน</th>
              <th className="px-4 py-3">ชื่อ - นามสกุล</th>
              <th className="px-4 py-3">อีเมล</th>
              <th className="px-4 py-3">แผนก</th>
              <th className="px-4 py-3">รหัสผ่าน</th>
              <th className="px-4 py-3">สถานะ</th>
              <th className="px-4 py-3">สร้างเมื่อ</th>
              <th className="px-4 py-3 text-right"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">กำลังโหลด...</td></tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">ไม่พบผู้ใช้</td></tr>
            )}
            {filtered.map((u) => {
              const busy = busyId === u.id;
              return (
                <tr key={u.id} className={`border-t border-slate-100 ${u.is_active ? "" : "bg-slate-50 text-slate-400"}`}>
                  <td className="px-4 py-3 font-mono">{u.id}</td>
                  <td className="px-4 py-3">{u.full_name}</td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3">
                    <select value={u.role} disabled={busy} onChange={(e) => changeRole(u, e.target.value)}
                      className="px-2 py-1 bg-white border border-slate-200 rounded-lg">
                      {roles.map((r) => <option key={r.id} value={r.name}>{r.name_th}</option>)}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    {u.has_password ? (
                      <span className="text-emerald-600">ตั้งแล้ว</span>
                    ) : (
                      <span className="text-amber-600">{u.pending_link ? "รอตั้งรหัสผ่าน" : "ยังไม่ได้ตั้ง"}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 font-bold rounded-full ${
                      u.is_active ? "text-emerald-700 bg-emerald-50" : "text-slate-500 bg-slate-200"
                    }`}>
                      {u.is_active ? "ใช้งานอยู่" : "ปิดใช้งาน"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(u.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button type="button" disabled={busy} onClick={() => toggleActive(u)}
                        className={`flex items-center gap-1 px-3 py-1.5 font-bold rounded-lg border disabled:opacity-50 cursor-pointer ${
                          u.is_active
                            ? "text-red-600 bg-red-50 border-red-200 hover:bg-red-100"
                            : "text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100"
                        }`}>
                        <Power className="w-3.5 h-3.5" /> {u.is_active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
