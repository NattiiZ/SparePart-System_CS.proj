// หน้าเข้าสู่ระบบ / สมัคร / ขอรีเซ็ตรหัสผ่าน
import ThemeToggle from "../../components/theme-toggle";
import { useEffect, useRef, useState } from "react";
import styles from "../../styles/pages/login.module.css";
import {
  MAX_NAME,
  getErrorMessage,
  getRegisterRoles,
  isValidEmail,
  login,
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
    <div ref={ref} className={styles.roleSelect}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`${styles.roleSelectTrigger} ${open ? styles.roleSelectTriggerOpen : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Briefcase className={styles.roleSelectIcon} />
        <span className={selected ? styles.roleSelectValue : styles.roleSelectPlaceholder}>
          {selected ? roleLabel(selected) : "Select department"}
        </span>
        <ChevronDown className={`${styles.roleSelectChevron} ${open ? styles.chevronOpen : ""}`} />
      </button>

      {open && (
        <ul role="listbox" className={styles.roleSelectMenu}>
          {!roles.length && <li className={styles.roleSelectEmpty}>No departments available</li>}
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
                  className={`${styles.roleSelectOption} ${active ? styles.roleSelectOptionActive : ""}`}
                >
                  <span>{roleLabel(r)}</span>
                  {active && <Check className={styles.roleSelectCheck} />}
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
      .then((list) => {
        setRoles(list);
        setRegRole((current) => current || list[0]?.name || "");
      })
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

    if (!/^[0-9]{8}$/.test(fgEmployeeId.trim())) return setError("User ID must be 8 digits");
    if (!fgFirstName.trim() || !fgLastName.trim()) return setError("Please enter your first and last name");
    if (!fgEmail.trim()) return setError("Please enter your email");
    if (!isValidEmail(fgEmail.trim())) return setError("Invalid email format");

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

    if (!/^[0-9]{8}$/.test(regEmployeeId.trim())) return setError("User ID must be 8 digits");
    if (!regFirstName.trim() || !regLastName.trim()) return setError("Please enter your first and last name");
    if (!regEmail.trim()) return setError("Please enter your email");
    if (!isValidEmail(regEmail.trim())) return setError("Invalid email format");
    if (!regRole) return setError("Please select a department");

    // ส่งแล้วส่งซ้ำไม่ได้ ให้ตรวจข้อมูลก่อน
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
    <div className={styles.loginPage}>
      {/* 1. วงแสงออร่าฟ้า Haier Brand Blue (#0C5CA8) เรืองแสงพื้นหลัง */}
      <div className={styles.loginGlow1}></div>
      <div className={styles.loginGlow2}></div>
      <div className={styles.loginGlow3}></div>
      <ThemeToggle className={styles.loginThemeToggle} />

      {/* 2. การ์ดหน้าต่างล็อกอิน */}
      <div className={`${styles.loginCard} animate-in fade-in`}>
        {/* โลโก้และชื่อระบบ Spare Part System */}
        <div className={styles.loginHeader}>
          {/* โลโก้ + ชื่อระบบในบรรทัดเดียว (โลโก้ชุดเดียวกับเมนูซ้าย ใช้สีน้ำเงินเพราะวางบนการ์ดสีขาว) */}
          <div className={styles.loginBrand}>
            <svg className={`brand-mark ${styles.loginLogoMark}`} viewBox="0 0 64 64" aria-hidden="true">
              <path d="M32 5.5 L55 18.75 L32 32 L9 18.75 Z" fill="#93BFE8" />
              <path d="M9 18.75 L32 32 L32 58.5 L9 45.25 Z" fill="#0C5CA8" />
              <path d="M55 18.75 L55 45.25 L32 58.5 L32 32 Z" fill="#073F78" />
              <path d="M9 18.75 L32 32 L55 18.75 M32 32 L32 58.5" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
              <circle cx="32" cy="32" r="8.5" fill="#FFFFFF" />
              <circle cx="32" cy="32" r="4.6" fill="#0C5CA8" />
            </svg>
            <span className={styles.loginBrandName}>Spare Part System</span>
          </div>
          <h1
            key={isRegister ? "register" : isForgot ? "forgot" : "login"}
            className={`${styles.loginTitle} ${styles.modeSwitchFade}`}
          >
            {isRegister ? "Request Access" : isForgot ? "Forgot Password" : "Sign In"}
          </h1>
          <p
            key={isRegister ? "register-sub" : isForgot ? "forgot-sub" : "login-sub"}
            className={`${styles.loginSubtitle} ${styles.modeSwitchFade}`}
          >
            {isRegister
              ? "Fill in your details to request Admin approval"
              : isForgot
              ? "Enter your account details to request Admin approval"
              : "Please sign in to continue."}
          </p>
        </div>

        {/* แถบสลับแท็บ เข้าสู่ระบบ / สมัครบัญชี (ไม่มีอิโมจิ) */}
        <div className={styles.loginTabs}>
          <button
            type="button"
            onClick={() => {
              setIsRegister(false);
              setIsForgot(false);
              setError("");
              setSuccess("");
            }}
            className={`${styles.modeTab} ${
              !isRegister
                ? styles.modeTabActive
                : styles.modeTabIdle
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
            className={`${styles.modeTab} ${
              isRegister
                ? styles.modeTabActive
                : styles.modeTabIdle
            }`}
          >
            Request Access
          </button>
        </div>

        {notice && !error && (
          <div className={styles.loginAlertError}>
            <AlertCircle className={styles.loginAlertIcon} />
            <span>{notice}</span>
          </div>
        )}

        {/* กล่องข้อความแจ้งเตือนข้อผิดพลาด */}
        {error && (
          <div className={styles.loginAlertError}>
            <AlertCircle className={styles.loginAlertIcon} />
            <span>{error}</span>
          </div>
        )}

        {/* กล่องแจ้งเตือนความสำเร็จ */}
        {success && (
          <div className={styles.loginAlertSuccess}>
            <CheckCircle2 className={styles.loginAlertSuccessIcon} />
            <span>{success}</span>
          </div>
        )}

        {!isRegister && isForgot ? (
          /* ============================================================== */
          /* ฟอร์มลืมรหัสผ่าน: กรอกข้อมูลเดิมให้แอดมินตรวจ                     */
          /* ============================================================== */
          <form key="forgot" onSubmit={handleForgot} className={`${styles.registerForm} ${styles.modeSwitchIn}`}>
            <div>
              <label className={styles.registerFieldLabel}>User ID</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={fgEmployeeId}
                onChange={(e) => setFgEmployeeId(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="8-digit number"
                className={styles.registerInputUsername}
              />
            </div>

            <div className={styles.registerPasswordGrid}>
              <div>
                <label className={styles.registerFieldLabel}>First Name</label>
                <input
                  type="text"
                  value={fgFirstName}
                  onChange={(e) => setFgFirstName(e.target.value)}
                  placeholder="First name"
                  maxLength={MAX_NAME}
                  className={styles.registerInputFullname}
                />
              </div>
              <div>
                <label className={styles.registerFieldLabel}>Last Name</label>
                <input
                  type="text"
                  value={fgLastName}
                  onChange={(e) => setFgLastName(e.target.value)}
                  placeholder="Last name"
                  maxLength={MAX_NAME}
                  className={styles.registerInputFullname}
                />
              </div>
            </div>

            <div>
              <label className={styles.registerFieldLabel}>Email</label>
              <input
                type="email"
                value={fgEmail}
                onChange={(e) => setFgEmail(e.target.value)}
                placeholder="name@company.com"
                className={styles.registerInputFullname}
              />
            </div>

            <button type="submit" disabled={loading} className={styles.loginSubmitButton}>
              <span>Submit Request</span>
              <ArrowRight className={styles.loginIcon} />
            </button>
          </form>
        ) : !isRegister ? (
          /* ============================================================== */
          /* 1. ฟอร์มเข้าสู่ระบบ (ธีม Haier Blue)                            */
          /* ============================================================== */
          <form key="login" onSubmit={handleSubmit} className={`${styles.loginForm} ${styles.modeSwitchIn}`}>
            {/* ช่องกรอกรหัสผู้ใช้งาน */}
            <div>
              <label className={styles.loginFieldLabel}>
                User ID
              </label>
              <div className={styles.loginInputWrap}>
                <div className={styles.loginInputIconWrap}>
                  <User className={styles.loginIcon} />
                </div>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="User ID"
                  className={styles.loginInputUsername}
                />
              </div>
            </div>

            {/* ช่องกรอกรหัสผ่าน */}
            <div>
              <label className={styles.loginFieldLabel}>
                Password
              </label>
              <div className={styles.loginInputWrap}>
                <div className={styles.loginInputIconWrap}>
                  <Lock className={styles.loginIcon} />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={styles.loginInputPassword}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className={styles.loginTogglePassword}
                >
                  {showPassword ? <EyeOff className={styles.loginIcon} /> : <Eye className={styles.loginIcon} />}
                </button>
              </div>
            </div>

            {/* จดจำการเข้าสู่ระบบ & ลืมรหัสผ่าน */}
            <div className={styles.loginOptionsRow}>
              <label className={styles.loginRememberLabel}>
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className={styles.loginCheckbox}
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
                className={styles.loginForgotButton}
              >
                Forgot password?
              </button>
            </div>

            {/* ปุ่มส่งข้อมูลเข้าสู่ระบบ สี Haier Blue #0C5CA8 */}
            <button
              type="submit"
              disabled={loading}
              className={styles.loginSubmitButton}
            >
              {loading ? (
                <span className={styles.loginSpinnerWrap}>
                  <svg className={styles.loginSpinner} viewBox="0 0 24 24" fill="none">
                    <circle className={styles.loginSpinnerTrack} cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className={styles.loginSpinnerHead} fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Signing in...
                </span>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className={styles.loginIcon} />
                </>
              )}
            </button>
          </form>
        ) : (
          /* ============================================================== */
          /* 2. ฟอร์มสมัครบัญชีใหม่                                          */
          /* ============================================================== */
          <form key="register" onSubmit={handleRegister} className={`${styles.registerForm} ${styles.modeSwitchIn}`}>
            <div>
              <label className={styles.registerFieldLabel}>User ID</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={regEmployeeId}
                onChange={(e) => setRegEmployeeId(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="8-digit number"
                className={styles.registerInputUsername}
              />
            </div>

            <div className={styles.registerPasswordGrid}>
              <div>
                <label className={styles.registerFieldLabel}>First Name</label>
                <input
                  type="text"
                  value={regFirstName}
                  onChange={(e) => setRegFirstName(e.target.value)}
                  placeholder="First name"
                  maxLength={MAX_NAME}
                  className={styles.registerInputFullname}
                />
              </div>
              <div>
                <label className={styles.registerFieldLabel}>Last Name</label>
                <input
                  type="text"
                  value={regLastName}
                  onChange={(e) => setRegLastName(e.target.value)}
                  placeholder="Last name"
                  maxLength={MAX_NAME}
                  className={styles.registerInputFullname}
                />
              </div>
            </div>

            <div>
              <label className={styles.registerFieldLabel}>Email</label>
              <input
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="name@company.com"
                className={styles.registerInputFullname}
              />
            </div>

            <div>
              <label className={styles.registerFieldLabel}>Department</label>
              <RoleSelect roles={roles} value={regRole} onChange={setRegRole} />
            </div>

            <button
              type="submit"
              disabled={loading}
              className={styles.loginSubmitButton}
            >
              {loading ? (
                <span className={styles.loginSpinnerWrap}>
                  <svg className={styles.loginSpinner} viewBox="0 0 24 24" fill="none">
                    <circle className={styles.loginSpinnerTrack} cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className={styles.loginSpinnerHead} fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Submitting...
                </span>
              ) : (
                <>
                  <span>Submit Request</span>
                  <ArrowRight className={styles.loginIcon} />
                </>
              )}
            </button>
          </form>
        )}

        {/* สลับไป-มาระหว่างเข้าสู่ระบบกับสมัครบัญชี */}
        <div className={styles.loginSwitchMode}>
          {isForgot && !isRegister ? (
            <p className={styles.loginSwitchText}>
              <button
                type="button"
                onClick={() => {
                  setIsForgot(false);
                  setError("");
                  setSuccess("");
                }}
                className={styles.loginSwitchButton}
              >
                ← Back to Sign In
              </button>
            </p>
          ) : !isRegister ? (
            <p className={styles.loginSwitchText}>
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(true);
                  setError("");
                  setSuccess("");
                }}
                className={styles.loginSwitchButton}
              >
                Request Access
              </button>
            </p>
          ) : (
            <p className={styles.loginSwitchText}>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(false);
                  setIsForgot(false);
                  setError("");
                  setSuccess("");
                }}
                className={styles.loginSwitchButton}
              >
                Sign In
              </button>
            </p>
          )}
        </div>

      </div>

      {confirmOpen && (
        <div className={styles.loginModalBackdrop}>
          <div className={styles.loginModal} role="dialog" aria-modal="true">
            <div className={`${styles.loginModalIcon} ${styles.loginModalIconWarn}`}>
              <AlertCircle className={styles.iconLg} />
            </div>
            <h2 className={styles.loginModalTitle}>Confirm Request</h2>
            <p className={styles.loginModalText}>
              {confirmOpen === "forgot"
                ? "Please verify your information before confirming."
                : "Requests cannot be edited after submission. Please verify your details."}
            </p>
            {confirmOpen === "forgot" ? (
              <dl className={styles.loginModalSummary}>
                <dt>User ID</dt>
                <dd className={styles.mono}>{fgEmployeeId}</dd>
                <dt>Full Name</dt>
                <dd>{fgFirstName.trim()} {fgLastName.trim()}</dd>
                <dt>Email</dt>
                <dd>{fgEmail.trim()}</dd>
              </dl>
            ) : (
              <dl className={styles.loginModalSummary}>
                <dt>User ID</dt>
                <dd className={styles.mono}>{regEmployeeId}</dd>
                <dt>Full Name</dt>
                <dd>{regFirstName.trim()} {regLastName.trim()}</dd>
                <dt>Email</dt>
                <dd>{regEmail.trim()}</dd>
                <dt>Department</dt>
                <dd>{selectedRole ? roleLabel(selectedRole) : regRole}</dd>
              </dl>
            )}
            <div className={styles.loginModalActions}>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={loading}
                className={styles.loginModalCancel}
              >
                Edit Details
              </button>
              <button
                type="button"
                onClick={confirmOpen === "forgot" ? confirmForgot : confirmRegister}
                disabled={loading}
                className={styles.loginModalConfirm}
              >
                {loading ? "Submitting..." : "Confirm Submit"}
              </button>
            </div>
          </div>
        </div>
      )}

      {doneOpen && (
        <div className={styles.loginModalBackdrop}>
          <div className={`${styles.loginModal} ${styles.center}`} role="dialog" aria-modal="true">
            <div className={`${styles.loginModalIcon} ${styles.loginModalIconSuccess}`}>
              <CheckCircle2 className={styles.iconLg} />
            </div>
            <h2 className={styles.loginModalTitle}>Request Submitted</h2>
            <p className={styles.loginModalText}>
              {doneOpen === "forgot"
                ? "Waiting for Admin approval to receive a password reset link."
                : "Waiting for Admin approval to receive a password setup link."}
            </p>
            <button type="button" onClick={backToLogin} className={`${styles.loginModalConfirm} ${styles.full}`}>
              Back to Sign In
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
