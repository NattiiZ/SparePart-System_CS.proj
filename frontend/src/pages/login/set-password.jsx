// หน้าตั้งรหัสผ่านจากลิงก์ที่ผู้ดูแลส่งให้
import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Check, CheckCircle2, X } from "lucide-react";
import { checkSetupToken, getErrorMessage, setupPassword } from "../../services/api";

import styles from "../../styles/pages/login.module.css";
import { MAX_PASSWORD } from "../../config";
// ต้องตรงกับ PASSWORD_RULES / MIN_PASSWORD / MAX_PASSWORD ใน backend (auth_service.py)
const PASSWORD_RULES = [
  { label: "At least 8 characters", test: (p) => p.length >= 8 },
  { label: "Uppercase letter (A-Z)", test: (p) => /[A-Z]/.test(p) },
  { label: "Lowercase letter (a-z)", test: (p) => /[a-z]/.test(p) },
  { label: "Number (0-9)", test: (p) => /[0-9]/.test(p) },
  { label: "Special character (e.g. ! @ # $)", test: (p) => /[!-/:-@[-`{-~]/.test(p) },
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
    <div className={styles.loginPage}>
      <div className={styles.loginGlow1}></div>
      <div className={styles.loginGlow2}></div>
      <div className={styles.loginGlow3}></div>

      <div className={`${styles.loginCard} animate-in fade-in`}>
        <div className={styles.loginHeader}>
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
          <h1 className={styles.loginTitle}>Set Password</h1>
          {account && (
            <p className={styles.loginSubtitle}>
              {account.full_name} · User ID <b>{account.user_id}</b>
            </p>
          )}
        </div>

        {error && (
          <div className={styles.loginAlertError}>
            <AlertCircle className={styles.loginAlertIcon} />
            <span>{error}</span>
          </div>
        )}

        {checking && <p className={styles.loginSubtitle}>Verifying link...</p>}

        {done ? (
          <>
            <div className={styles.loginAlertSuccess}>
              <CheckCircle2 className={styles.loginAlertSuccessIcon} />
              <span>Password set successfully. Sign in with User ID {account?.user_id}</span>
            </div>
            <button type="button" onClick={onDone} className={styles.loginSubmitButton}>
              <span>Go to Sign In</span>
              <ArrowRight className={styles.loginIcon} />
            </button>
          </>
        ) : account ? (
          <form onSubmit={handleSubmit} className={styles.registerForm}>
            <div>
              <label className={styles.registerFieldLabel}>New Password</label>
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={MAX_PASSWORD}
                autoComplete="new-password"
                className={styles.registerInputPassword}
              />
              <ul className={styles.rules}>
                {PASSWORD_RULES.map((rule) => {
                  const ok = rule.test(password);
                  const Icon = ok ? Check : X;
                  return (
                    <li key={rule.label} className={`${styles.rule} ${ok ? styles.ruleOk : styles.ruleIdle}`}>
                      <Icon className={styles.ruleIcon} />
                      {rule.label}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div>
              <label className={styles.registerFieldLabel}>Confirm Password</label>
              <input
                type={showPassword ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="••••••••"
                maxLength={MAX_PASSWORD}
                autoComplete="new-password"
                className={styles.registerInputPassword}
              />
            </div>
            <div className={styles.registerOptionsRow}>
              <label className={styles.registerShowPasswordLabel}>
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                  className={styles.loginCheckbox}
                />
                <span>Show password</span>
              </label>
            </div>
            <button type="submit" disabled={loading} className={styles.loginSubmitButton}>
              <span>{loading ? "Saving..." : "Set Password"}</span>
              {!loading && <ArrowRight className={styles.loginIcon} />}
            </button>
          </form>
        ) : (
          !checking && (
            <button type="button" onClick={onDone} className={styles.loginSubmitButton}>
              <span>Back to Sign In</span>
            </button>
          )
        )}
      </div>
    </div>
  );
}
