import { useCallback, useState } from "react";
import { KeyRound, Monitor } from "lucide-react";
import { getDisplayKey, setDisplayKey } from "../services/api";
import DashboardPage from "./DashboardPage";

// หน้าจอแสดงผล /monitor สำหรับเปิดค้างบนจอ ไม่ต้องเข้าสู่ระบบ
// ใช้กุญแจของจอ (DISPLAY_API_KEY ใน backend/.env) ใส่ครั้งเดียว เครื่องจะจำไว้
// เปิดลิงก์ /monitor?key=<กุญแจ> ครั้งแรกได้เลย ระบบจะเก็บกุญแจแล้วลบออกจาก URL
function readKeyFromUrl() {
  const url = new URL(window.location.href);
  const key = url.searchParams.get("key");
  if (key) {
    setDisplayKey(key.trim());
    url.searchParams.delete("key");
    window.history.replaceState(null, "", url.pathname + url.search);
  }
  return getDisplayKey();
}

export default function MonitorPage() {
  const [key, setKey] = useState(readKeyFromUrl);
  const [input, setInput] = useState("");
  const [invalid, setInvalid] = useState(false);

  const handleInvalid = useCallback(() => {
    setDisplayKey("");
    setKey("");
    setInvalid(true);
  }, []);

  if (key) return <DashboardPage display onKeyInvalid={handleInvalid} />;

  const submit = (e) => {
    e.preventDefault();
    const value = input.trim();
    if (!value) return;
    setDisplayKey(value);
    setInvalid(false);
    setInput("");
    setKey(value);
  };

  return (
    <div className="min-h-screen bg-[#f4f6fa] flex items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm p-6 bg-white border border-slate-200 shadow-sm rounded-xl space-y-4">
        <div className="text-center">
          <Monitor className="w-9 h-9 mx-auto mb-2 text-[#0C5CA8]" />
          <h1 className="text-lg font-bold text-slate-800">ตั้งค่าหน้าจอแสดงผล</h1>
          <p className="mt-1 text-xs text-slate-500">
            ใส่กุญแจหน้าจอแสดงผลครั้งเดียว เครื่องนี้จะจำไว้และแสดงสรุปงานต่อเนื่องโดยไม่ต้องเข้าสู่ระบบ
          </p>
        </div>

        {invalid && (
          <p role="alert" className="px-3 py-2 text-xs text-red-700 border border-red-200 rounded-lg bg-red-50">
            กุญแจไม่ถูกต้อง หรือยังไม่ได้เปิดใช้หน้าจอแสดงผลในระบบ กรุณาติดต่อผู้ดูแลระบบ
          </p>
        )}

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600">กุญแจหน้าจอแสดงผล</span>
          <div className="relative">
            <KeyRound className="absolute w-4 h-4 -translate-y-1/2 left-3 top-1/2 text-slate-400" />
            <input
              type="password"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              autoComplete="off"
              className="w-full py-2.5 pl-9 pr-3 text-sm border rounded-lg outline-none border-slate-200 focus:border-[#0C5CA8] focus:ring-2 focus:ring-[#0C5CA8]/20"
              placeholder="วางกุญแจที่ได้จากผู้ดูแลระบบ"
            />
          </div>
        </label>

        <button
          type="submit"
          disabled={!input.trim()}
          className="w-full px-4 py-2.5 text-sm font-bold text-white bg-[#0C5CA8] rounded-lg hover:bg-[#0a4d8c] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          เริ่มแสดงผล
        </button>
      </form>
    </div>
  );
}
