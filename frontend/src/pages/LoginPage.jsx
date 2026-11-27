import "../styles/LoginPage.css";
import React, { useEffect, useState } from "react";
import {
  getErrorMessage,
  getRegisterRoles,
  login,
  submitPasswordResetRequest,
  submitRegisterRequest,
} from "../services/api";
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

const ROLE_LABELS = {
  packer: "เจ้าหน้าที่แพ็คสินค้า",
  saler: "เจ้าหน้าที่ฝั่งขาย",
};

export default function LoginPage({ onLogin, notice }) {
  const [isRegister, setIsRegister] = useState(false);
  // ฟอร์มลืมรหัสผ่าน (อยู่ในแท็บเข้าสู่ระบบ)
  const [isForgot, setIsForgot] = useState(false);
  const [fgEmployeeId, setFgEmployeeId] = useState("");
  const [fgEmail, setFgEmail] = useState("");
  const [fgFirstName, setFgFirstName] = useState("");
  const [fgLastName, setFgLastName] = useState("");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [regEmployeeId, setRegEmployeeId] = useState("");
  const [regFirstName, setRegFirstName] = useState("");
  const [regLastName, setRegLastName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regRole, setRegRole] = useState("");
  const [roles, setRoles] = useState([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // โหลดรายการแผนกเมื่อเปิดฟอร์มสมัคร
  useEffect(() => {
    if (!isRegister || roles.length) return;
    getRegisterRoles()
      .then((list) => {
        setRoles(list);
        setRegRole((current) => current || list[0]?.name || "");
      })
      .catch((err) => setError(getErrorMessage(err, "โหลดรายการแผนกไม่สำเร็จ")));
  }, [isRegister, roles.length]);


  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!username.trim()) {
      setError("กรุณากรอกรหัสพนักงาน");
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
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!fgEmployeeId.trim()) return setError("กรุณากรอกรหัสพนักงาน");
    if (!fgFirstName.trim() || !fgLastName.trim()) return setError("กรุณากรอกชื่อและนามสกุล");
    if (!fgEmail.trim()) return setError("กรุณากรอกอีเมล");

    setLoading(true);

    try {
      const result = await submitPasswordResetRequest({
        employeeId: fgEmployeeId.trim(),
        email: fgEmail.trim(),
        firstName: fgFirstName.trim(),
        lastName: fgLastName.trim(),
      });
      setSuccess(result.message);
      setFgEmployeeId("");
      setFgEmail("");
      setFgFirstName("");
      setFgLastName("");
    } catch (err) {
      setError(getErrorMessage(err, "ส่งคำขอไม่สำเร็จ"));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!/^[0-9]{8,10}$/.test(regEmployeeId.trim())) return setError("รหัสพนักงานต้องเป็นตัวเลข 8-10 หลัก");
    if (!regFirstName.trim() || !regLastName.trim()) return setError("กรุณากรอกชื่อและนามสกุล");
    if (!regEmail.trim()) return setError("กรุณากรอกอีเมล");
    if (!regRole) return setError("กรุณาเลือกแผนก");

    setLoading(true);

    try {
      await submitRegisterRequest({
        employeeId: regEmployeeId.trim(),
        firstName: regFirstName.trim(),
        lastName: regLastName.trim(),
        email: regEmail.trim(),
        role: regRole,
      });
      setSuccess("ส่งคำขอแล้ว เมื่อผู้ดูแลระบบอนุมัติ จะได้รับลิงก์สำหรับตั้งรหัสผ่าน");
      setRegEmployeeId("");
      setRegFirstName("");
      setRegLastName("");
      setRegEmail("");
    } catch (err) {
      setError(getErrorMessage(err, "ส่งคำขอไม่สำเร็จ"));
    } finally {
      setLoading(false);
    }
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
            {isRegister ? "ขอบัญชีใหม่" : isForgot ? "ลืมรหัสผ่าน" : "เข้าสู่ระบบ"}
          </h1>
          <p className="login-brand-name">
            Spare Part Tracking
          </p>
          <p className="login-subtitle">
            {isRegister
              ? "ส่งคำขอบัญชีให้ผู้ดูแลระบบอนุมัติ"
              : isForgot
              ? "กรอกข้อมูลให้ตรงกับบัญชีเดิม ผู้ดูแลระบบจะตรวจสอบแล้วส่งลิงก์ตั้งรหัสผ่านใหม่ให้"
              : "ระบบติดตามและจัดการคำสั่งซื้ออะไหล่ Haier"}
          </p>
        </div>

        {/* แถบสลับแท็บ เข้าสู่ระบบ / สมัครบัญชี (ไม่มีอิโมจิ) */}
        <div className="login-tabs">
          <button
            type="button"
            onClick={() => {
              setIsRegister(false);
              setIsForgot(false);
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

        {notice && !error && (
          <div className="login-alert-error">
            <AlertCircle className="login-alert-icon" />
            <span>{notice}</span>
          </div>
        )}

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

        {!isRegister && isForgot ? (
          /* ============================================================== */
          /* ฟอร์มลืมรหัสผ่าน: กรอกข้อมูลเดิมให้แอดมินตรวจ                     */
          /* ============================================================== */
          <form onSubmit={handleForgot} className="register-form">
            <div>
              <label className="register-field-label">รหัสพนักงาน</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={fgEmployeeId}
                onChange={(e) => setFgEmployeeId(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="รหัสพนักงานของบัญชีเดิม"
                className="register-input-username"
              />
            </div>

            <div className="register-password-grid">
              <div>
                <label className="register-field-label">ชื่อ</label>
                <input
                  type="text"
                  value={fgFirstName}
                  onChange={(e) => setFgFirstName(e.target.value)}
                  className="register-input-fullname"
                />
              </div>
              <div>
                <label className="register-field-label">นามสกุล</label>
                <input
                  type="text"
                  value={fgLastName}
                  onChange={(e) => setFgLastName(e.target.value)}
                  className="register-input-fullname"
                />
              </div>
            </div>

            <div>
              <label className="register-field-label">อีเมลที่ใช้สมัคร</label>
              <input
                type="email"
                value={fgEmail}
                onChange={(e) => setFgEmail(e.target.value)}
                placeholder="name@company.com"
                className="register-input-fullname"
              />
            </div>

            <button type="submit" disabled={loading} className="login-submit-button">
              <span>{loading ? "กำลังส่งคำขอ..." : "ส่งคำขอรีเซ็ตรหัสผ่าน"}</span>
              {!loading && <ArrowRight className="login-icon" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsForgot(false);
                setError("");
                setSuccess("");
              }}
              className="login-switch-button"
            >
              กลับไปเข้าสู่ระบบ
            </button>
          </form>
        ) : !isRegister ? (
          /* ============================================================== */
          /* 1. ฟอร์มเข้าสู่ระบบ (ธีม Haier Blue)                            */
          /* ============================================================== */
          <form onSubmit={handleSubmit} className="login-form">
            {/* ช่องกรอกรหัสพนักงาน */}
            <div>
              <label className="login-field-label">
                รหัสพนักงาน
              </label>
              <div className="login-input-wrap">
                <div className="login-input-icon-wrap">
                  <User className="login-icon" />
                </div>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="รหัสพนักงาน"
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
                onClick={() => {
                  setIsForgot(true);
                  setError("");
                  setSuccess("");
                }}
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
              <label className="register-field-label">รหัสพนักงาน (ใช้เข้าสู่ระบบ)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={regEmployeeId}
                onChange={(e) => setRegEmployeeId(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="ตัวเลข 8-10 หลัก"
                className="register-input-username"
              />
            </div>

            <div className="register-password-grid">
              <div>
                <label className="register-field-label">ชื่อ</label>
                <input
                  type="text"
                  value={regFirstName}
                  onChange={(e) => setRegFirstName(e.target.value)}
                  placeholder="สมชาย"
                  className="register-input-fullname"
                />
              </div>
              <div>
                <label className="register-field-label">นามสกุล</label>
                <input
                  type="text"
                  value={regLastName}
                  onChange={(e) => setRegLastName(e.target.value)}
                  placeholder="วิจิตรศิลป์"
                  className="register-input-fullname"
                />
              </div>
            </div>

            <div>
              <label className="register-field-label">อีเมล</label>
              <input
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="name@company.com"
                className="register-input-fullname"
              />
            </div>

            <div>
              <label className="register-field-label">แผนก / จุดประจำการ</label>
              <select
                value={regRole}
                onChange={(e) => setRegRole(e.target.value)}
                className="login-select"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.name}>
                    {r.name_th || ROLE_LABELS[r.name] || r.name}
                  </option>
                ))}
              </select>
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
                  กำลังส่งคำขอ...
                </span>
              ) : (
                <>
                  <span>ส่งคำขอบัญชี</span>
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
                  setIsForgot(false);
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
