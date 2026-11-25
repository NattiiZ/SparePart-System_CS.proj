import React, { useState } from "react";
import {
  Lock,
  User,
  Eye,
  EyeOff,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { getErrorMessage, login, register } from "../services/api";

export default function LoginPage({ onLogin, notice }) {
  // สลับระหว่าง 'login' (เข้าสู่ระบบ) กับ 'register' (สมัครบัญชี)
  const [isRegister, setIsRegister] = useState(false);

  // ข้อมูลสำหรับเข้าสู่ระบบ (ตามที่ผู้ใช้แก้ไว้ 100% ไม่มีอิโมจิ)
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // ข้อมูลสำหรับสมัครบัญชี (ไม่มีอิโมจิ คลีน เรียบหรู)
  const [regFullName, setRegFullName] = useState("");
  const [regUsername, setRegUsername] = useState("");
  const [regStation, setRegStation] = useState("packing");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(notice || "");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!username.trim()) {
      setError("กรุณากรอกชื่อผู้ใช้งาน หรือรหัสพนักงาน");
      return;
    }

    if (!password.trim()) {
      setError("กรุณากรอกรหัสผ่าน");
      return;
    }

    setLoading(true);

    try {
      onLogin(await login(username.trim(), password, rememberMe));
    } catch (err) {
      setError(getErrorMessage(err, "เข้าสู่ระบบไม่สำเร็จ"));
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!regFullName.trim()) {
      setError("กรุณากรอกชื่อ - นามสกุล");
      return;
    }

    if (!regUsername.trim()) {
      setError("กรุณากรอกชื่อผู้ใช้งาน");
      return;
    }

    if (!regPassword.trim()) {
      setError("กรุณากรอกรหัสผ่าน");
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setError("รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน");
      return;
    }

    setLoading(true);

    try {
      const user = await register({
        username: regUsername.trim(),
        fullName: regFullName.trim(),
        password: regPassword,
        role: regStation,
      });

      // สมัครเสร็จ กลับไปหน้าเข้าสู่ระบบพร้อมกรอกชื่อให้
      setUsername(user.username);
      setPassword("");
      setRegPassword("");
      setRegConfirmPassword("");
      setIsRegister(false);
      setSuccess("สมัครบัญชีเรียบร้อยแล้ว กรุณาเข้าสู่ระบบ");
    } catch (err) {
      setError(getErrorMessage(err, "สมัครบัญชีไม่สำเร็จ"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#022c22] via-[#064e3b] to-[#043e2e] relative flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      {/* 1. วงแสงออร่ามรกตพื้นหลัง (Ambient Glowing Background) */}
      <div className="absolute -top-32 -right-32 w-96 h-96 bg-emerald-400/15 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute -bottom-32 -left-32 w-96 h-96 bg-teal-400/15 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-emerald-600/10 rounded-full blur-[120px] pointer-events-none"></div>

      {/* 2. การ์ดหน้าต่างล็อกอิน (Main Login Card) */}
      <div className="w-full max-w-md bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl shadow-emerald-950/70 border border-emerald-500/30 p-7 sm:p-9 relative z-10 animate-in fade-in zoom-in-95 duration-300">
        {/* โลโก้และชื่อระบบ */}
        <div className="text-center mb-6">
          <div className="w-14 h-14 bg-gradient-to-tr from-emerald-500 to-teal-400 text-white rounded-2xl flex items-center justify-center text-2xl font-black shadow-lg shadow-emerald-900/40 border border-emerald-300/30 mx-auto mb-3.5">
            X
          </div>
          <h1 className="text-2xl font-black text-slate-800 tracking-tight">
            {isRegister ? "สมัครบัญชีใหม่" : "เข้าสู่ระบบ"}
          </h1>
          <p className="text-xs text-emerald-800 font-semibold mt-0.5">
            Excel Hub • Sale & Packing Warehouse
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {isRegister
              ? "สร้างบัญชีผู้ใช้งานใหม่สำหรับเจ้าหน้าที่ในระบบ"
              : "ระบบจัดการไฟล์ Excel คำสั่งซื้อ และสถานีแพ็คสินค้า"}
          </p>
        </div>

        {/* แถบสลับแท็บ เข้าสู่ระบบ / สมัครบัญชี */}
        <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-2xl mb-5 border border-slate-200/80">
          <button
            type="button"
            onClick={() => {
              setIsRegister(false);
              setError("");
              setSuccess("");
            }}
            className={`py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              !isRegister
                ? "bg-white text-emerald-900 shadow-sm border border-slate-200/60"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            เข้าสู่ระบบ
          </button>
          <button
            type="button"
            onClick={() => {
              setIsRegister(true);
              setError("");
              setSuccess("");
            }}
            className={`py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              isRegister
                ? "bg-white text-emerald-900 shadow-sm border border-slate-200/60"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            สมัครบัญชีใหม่
          </button>
        </div>

        {/* กล่องข้อความแจ้งเตือนข้อผิดพลาด */}
        {error && (
          <div className="mb-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3.5 py-2.5 rounded-xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* กล่องแจ้งเตือนความสำเร็จ */}
        {success && (
          <div className="mb-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3.5 py-2.5 rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {!isRegister ? (
          /* ============================================================== */
          /* 1. ฟอร์มเข้าสู่ระบบ (ตามที่ผู้ใช้แก้ไว้ 100% ไม่มีอิโมจิ)            */
          /* ============================================================== */
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* ช่องกรอกชื่อผู้ใช้ / รหัสพนักงาน */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                ชื่อผู้ใช้งาน
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="เช่น admin หรือ รหัสพนักงาน"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 focus:border-emerald-600 focus:bg-white rounded-xl text-xs sm:text-sm text-slate-800 outline-none transition focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            </div>

            {/* ช่องกรอกรหัสผ่าน */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                รหัสผ่าน (Password)
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 focus:border-emerald-600 focus:bg-white rounded-xl text-xs sm:text-sm text-slate-800 outline-none transition focus:ring-2 focus:ring-emerald-500/20 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            
            {/* จดจำการเข้าสู่ระบบ & ลืมรหัสผ่าน */}
            <div className="flex items-center justify-between text-xs pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer select-none text-slate-600">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                />
                <span>จดจำการใช้งาน</span>
              </label>

              <button
                type="button"
                onClick={() => alert("กรุณาติดต่อผู้ดูแลระบบ (IT Support) เพื่อรีเซ็ตรหัสผ่าน")}
                className="text-emerald-700 hover:text-emerald-800 font-semibold hover:underline"
              >
                ลืมรหัสผ่าน?
              </button>
            </div>

            {/* ปุ่มส่งข้อมูลเข้าสู่ระบบ */}
            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white font-bold rounded-xl shadow-lg shadow-emerald-900/30 flex items-center justify-center gap-2 text-sm transition-all duration-200 cursor-pointer disabled:opacity-75 active:scale-[0.99]"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  กำลังเข้าสู่ระบบ...
                </span>
              ) : (
                <>
                  <span>เข้าสู่ระบบ</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          /* ============================================================== */
          /* 2. ฟอร์มสมัครบัญชีใหม่ (ไม่มีอิโมจิ คลีนตามที่ผู้ใช้ต้องการ)    */
          /* ============================================================== */
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                ชื่อ - นามสกุลจริง
              </label>
              <input
                type="text"
                value={regFullName}
                onChange={(e) => setRegFullName(e.target.value)}
                placeholder="เช่น สมชาย วิจิตรศิลป์"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 focus:border-emerald-600 focus:bg-white rounded-xl text-xs sm:text-sm text-slate-800 outline-none transition focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                ชื่อผู้ใช้งาน หรือ รหัสพนักงาน
              </label>
              <input
                type="text"
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value)}
                placeholder="เช่น 6560 หรือ somchai"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 focus:border-emerald-600 focus:bg-white rounded-xl text-xs sm:text-sm text-slate-800 outline-none transition focus:ring-2 focus:ring-emerald-500/20 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                แผนก / จุดประจำการ
              </label>
              <select
                value={regStation}
                onChange={(e) => setRegStation(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:border-emerald-600 focus:bg-white rounded-xl text-xs text-slate-700 outline-none cursor-pointer font-medium"
              >
                <option value="packing">เจ้าหน้าที่แพ็คสินค้า</option>
                <option value="warehouse">เจ้าหน้าที่ฝั่งขาย</option>
                
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  รหัสผ่าน
                </label>
                <input
                  type={showRegPassword ? "text" : "password"}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:border-emerald-600 focus:bg-white rounded-xl text-xs text-slate-800 outline-none transition focus:ring-2 focus:ring-emerald-500/20 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ยืนยันรหัสผ่าน
                </label>
                <input
                  type={showRegPassword ? "text" : "password"}
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:border-emerald-600 focus:bg-white rounded-xl text-xs text-slate-800 outline-none transition focus:ring-2 focus:ring-emerald-500/20 font-mono"
                />
              </div>
            </div>

            <div className="flex items-center text-xs pt-1">
              <label className="flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showRegPassword}
                  onChange={(e) => setShowRegPassword(e.target.checked)}
                  className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                />
                <span>แสดงรหัสผ่าน</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white font-bold rounded-xl shadow-lg shadow-emerald-900/30 flex items-center justify-center gap-2 text-sm transition-all duration-200 cursor-pointer disabled:opacity-75 active:scale-[0.99]"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  กำลังลงทะเบียน...
                </span>
              ) : (
                <>
                  <span>สมัครบัญชีผู้ใช้งาน</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* สลับไป-มาระหว่างเข้าสู่ระบบกับสมัครบัญชี */}
        <div className="mt-5 text-center">
          {!isRegister ? (
            <p className="text-xs text-slate-500">
              ยังไม่มีบัญชีผู้ใช้งาน?{" "}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(true);
                  setError("");
                  setSuccess("");
                }}
                className="font-bold text-emerald-700 hover:text-emerald-800 underline cursor-pointer"
              >
                สมัครบัญชีใหม่ที่นี่
              </button>
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              มีบัญชีผู้ใช้งานอยู่แล้ว?{" "}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(false);
                  setError("");
                  setSuccess("");
                }}
                className="font-bold text-emerald-700 hover:text-emerald-800 underline cursor-pointer"
              >
                กลับไปเข้าสู่ระบบ
              </button>
            </p>
          )}
        </div>

        {/* ส่วนล่างสุด: ป้ายความปลอดภัย */}
        <div className="mt-6 flex items-center justify-center gap-1.5 text-[10px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>256-Bit SSL Encrypted • Enterprise Warehouse Edition</span>
        </div>
      </div>
    </div>
  );
}
