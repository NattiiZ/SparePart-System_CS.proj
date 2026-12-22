// หน้าตั้งรหัสผ่านจากลิงก์ที่ผู้ดูแลส่งให้
import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Check, CheckCircle2, X } from "lucide-react";
import { checkSetupToken, getErrorMessage, setupPassword } from "../../services/api";

import "../../styles/pages/login.css";
import { MAX_PASSWORD } from "../../config";
// ต้องตรงกับ PASSWORD_RULES / MIN_PASSWORD / MAX_PASSWORD ใน backend (auth_service.py)
const PASSWORD_RULES = [
  { label: "At least 8 characters", test: (p) => p.length >= 8 },
  { label: "Uppercase letter (A-Z)", test: (p) => /[A-Z]/.test(p) },
  { label: "Lowercase letter (a-z)", test: (p) => /[a-z]/.test(p) },
  { label: "Number (0-9)", test: (p) => /[0-9]/.test(p) },
  { label: "Special character (e.g. ! @ # $)", test: (p) => /[!-/:-@[-`{-~]/.test(p) },
  { label: "English characters only, no spaces", test: (p) => /^[!-~]+$/.test(p) },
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
  const [error, setError] = useState(token ? "" : "Invalid link. Please check the link and try again.");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    checkSetupToken(token)
      .then((data) => !cancelled && setAccount(data))
      .catch((err) => !cancelled && setError(getErrorMessage(err, "Couldn't verify link")))
      .finally(() => !cancelled && setChecking(false));

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!PASSWORD_RULES.every((r) => r.test(password))) return setError("Password does not meet all requirements");
    if (password !== confirm) return setError("Passwords do not match");

    setLoading(true);
    try {
      await setupPassword(token, password);
      setDone(true);
      // ลบ token ออกจากแถบที่อยู่
      window.history.replaceState(null, "", "/set-password");
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't set password"));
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
          <h1 className="login-title">Set Password</h1>
          {account && (
            <p className="login-subtitle">
              {account.full_name} · User ID <b>{account.user_id}</b>
            </p>
          )}
        </div>

        {error && (
          <div className="login-alert-error">
            <AlertCircle className="login-alert-icon" />
            <span>{error}</span>
          </div>
        )}

        {checking && <p className="login-subtitle">Verifying link...</p>}

        {done ? (
          <>
            <div className="login-alert-success">
              <CheckCircle2 className="login-alert-success-icon" />
              <span>Password set successfully. Sign in with User ID {account?.user_id}</span>
            </div>
            <button type="button" onClick={onDone} className="login-submit-button">
              <span>Go to Sign In</span>
              <ArrowRight className="login-icon" />
            </button>
          </>
        ) : account ? (
          <form onSubmit={handleSubmit} className="login-register-form">
            <div>
              <label className="login-register-field-label">New Password</label>
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="New password"
                maxLength={MAX_PASSWORD}
                autoComplete="new-password"
                className="login-register-input-password"
              />
              <ul className="login-rules">
                {PASSWORD_RULES.map((rule) => {
                  const ok = rule.test(password);
                  const Icon = ok ? Check : X;
                  return (
                    <li key={rule.label} className={`login-rule ${ok ? "login-rule-ok" : "login-rule-idle"}`}>
                      <Icon className="login-rule-icon" />
                      {rule.label}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div>
              <label className="login-register-field-label">Confirm Password</label>
              <input
                type={showPassword ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Same as above"
                maxLength={MAX_PASSWORD}
                autoComplete="new-password"
                className="login-register-input-password"
              />
            </div>
            <div className="login-register-options-row">
              <label className="login-register-show-password-label">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                  className="login-checkbox"
                />
                <span>Show password</span>
              </label>
            </div>
            <button type="submit" disabled={loading} className="login-submit-button">
              <span>{loading ? "Saving..." : "Set Password"}</span>
              {!loading && <ArrowRight className="login-icon" />}
            </button>
          </form>
        ) : (
          !checking && (
            <button type="button" onClick={onDone} className="login-submit-button">
              <span>Back to Sign In</span>
            </button>
          )
        )}
      </div>
    </div>
  );
}
