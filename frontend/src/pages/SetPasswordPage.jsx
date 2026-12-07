import "../styles/LoginPage.css";
import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Check, CheckCircle2, X } from "lucide-react";
import { checkSetupToken, getErrorMessage, setupPassword } from "../services/api";

// ต้องตรงกับ PASSWORD_RULES / MIN_PASSWORD / MAX_PASSWORD ใน backend (auth_service.py)
const MAX_PASSWORD = 128;
const PASSWORD_RULES = [
  { label: "อย่างน้อย 8 ตัว", test: (p) => p.length >= 8 },
  { label: "ตัวพิมพ์ใหญ่ (A-Z)", test: (p) => /[A-Z]/.test(p) },
  { label: "ตัวพิมพ์เล็ก (a-z)", test: (p) => /[a-z]/.test(p) },
  { label: "ตัวเลข (0-9)", test: (p) => /[0-9]/.test(p) },
  { label: "อักขระพิเศษ เช่น ! @ # $", test: (p) => /[!-/:-@[-`{-~]/.test(p) },
];

// อ่าน token จาก #token=... (ส่วนหลัง # ไม่ถูกส่งไปที่เซิร์ฟเวอร์)
const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get("token") || "";

export default function SetPasswordPage({ onDone }) {
  const [token] = useState(readToken);
  const [account, setAccount] = useState(null);
  const [checking, setChecking] = useState(Boolean(token));
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(token ? "" : "ลิงก์ไม่ถูกต้อง กรุณาตรวจสอบลิงก์แล้วลองใหม่อีกครั้ง");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    checkSetupToken(token)
      .then((data) => !cancelled && setAccount(data))
      .catch((err) => !cancelled && setError(getErrorMessage(err, "ไม่สามารถตรวจสอบลิงก์ได้")))
      .finally(() => !cancelled && setChecking(false));

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!PASSWORD_RULES.every((r) => r.test(password))) return setError("รหัสผ่านยังไม่ครบตามเงื่อนไข");
    if (password !== confirm) return setError("รหัสผ่านไม่ตรงกัน");

    setLoading(true);
    try {
      await setupPassword(token, password);
      setDone(true);
      // ลบ token ออกจากแถบที่อยู่
      window.history.replaceState(null, "", "/set-password");
    } catch (err) {
      setError(getErrorMessage(err, "ตั้งรหัสผ่านไม่สำเร็จ"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-glow-1"></div>
      <div className="login-glow-2"></div>
      <div className="login-glow-3"></div>

      <div className="login-card animate-in fade-in">
        <div className="login-header">
          <div className="login-logo">SP</div>
          <h1 className="login-title">ตั้งรหัสผ่าน</h1>
          <p className="login-brand-name">Spare Part System</p>
          {account && (
            <p className="login-subtitle">
              {account.full_name} · รหัสพนักงาน <b>{account.user_id}</b>
            </p>
          )}
        </div>

        {error && (
          <div className="login-alert-error">
            <AlertCircle className="login-alert-icon" />
            <span>{error}</span>
          </div>
        )}

        {checking && <p className="login-subtitle">กำลังตรวจสอบลิงก์...</p>}

        {done ? (
          <>
            <div className="login-alert-success">
              <CheckCircle2 className="login-alert-success-icon" />
              <span>ตั้งรหัสผ่านเรียบร้อยแล้ว เข้าสู่ระบบด้วยรหัสพนักงาน {account?.user_id}</span>
            </div>
            <button type="button" onClick={onDone} className="login-submit-button">
              <span>ไปหน้าเข้าสู่ระบบ</span>
              <ArrowRight className="login-icon" />
            </button>
          </>
        ) : account ? (
          <form onSubmit={handleSubmit} className="register-form">
            <div>
              <label className="register-field-label">รหัสผ่านใหม่</label>
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={MAX_PASSWORD}
                autoComplete="new-password"
                className="register-input-password"
              />
              <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                {PASSWORD_RULES.map((rule) => {
                  const ok = rule.test(password);
                  const Icon = ok ? Check : X;
                  return (
                    <li key={rule.label} className={`flex items-center gap-1 ${ok ? "text-emerald-600" : "text-slate-400"}`}>
                      <Icon className="w-3 h-3 shrink-0" />
                      {rule.label}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div>
              <label className="register-field-label">ยืนยันรหัสผ่าน</label>
              <input
                type={showPassword ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="••••••••"
                maxLength={MAX_PASSWORD}
                autoComplete="new-password"
                className="register-input-password"
              />
            </div>
            <div className="register-options-row">
              <label className="register-show-password-label">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                  className="login-checkbox"
                />
                <span>แสดงรหัสผ่าน</span>
              </label>
            </div>
            <button type="submit" disabled={loading} className="login-submit-button">
              <span>{loading ? "กำลังบันทึก..." : "ตั้งรหัสผ่าน"}</span>
              {!loading && <ArrowRight className="login-icon" />}
            </button>
          </form>
        ) : (
          !checking && (
            <button type="button" onClick={onDone} className="login-submit-button">
              <span>กลับไปหน้าเข้าสู่ระบบ</span>
            </button>
          )
        )}
      </div>
    </div>
  );
}
