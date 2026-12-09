import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { applyTheme, getTheme } from "../services/theme";

import styles from "../styles/LoginPage.module.css";
// ปุ่มสลับธีมสว่าง / มืด สำหรับหน้าที่ไม่มีแถบเมนู (เช่น หน้าล็อกอิน)
export default function ThemeToggle({ className = "" }) {
  const [theme, setTheme] = useState(getTheme);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    setTheme(next);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className={className}
      title={theme === "dark" ? "ธีมสว่าง" : "ธีมมืด"}
      aria-label={theme === "dark" ? "เปลี่ยนเป็นธีมสว่าง" : "เปลี่ยนเป็นธีมมืด"}
    >
      {theme === "dark" ? <Sun className={styles.loginIcon} /> : <Moon className={styles.loginIcon} />}
    </button>
  );
}
