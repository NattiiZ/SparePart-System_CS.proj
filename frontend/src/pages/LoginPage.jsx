import ThemeToggle from "./ThemeToggle";
import { useEffect, useRef, useState } from "react";
import styles from "../styles/LoginPage.module.css";
import {
  MAX_NAME,
  getErrorMessage,
  getRegisterRoles,
  isValidEmail,
  login,
  submitPasswordResetRequest,
  submitRegisterRequest,
} from "../services/api";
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

// ชื่อแผนกดึงจาก user_roles.name_th
const roleLabel = (r) => r.name_th || r.name;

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
          {selected ? roleLabel(selected) : "เลือกแผนก"}
        </span>
        <ChevronDown className={`${styles.roleSelectChevron} ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <ul role="listbox" className={styles.roleSelectMenu}>
          {!roles.length && <li className={styles.roleSelectEmpty}>ไม่มีรายการแผนก</li>}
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
      .catch((err) => setError(getErrorMessage(err, "ไม่สามารถโหลดรายการแผนกได้")));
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

    if (!/^[0-9]{8}$/.test(fgEmployeeId.trim())) return setError("รหัสพนักงานต้องเป็นตัวเลข 8 หลัก");
    if (!fgFirstName.trim() || !fgLastName.trim()) return setError("กรุณาระบุชื่อและนามสกุล");
    if (!fgEmail.trim()) return setError("กรุณาระบุอีเมล");
    if (!isValidEmail(fgEmail.trim())) return setError("รูปแบบอีเมลไม่ถูกต้อง");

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
      setError(getErrorMessage(err, "ส่งคำขอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!/^[0-9]{8}$/.test(regEmployeeId.trim())) return setError("รหัสพนักงานต้องเป็นตัวเลข 8 หลัก");
    if (!regFirstName.trim() || !regLastName.trim()) return setError("กรุณาระบุชื่อและนามสกุล");
    if (!regEmail.trim()) return setError("กรุณาระบุอีเมล");
    if (!isValidEmail(regEmail.trim())) return setError("รูปแบบอีเมลไม่ถูกต้อง");
    if (!regRole) return setError("กรุณาเลือกแผนก");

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
      setError(getErrorMessage(err, "ส่งคำขอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"));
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
          <div className={styles.loginLogo}>
            SP
          </div>
          <h1 className={styles.loginTitle}>
            {isRegister ? "ขอสิทธิ์ใช้งาน" : isForgot ? "ลืมรหัสผ่าน" : "เข้าสู่ระบบ"}
          </h1>
          <p className={styles.loginBrandName}>
            Spare Part System
          </p>
          <p className={styles.loginSubtitle}>
            {isRegister
              ? "กรอกข้อมูลเพื่อส่งคำขอให้ Admin อนุมัติ"
              : isForgot
              ? "กรอกข้อมูลบัญชีเพื่อส่งคำขอให้ Admin อนุมัติ"
              : "ระบบติดตาม Order อะไหล่"}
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
            className={`py-2 text-[13px] font-bold rounded-xl transition-all cursor-pointer ${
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
            className={`py-2 text-[13px] font-bold rounded-xl transition-all cursor-pointer ${
              isRegister
                ? "bg-white text-[#0C5CA8] shadow-sm border border-slate-200/60"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            ขอสิทธิ์ใช้งาน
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
          <form onSubmit={handleForgot} className={styles.registerForm}>
            <div>
              <label className={styles.registerFieldLabel}>รหัสพนักงาน</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={fgEmployeeId}
                onChange={(e) => setFgEmployeeId(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="ตัวเลข 8 หลัก"
                className={styles.registerInputUsername}
              />
            </div>

            <div className={styles.registerPasswordGrid}>
              <div>
                <label className={styles.registerFieldLabel}>ชื่อ</label>
                <input
                  type="text"
                  value={fgFirstName}
                  onChange={(e) => setFgFirstName(e.target.value)}
                  placeholder="ชื่อจริง"
                  maxLength={MAX_NAME}
                  className={styles.registerInputFullname}
                />
              </div>
              <div>
                <label className={styles.registerFieldLabel}>นามสกุล</label>
                <input
                  type="text"
                  value={fgLastName}
                  onChange={(e) => setFgLastName(e.target.value)}
                  placeholder="นามสกุล"
                  maxLength={MAX_NAME}
                  className={styles.registerInputFullname}
                />
              </div>
            </div>

            <div>
              <label className={styles.registerFieldLabel}>อีเมล</label>
              <input
                type="email"
                value={fgEmail}
                onChange={(e) => setFgEmail(e.target.value)}
                placeholder="name@company.com"
                className={styles.registerInputFullname}
              />
            </div>

            <button type="submit" disabled={loading} className={styles.loginSubmitButton}>
              <span>ส่งคำขอ</span>
              <ArrowRight className={styles.loginIcon} />
            </button>
          </form>
        ) : !isRegister ? (
          /* ============================================================== */
          /* 1. ฟอร์มเข้าสู่ระบบ (ธีม Haier Blue)                            */
          /* ============================================================== */
          <form onSubmit={handleSubmit} className={styles.loginForm}>
            {/* ช่องกรอกรหัสพนักงาน */}
            <div>
              <label className={styles.loginFieldLabel}>
                รหัสพนักงาน
              </label>
              <div className={styles.loginInputWrap}>
                <div className={styles.loginInputIconWrap}>
                  <User className={styles.loginIcon} />
                </div>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="รหัสพนักงาน"
                  className={styles.loginInputUsername}
                />
              </div>
            </div>

            {/* ช่องกรอกรหัสผ่าน */}
            <div>
              <label className={styles.loginFieldLabel}>
                รหัสผ่าน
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
                <span>จดจำการเข้าสู่ระบบ</span>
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
                ลืมรหัสผ่าน?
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
                  กำลังเข้าสู่ระบบ...
                </span>
              ) : (
                <>
                  <span>เข้าสู่ระบบ</span>
                  <ArrowRight className={styles.loginIcon} />
                </>
              )}
            </button>
          </form>
        ) : (
          /* ============================================================== */
          /* 2. ฟอร์มสมัครบัญชีใหม่                                          */
          /* ============================================================== */
          <form onSubmit={handleRegister} className={styles.registerForm}>
            <div>
              <label className={styles.registerFieldLabel}>รหัสพนักงาน</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={regEmployeeId}
                onChange={(e) => setRegEmployeeId(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="ตัวเลข 8 หลัก"
                className={styles.registerInputUsername}
              />
            </div>

            <div className={styles.registerPasswordGrid}>
              <div>
                <label className={styles.registerFieldLabel}>ชื่อ</label>
                <input
                  type="text"
                  value={regFirstName}
                  onChange={(e) => setRegFirstName(e.target.value)}
                  placeholder="ชื่อจริง"
                  maxLength={MAX_NAME}
                  className={styles.registerInputFullname}
                />
              </div>
              <div>
                <label className={styles.registerFieldLabel}>นามสกุล</label>
                <input
                  type="text"
                  value={regLastName}
                  onChange={(e) => setRegLastName(e.target.value)}
                  placeholder="นามสกุล"
                  maxLength={MAX_NAME}
                  className={styles.registerInputFullname}
                />
              </div>
            </div>

            <div>
              <label className={styles.registerFieldLabel}>อีเมล</label>
              <input
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="name@company.com"
                className={styles.registerInputFullname}
              />
            </div>

            <div>
              <label className={styles.registerFieldLabel}>แผนก</label>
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
                  กำลังส่งคำขอ...
                </span>
              ) : (
                <>
                  <span>ส่งคำขอ</span>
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
                ← กลับไปหน้าเข้าสู่ระบบ
              </button>
            </p>
          ) : !isRegister ? (
            <p className={styles.loginSwitchText}>
              ยังไม่มีบัญชี?{" "}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(true);
                  setError("");
                  setSuccess("");
                }}
                className={styles.loginSwitchButton}
              >
                ขอสิทธิ์ใช้งาน
              </button>
            </p>
          ) : (
            <p className={styles.loginSwitchText}>
              มีบัญชีแล้ว?{" "}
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
                เข้าสู่ระบบ
              </button>
            </p>
          )}
        </div>

      </div>

      {confirmOpen && (
        <div className={styles.loginModalBackdrop}>
          <div className={styles.loginModal} role="dialog" aria-modal="true">
            <div className={`${styles.loginModalIcon} ${styles.loginModalIconWarn}`}>
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className={styles.loginModalTitle}>ยืนยันการส่งคำขอ</h2>
            <p className={styles.loginModalText}>
              {confirmOpen === "forgot"
                ? "กรุณาตรวจสอบข้อมูลให้ถูกต้องก่อนยืนยัน"
                : "ส่งแล้วไม่สามารถแก้ไขได้ กรุณาตรวจสอบข้อมูลก่อนยืนยัน"}
            </p>
            {confirmOpen === "forgot" ? (
              <dl className={styles.loginModalSummary}>
                <dt>รหัสพนักงาน</dt>
                <dd className="font-mono">{fgEmployeeId}</dd>
                <dt>ชื่อ-นามสกุล</dt>
                <dd>{fgFirstName.trim()} {fgLastName.trim()}</dd>
                <dt>อีเมล</dt>
                <dd>{fgEmail.trim()}</dd>
              </dl>
            ) : (
              <dl className={styles.loginModalSummary}>
                <dt>รหัสพนักงาน</dt>
                <dd className="font-mono">{regEmployeeId}</dd>
                <dt>ชื่อ-นามสกุล</dt>
                <dd>{regFirstName.trim()} {regLastName.trim()}</dd>
                <dt>อีเมล</dt>
                <dd>{regEmail.trim()}</dd>
                <dt>แผนก</dt>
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
                แก้ไขข้อมูล
              </button>
              <button
                type="button"
                onClick={confirmOpen === "forgot" ? confirmForgot : confirmRegister}
                disabled={loading}
                className={styles.loginModalConfirm}
              >
                {loading ? "กำลังส่ง..." : "ยืนยันส่งคำขอ"}
              </button>
            </div>
          </div>
        </div>
      )}

      {doneOpen && (
        <div className={styles.loginModalBackdrop}>
          <div className={`${styles.loginModal} text-center`} role="dialog" aria-modal="true">
            <div className={`${styles.loginModalIcon} ${styles.loginModalIconSuccess}`}>
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className={styles.loginModalTitle}>ส่งคำขอเรียบร้อย</h2>
            <p className={styles.loginModalText}>
              {doneOpen === "forgot"
                ? "รอ Admin อนุมัติ เพื่อรับลิงก์ตั้งรหัสผ่านใหม่"
                : "รอ Admin อนุมัติ เพื่อรับลิงก์ตั้งรหัสผ่าน"}
            </p>
            <button type="button" onClick={backToLogin} className={`${styles.loginModalConfirm} w-full`}>
              กลับไปหน้าเข้าสู่ระบบ
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
