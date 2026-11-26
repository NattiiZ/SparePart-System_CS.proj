import "../styles/LoginPage.css";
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

export default function LoginPage({ onLogin }) {
  // สลับระหว่าง 'login' (เข้าสู่ระบบ) กับ 'register' (สมัครบัญชี)
  const [isRegister, setIsRegister] = useState(false);

  // ข้อมูลสำหรับเข้าสู่ระบบ
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [station, setStation] = useState("admin"); // 'admin' | 'warehouse' | 'packing'
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // ข้อมูลสำหรับสมัครบัญชี
  const [regFullName, setRegFullName] = useState("");
  const [regUsername, setRegUsername] = useState("");
  const [regStation, setRegStation] = useState("packing");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");

    if (!username.trim()) {
      setError("กรุณากรอกชื่อผู้ใช้งาน หรือรหัสพนักงาน");
      return;
    }

    if (!password.trim()) {
      setError("กรุณากรอกรหัสผ่าน");
      return;
    }

    setLoading(true);

    // จำลองการตรวจสอบการเข้าสู่ระบบ
    setTimeout(() => {
      setLoading(false);
      onLogin({
        username: username.trim(),
        name: username.trim() === "admin" ? "Admin Staff" : username.trim(),
        role: station,
      });
    }, 600);
  };

  const handleRegister = (e) => {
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

    setTimeout(() => {
      setLoading(false);
      setSuccess("สมัครบัญชีเรียบร้อยแล้ว กำลังเข้าสู่ระบบ...");
      setTimeout(() => {
        onLogin({
          username: regUsername.trim(),
          name: regFullName.trim(),
          role: regStation,
        });
      }, 700);
    }, 500);
  };

  return (
    <div className="login-page">
      {/* 1. วงแสงออร่าฟ้า Haier Brand Blue (#0C5CA8) เรืองแสงพื้นหลัง */}
      <div className="login-glow-1"></div>
      <div className="login-glow-2"></div>
      <div className="login-glow-3"></div>

      {/* 2. การ์ดหน้าต่างล็อกอิน */}
      <div className="login-card animate-in fade-in">
        {/* โลโก้และชื่อระบบ Spare Part Tracking */}
        <div className="login-header">
          <div className="login-logo">
            SP
          </div>
          <h1 className="login-title">
            {isRegister ? "สมัครบัญชีใหม่" : "เข้าสู่ระบบ"}
          </h1>
          <p className="login-brand-name">
            Spare Part Tracking
          </p>
          <p className="login-subtitle">
            {isRegister
              ? "สร้างบัญชีผู้ใช้งานใหม่สำหรับเจ้าหน้าที่ในระบบ Haier"
              : "ระบบติดตามและจัดการคำสั่งซื้ออะไหล่ Haier"}
          </p>
        </div>

        {/* แถบสลับแท็บ เข้าสู่ระบบ / สมัครบัญชี (ไม่มีอิโมจิ) */}
        <div className="login-tabs">
          <button
            type="button"
            onClick={() => {
              setIsRegister(false);
              setError("");
              setSuccess("");
            }}
            className={`py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              !isRegister
                ? "bg-white text-[#0C5CA8] shadow-sm border border-slate-200/60"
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
                ? "bg-white text-[#0C5CA8] shadow-sm border border-slate-200/60"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            สมัครบัญชีใหม่
          </button>
        </div>

        {/* กล่องข้อความแจ้งเตือนข้อผิดพลาด */}
        {error && (
          <div className="login-alert-error">
            <AlertCircle className="login-alert-icon" />
            <span>{error}</span>
          </div>
        )}

        {/* กล่องแจ้งเตือนความสำเร็จ */}
        {success && (
          <div className="login-alert-success">
            <CheckCircle2 className="login-alert-success-icon" />
            <span>{success}</span>
          </div>
        )}

        {!isRegister ? (
          /* ============================================================== */
          /* 1. ฟอร์มเข้าสู่ระบบ (ธีม Haier Blue)                            */
          /* ============================================================== */
          <form onSubmit={handleSubmit} className="login-form">
            {/* ช่องกรอกชื่อผู้ใช้ */}
            <div>
              <label className="login-field-label">
                ชื่อผู้ใช้งาน
              </label>
              <div className="login-input-wrap">
                <div className="login-input-icon-wrap">
                  <User className="login-icon" />
                </div>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="เช่น admin หรือ รหัสพนักงาน"
                  className="login-input-username"
                />
              </div>
            </div>

            {/* ช่องกรอกรหัสผ่าน */}
            <div>
              <label className="login-field-label">
                รหัสผ่าน (Password)
              </label>
              <div className="login-input-wrap">
                <div className="login-input-icon-wrap">
                  <Lock className="login-icon" />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="login-input-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="login-toggle-password"
                >
                  {showPassword ? <EyeOff className="login-icon" /> : <Eye className="login-icon" />}
                </button>
              </div>
            </div>

            {/* จดจำการเข้าสู่ระบบ & ลืมรหัสผ่าน */}
            <div className="login-options-row">
              <label className="login-remember-label">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="login-checkbox"
                />
                <span>จดจำการใช้งาน</span>
              </label>

              <button
                type="button"
                onClick={() => alert("กรุณาติดต่อผู้ดูแลระบบ (IT Support) เพื่อรีเซ็ตรหัสผ่าน")}
                className="login-forgot-button"
              >
                ลืมรหัสผ่าน?
              </button>
            </div>

            {/* ปุ่มส่งข้อมูลเข้าสู่ระบบ สี Haier Blue #0C5CA8 */}
            <button
              type="submit"
              disabled={loading}
              className="login-submit-button"
            >
              {loading ? (
                <span className="login-spinner-wrap">
                  <svg className="login-spinner" viewBox="0 0 24 24" fill="none">
                    <circle className="login-spinner-track" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="login-spinner-head" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  กำลังเข้าสู่ระบบ...
                </span>
              ) : (
                <>
                  <span>เข้าสู่ระบบ</span>
                  <ArrowRight className="login-icon" />
                </>
              )}
            </button>
          </form>
        ) : (
          /* ============================================================== */
          /* 2. ฟอร์มสมัครบัญชีใหม่                                          */
          /* ============================================================== */
          <form onSubmit={handleRegister} className="register-form">
            <div>
              <label className="register-field-label">
                ชื่อ - นามสกุลจริง
              </label>
              <input
                type="text"
                value={regFullName}
                onChange={(e) => setRegFullName(e.target.value)}
                placeholder="เช่น สมชาย วิจิตรศิลป์"
                className="register-input-fullname"
              />
            </div>

            <div>
              <label className="register-field-label">
                ชื่อผู้ใช้งาน หรือ รหัสพนักงาน
              </label>
              <input
                type="text"
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value)}
                placeholder="เช่น 6560 หรือ somchai"
                className="register-input-username"
              />
            </div>

            <div>
              <label className="register-field-label">
                แผนก / จุดประจำการ
              </label>
              <select
                value={regStation}
                onChange={(e) => setRegStation(e.target.value)}
                className="login-select"
              >
                <option value="packing">เจ้าหน้าที่แพ็คสินค้า</option>
                <option value="warehouse">เจ้าหน้าที่ฝั่งขาย</option>
                <option value="admin">ผู้ดูแลระบบ (Admin System)</option>
              </select>
            </div>

            <div className="register-password-grid">
              <div>
                <label className="register-field-label">
                  รหัสผ่าน
                </label>
                <input
                  type={showRegPassword ? "text" : "password"}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="••••••••"
                  className="register-input-password"
                />
              </div>

              <div>
                <label className="register-field-label">
                  ยืนยันรหัสผ่าน
                </label>
                <input
                  type={showRegPassword ? "text" : "password"}
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="register-input-password"
                />
              </div>
            </div>

            <div className="register-options-row">
              <label className="register-show-password-label">
                <input
                  type="checkbox"
                  checked={showRegPassword}
                  onChange={(e) => setShowRegPassword(e.target.checked)}
                  className="login-checkbox"
                />
                <span>แสดงรหัสผ่าน</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="login-submit-button"
            >
              {loading ? (
                <span className="login-spinner-wrap">
                  <svg className="login-spinner" viewBox="0 0 24 24" fill="none">
                    <circle className="login-spinner-track" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="login-spinner-head" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  กำลังลงทะเบียน...
                </span>
              ) : (
                <>
                  <span>สมัครบัญชีผู้ใช้งาน</span>
                  <ArrowRight className="login-icon" />
                </>
              )}
            </button>
          </form>
        )}

        {/* สลับไป-มาระหว่างเข้าสู่ระบบกับสมัครบัญชี */}
        <div className="login-switch-mode">
          {!isRegister ? (
            <p className="login-switch-text">
              ยังไม่มีบัญชีผู้ใช้งาน?{" "}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(true);
                  setError("");
                  setSuccess("");
                }}
                className="login-switch-button"
              >
                สมัครบัญชีใหม่ที่นี่
              </button>
            </p>
          ) : (
            <p className="login-switch-text">
              มีบัญชีผู้ใช้งานอยู่แล้ว?{" "}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(false);
                  setError("");
                  setSuccess("");
                }}
                className="login-switch-button"
              >
                กลับไปเข้าสู่ระบบ
              </button>
            </p>
          )}
        </div>

      </div>
    </div>
  );
}
