import "../styles/LoginPage.css";
import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2 } from "lucide-react";
import { checkSetupToken, getErrorMessage, setupPassword } from "../services/api";

const MIN_PASSWORD = 8;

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
  const [error, setError] = useState(token ? "" : "ลิงก์ไม่ถูกต้อง");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    checkSetupToken(token)
      .then((data) => !cancelled && setAccount(data))
      .catch((err) => !cancelled && setError(getErrorMessage(err, "ลิงก์ไม่ถูกต้อง")))
      .finally(() => !cancelled && setChecking(false));

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (password.length < MIN_PASSWORD) return setError(`รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD} ตัวอักษร`);
    if (password !== confirm) return setError("รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน");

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
          <p className="login-brand-name">Spare Part Tracking</p>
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
                placeholder="อย่างน้อย 8 ตัวอักษร"
                autoComplete="new-password"
                className="register-input-password"
              />
            </div>
            <div>
              <label className="register-field-label">ยืนยันรหัสผ่าน</label>
              <input
                type={showPassword ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="••••••••"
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
