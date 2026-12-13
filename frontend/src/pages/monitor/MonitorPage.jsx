// หน้าจอแสดงผล (/monitor) ไม่ต้อง login ใช้กุญแจแทน
import { useCallback, useState } from "react";
import { KeyRound, Monitor } from "lucide-react";
import { getDisplayKey, setDisplayKey } from "../../services/api";
import DashboardPage from "../dashboard/DashboardPage";

import styles from "./MonitorPage.module.css";
// หน้าจอแสดงผล /monitor สำหรับเปิดค้างบนจอ ไม่ต้องเข้าสู่ระบบ
// ใช้ Key ของจอ (DISPLAY_API_KEY ใน backend/.env) ใส่ครั้งเดียว เครื่องจะจำไว้
// เปิดลิงก์ /monitor?key=<Key> ครั้งแรกได้เลย ระบบจะเก็บ Key แล้วลบออกจาก URL
function readKeyFromUrl() {
  const url = new URL(window.location.href);
  const key = url.searchParams.get("key");
  if (key) {
    setDisplayKey(key.trim());
    url.searchParams.delete("key");
    window.history.replaceState(null, "", url.pathname + url.search);
  }
  return getDisplayKey();
}

export default function MonitorPage() {
  const [key, setKey] = useState(readKeyFromUrl);
  const [input, setInput] = useState("");
  const [invalid, setInvalid] = useState(false);

  const handleInvalid = useCallback(() => {
    setDisplayKey("");
    setKey("");
    setInvalid(true);
  }, []);

  if (key) return <DashboardPage display onKeyInvalid={handleInvalid} />;

  const submit = (e) => {
    e.preventDefault();
    const value = input.trim();
    if (!value) return;
    setDisplayKey(value);
    setInvalid(false);
    setInput("");
    setKey(value);
  };

  return (
    <div className={styles.page}>
      <form onSubmit={submit} className={styles.card}>
        <div className={styles.header}>
          <Monitor className={styles.logo} />
          <h1 className={styles.title}>Display Screen Setup</h1>
          <p className={styles.subtitle}>
            Enter the display key once. This device remembers it and shows the live summary without signing in.
          </p>
        </div>

        {invalid && (
          <p role="alert" className={styles.error}>
            Invalid key, or display mode is turned off. Contact an admin.
          </p>
        )}

        <label className={styles.field}>
          <span className={styles.label}>Display Key</span>
          <div className={styles.inputWrap}>
            <KeyRound className={styles.inputIcon} />
            <input
              type="password"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              autoComplete="off"
              className={styles.input}
              placeholder="Paste the key provided by Admin"
            />
          </div>
        </label>

        <button
          type="submit"
          disabled={!input.trim()}
          className={styles.submitButton}
        >
          Start Display
        </button>
      </form>
    </div>
  );
}
