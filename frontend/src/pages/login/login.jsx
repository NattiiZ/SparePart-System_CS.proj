// หน้าเข้าสู่ระบบ / สมัคร / ขอรีเซ็ตรหัสผ่าน
import CheckedInput from "../../components/checked-input";
import ThemeToggle from "../../components/theme-toggle";
import { useEffect, useRef, useState } from "react";
import popupMotion from "../../utils/popup-motion";
import "../../styles/pages/login.css";
import {
  ENGLISH_NAME_ERROR,
  MAX_NAME,
  emailProblem,
  formatName,
  getErrorMessage,
  getRegisterRoles,
  isEnglishName,
  isValidEmail,
  login,
  nameProblem,
  submitPasswordResetRequest,
  submitRegisterRequest,
} from "../../services/api";
import {
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Briefcase,
  ChevronDown,
  Check,
} from "lucide-react";
import { ROLE_LABELS } from "../../config";

// ชื่อแผนกภาษาอังกฤษ (แปลงจากรหัส role เพื่อไม่ให้แสดงภาษาไทยจาก user_roles.name_th)
const roleLabel = (r) => ROLE_LABELS[String(r?.name || "").toLowerCase()] || r?.name || "-";

// dropdown เลือกแผนก (แทน <select> เดิมที่ตกแต่งรายการไม่ได้)
function RoleSelect({ roles, value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const selected = roles.find((r) => r.name === value);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="login-role-select">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`login-role-select-trigger ${open ? "login-role-select-trigger-open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Briefcase className="login-role-select-icon" />
        <span className={selected ? "login-role-select-value" : "login-role-select-placeholder"}>
          {selected ? roleLabel(selected) : "Select department"}
        </span>
        <ChevronDown className={`login-role-select-chevron ${open ? "login-chevron-open" : ""}`} />
      </button>

      {open && (
        <ul ref={popupMotion} data-menu="" role="listbox" className="login-role-select-menu">
          {!roles.length && <li className="login-role-select-empty">No departments available</li>}
          {/* ตัวเลือกเริ่มต้น = ยังไม่เลือก (ส่งคำขอไม่ได้) */}
          {roles.length > 0 && (
            <li>
              <button
                type="button"
                role="option"
                aria-selected={!selected}
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className={`login-role-select-option ${selected ? "" : "login-role-select-option-active"}`}
              >
                <span>Select department</span>
                {!selected && <Check className="login-role-select-check" />}
              </button>
            </li>
          )}
          {roles.map((r) => {
            const active = r.name === value;
            return (
              <li key={r.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(r.name);
                    setOpen(false);
                  }}
                  className={`login-role-select-option ${active ? "login-role-select-option-active" : ""}`}
                >
                  <span>{roleLabel(r)}</span>
                  {active && <Check className="login-role-select-check" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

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
  const [rememberMe, setRememberMe] = useState(false);

  const [regEmployeeId, setRegEmployeeId] = useState("");
  const [regFirstName, setRegFirstName] = useState("");
  const [regLastName, setRegLastName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regRole, setRegRole] = useState("");
  const [roles, setRoles] = useState([]);

  const [loading, setLoading] = useState(false);
  // ป็อปอัพยืนยัน / สำเร็จ: false หรือ "register" | "forgot"
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // โหลดรายการแผนกเมื่อเปิดฟอร์มสมัคร
  useEffect(() => {
    if (!isRegister || roles.length) return;
    getRegisterRoles()
      .then(setRoles)
      .catch((err) => setError(getErrorMessage(err, "Couldn't load departments")));
  }, [isRegister, roles.length]);


  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!username.trim()) {
      setError("Please enter your User ID");
      return;
    }

    if (!password.trim()) {
      setError("Please enter your password");
      return;
    }

    setLoading(true);

    try {
      onLogin(await login(username.trim(), password, rememberMe));
    } catch (err) {
      setError(getErrorMessage(err, "Sign in failed"));
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!fgEmployeeId.trim()) return setError("Please enter your User ID");
    if (!fgFirstName.trim() || !fgLastName.trim()) return setError("Please enter your first and last name");
    if (!isEnglishName(fgFirstName.trim()) || !isEnglishName(fgLastName.trim())) return setError(ENGLISH_NAME_ERROR);
    if (!fgEmail.trim()) return setError("Please enter your email");
    if (!isValidEmail(fgEmail.trim())) return setError("Invalid email format");

    // กด Enter ส่งโดยยังไม่ออกจากช่อง ชื่อยังไม่ถูกจัดรูปแบบ
    setFgFirstName(formatName(fgFirstName));
    setFgLastName(formatName(fgLastName));
    setConfirmOpen("forgot");
  };

  const confirmForgot = async () => {
    setLoading(true);

    try {
      await submitPasswordResetRequest({
        employeeId: fgEmployeeId.trim(),
        email: fgEmail.trim(),
        firstName: fgFirstName.trim(),
        lastName: fgLastName.trim(),
      });
      setConfirmOpen(false);
      setDoneOpen("forgot");
      setFgEmployeeId("");
      setFgEmail("");
      setFgFirstName("");
      setFgLastName("");
    } catch (err) {
      setConfirmOpen(false);
      setError(getErrorMessage(err, "Couldn't submit request. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!regEmployeeId.trim()) return setError("Please enter your User ID");
    if (!regFirstName.trim() || !regLastName.trim()) return setError("Please enter your first and last name");
    if (!isEnglishName(regFirstName.trim()) || !isEnglishName(regLastName.trim())) return setError(ENGLISH_NAME_ERROR);
    if (!regEmail.trim()) return setError("Please enter your email");
    if (!isValidEmail(regEmail.trim())) return setError("Invalid email format");
    if (!regRole) return setError("Please select a department");

    // ส่งแล้วส่งซ้ำไม่ได้ ให้ตรวจข้อมูลก่อน
    // กด Enter ส่งโดยยังไม่ออกจากช่อง ชื่อยังไม่ถูกจัดรูปแบบ
    setRegFirstName(formatName(regFirstName));
    setRegLastName(formatName(regLastName));
    setConfirmOpen("register");
  };

  const confirmRegister = async () => {
    setLoading(true);

    try {
      await submitRegisterRequest({
        employeeId: regEmployeeId.trim(),
        firstName: regFirstName.trim(),
        lastName: regLastName.trim(),
        email: regEmail.trim(),
        role: regRole,
      });
      setConfirmOpen(false);
      setDoneOpen("register");
      setRegEmployeeId("");
      setRegFirstName("");
      setRegLastName("");
      setRegEmail("");
      setRegRole("");
    } catch (err) {
      setConfirmOpen(false);
      setError(getErrorMessage(err, "Couldn't submit request. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  const backToLogin = () => {
    setDoneOpen(false);
    setIsRegister(false);
    setIsForgot(false);
    setError("");
    setSuccess("");
  };

  // ป็อปอัพสำเร็จ: กลับหน้าเข้าสู่ระบบอัตโนมัติ
  useEffect(() => {
    if (!doneOpen) return;
    const t = setTimeout(backToLogin, 5000);
    return () => clearTimeout(t);
  }, [doneOpen]);

  const selectedRole = roles.find((r) => r.name === regRole);

  return (
    <div className="login-page">
      {/* 1. วงแสงออร่าฟ้า Haier Brand Blue (#0C5CA8) เรืองแสงพื้นหลัง */}
      <div className="login-glow-1"></div>
      <div className="login-glow-2"></div>
      <div className="login-glow-3"></div>
      <ThemeToggle className="login-theme-toggle" />

      {/* 2. การ์ดหน้าต่างล็อกอิน */}
      <div className="login-card animate-in fade-in">
        {/* โลโก้และชื่อระบบ Spare Part System */}
        <div className="login-header">
          {/* โลโก้ + ชื่อระบบในบรรทัดเดียว (โลโก้ชุดเดียวกับเมนูซ้าย ใช้สีน้ำเงินเพราะวางบนการ์ดสีขาว) */}
          <div className="login-brand">
            <svg className="brand-mark login-logo-mark" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M32 5.5 L55 18.75 L32 32 L9 18.75 Z" fill="#93BFE8" />
              <path d="M9 18.75 L32 32 L32 58.5 L9 45.25 Z" fill="#0C5CA8" />
              <path d="M55 18.75 L55 45.25 L32 58.5 L32 32 Z" fill="#073F78" />
              <path d="M9 18.75 L32 32 L55 18.75 M32 32 L32 58.5" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
              <circle cx="32" cy="32" r="8.5" fill="#FFFFFF" />
              <circle cx="32" cy="32" r="4.6" fill="#0C5CA8" />
            </svg>
            <span className="login-brand-name">Spare Part System</span>
          </div>
          <h1
            key={isRegister ? "register" : isForgot ? "forgot" : "login"}
            className="login-title login-mode-switch-fade"
          >
            {isRegister ? "Request Access" : isForgot ? "Forgot Password" : "Sign In"}
          </h1>
          <p
            key={isRegister ? "register-sub" : isForgot ? "forgot-sub" : "login-sub"}
            className="login-subtitle login-mode-switch-fade"
          >
            {isRegister
              ? "Fill in your details to request Admin approval"
              : isForgot
              ? "Enter your account details to request Admin approval"
              : "Please sign in to continue."}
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
            className={`login-mode-tab ${
              !isRegister
                ? "login-mode-tab-active"
                : "login-mode-tab-idle"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setIsRegister(true);
              setError("");
              setSuccess("");
            }}
            className={`login-mode-tab ${
              isRegister
                ? "login-mode-tab-active"
                : "login-mode-tab-idle"
            }`}
          >
            Request Access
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
          <form key="forgot" onSubmit={handleForgot} noValidate className="login-register-form login-mode-switch-in">
            <div>
              <label className="login-register-field-label">User ID</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={50}
                value={fgEmployeeId}
                onChange={(e) => setFgEmployeeId(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="Employee ID"
                className="login-register-input-username"
              />
            </div>

            <div className="login-register-password-grid">
              <div>
                <label className="login-register-field-label">First Name</label>
                <CheckedInput
                  check={nameProblem}
                  format={formatName}
                  type="text"
                  value={fgFirstName}
                  onChange={(e) => setFgFirstName(e.target.value)}
                  placeholder="Somjit"
                  maxLength={MAX_NAME}
                  className="login-register-input-fullname"
                />
              </div>
              <div>
                <label className="login-register-field-label">Last Name</label>
                <CheckedInput
                  check={nameProblem}
                  format={formatName}
                  type="text"
                  value={fgLastName}
                  onChange={(e) => setFgLastName(e.target.value)}
                  placeholder="Jaidee"
                  maxLength={MAX_NAME}
                  className="login-register-input-fullname"
                />
              </div>
            </div>

            <div>
              <label className="login-register-field-label">Email</label>
              <CheckedInput
                check={emailProblem}
                type="email"
                value={fgEmail}
                onChange={(e) => setFgEmail(e.target.value)}
                placeholder="name@company.com"
                className="login-register-input-fullname"
              />
            </div>

            <button type="submit" disabled={loading} className="login-submit-button">
              <span>Submit Request</span>
              <ArrowRight className="login-icon" />
            </button>
          </form>
        ) : !isRegister ? (
          /* ============================================================== */
          /* 1. ฟอร์มเข้าสู่ระบบ (ธีม Haier Blue)                            */
          /* ============================================================== */
          <form key="login" onSubmit={handleSubmit} className="login-form login-mode-switch-in">
            {/* ช่องกรอกรหัสผู้ใช้งาน */}
            <div>
              <label className="login-field-label">
                User ID
              </label>
              <div className="login-input-wrap">
                <div className="login-input-icon-wrap">
                  <User className="login-icon" />
                </div>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Employee ID"
                  className="login-input-username"
                />
              </div>
            </div>

            {/* ช่องกรอกรหัสผ่าน */}
            <div>
              <label className="login-field-label">
                Password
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
                <span>Remember me</span>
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
                Forgot password?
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
                  Signing in...
                </span>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="login-icon" />
                </>
              )}
            </button>
          </form>
        ) : (
          /* ============================================================== */
          /* 2. ฟอร์มสมัครบัญชีใหม่                                          */
          /* ============================================================== */
          <form key="register" onSubmit={handleRegister} noValidate className="login-register-form login-mode-switch-in">
            <div>
              <label className="login-register-field-label">User ID</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={50}
                value={regEmployeeId}
                onChange={(e) => setRegEmployeeId(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="Employee ID"
                className="login-register-input-username"
              />
            </div>

            <div className="login-register-password-grid">
              <div>
                <label className="login-register-field-label">First Name</label>
                <CheckedInput
                  check={nameProblem}
                  format={formatName}
                  type="text"
                  value={regFirstName}
                  onChange={(e) => setRegFirstName(e.target.value)}
                  placeholder="Somjit"
                  maxLength={MAX_NAME}
                  className="login-register-input-fullname"
                />
              </div>
              <div>
                <label className="login-register-field-label">Last Name</label>
                <CheckedInput
                  check={nameProblem}
                  format={formatName}
                  type="text"
                  value={regLastName}
                  onChange={(e) => setRegLastName(e.target.value)}
                  placeholder="Jaidee"
                  maxLength={MAX_NAME}
                  className="login-register-input-fullname"
                />
              </div>
            </div>

            <div>
              <label className="login-register-field-label">Email</label>
              <CheckedInput
                check={emailProblem}
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="name@company.com"
                className="login-register-input-fullname"
              />
            </div>

            <div>
              <label className="login-register-field-label">Department</label>
              <RoleSelect roles={roles} value={regRole} onChange={setRegRole} />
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
                  Submitting...
                </span>
              ) : (
                <>
                  <span>Submit Request</span>
                  <ArrowRight className="login-icon" />
                </>
              )}
            </button>
          </form>
        )}

        {/* สลับไป-มาระหว่างเข้าสู่ระบบกับสมัครบัญชี */}
        <div className="login-switch-mode">
          {isForgot && !isRegister ? (
            <p className="login-switch-text">
              <button
                type="button"
                onClick={() => {
                  setIsForgot(false);
                  setError("");
                  setSuccess("");
                }}
                className="login-switch-button"
              >
                ← Back to Sign In
              </button>
            </p>
          ) : !isRegister ? (
            <p className="login-switch-text">
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(true);
                  setError("");
                  setSuccess("");
                }}
                className="login-switch-button"
              >
                Request Access
              </button>
            </p>
          ) : (
            <p className="login-switch-text">
              Already have an account?{" "}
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
                Sign In
              </button>
            </p>
          )}
        </div>

      </div>

      {confirmOpen && (
        <div ref={popupMotion} data-anim="" className="login-modal-backdrop">
          <div className="login-modal" role="dialog" aria-modal="true">
            <div className="login-modal-icon login-modal-icon-warn">
              <AlertCircle className="login-icon-lg" />
            </div>
            <h2 className="login-modal-title">Confirm Request</h2>
            <p className="login-modal-text">
              {confirmOpen === "forgot"
                ? "Please verify your information before confirming."
                : "Requests cannot be edited after submission. Please verify your details."}
            </p>
            {confirmOpen === "forgot" ? (
              <dl className="login-modal-summary">
                <dt>User ID</dt>
                <dd className="login-mono">{fgEmployeeId}</dd>
                <dt>Full Name</dt>
                <dd>{fgFirstName.trim()} {fgLastName.trim()}</dd>
                <dt>Email</dt>
                <dd>{fgEmail.trim()}</dd>
              </dl>
            ) : (
              <dl className="login-modal-summary">
                <dt>User ID</dt>
                <dd className="login-mono">{regEmployeeId}</dd>
                <dt>Full Name</dt>
                <dd>{regFirstName.trim()} {regLastName.trim()}</dd>
                <dt>Email</dt>
                <dd>{regEmail.trim()}</dd>
                <dt>Department</dt>
                <dd>{selectedRole ? roleLabel(selectedRole) : regRole}</dd>
              </dl>
            )}
            <div className="login-modal-actions">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={loading}
                className="login-modal-cancel"
              >
                Edit Details
              </button>
              <button
                type="button"
                onClick={confirmOpen === "forgot" ? confirmForgot : confirmRegister}
                disabled={loading}
                className="login-modal-confirm"
              >
                {loading ? "Submitting..." : "Confirm Submit"}
              </button>
            </div>
          </div>
        </div>
      )}

      {doneOpen && (
        <div ref={popupMotion} data-anim="" className="login-modal-backdrop">
          <div className="login-modal login-center" role="dialog" aria-modal="true">
            <div className="login-modal-icon login-modal-icon-success">
              <CheckCircle2 className="login-icon-lg" />
            </div>
            <h2 className="login-modal-title">Request Submitted</h2>
            <p className="login-modal-text">
              {doneOpen === "forgot"
                ? "Waiting for Admin approval to receive a password reset link."
                : "Waiting for Admin approval to receive a password setup link."}
            </p>
            <button type="button" onClick={backToLogin} className="login-modal-confirm login-full">
              Back to Sign In
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
