// ปุ่มสลับธีมสว่าง / มืด
import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { applyTheme, getTheme } from "../../utils/theme";

import styles from "../../pages/login/LoginPage.module.css";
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
      title={theme === "dark" ? "Light mode" : "Dark mode"}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
    >
      {theme === "dark" ? <Sun className={styles.loginIcon} /> : <Moon className={styles.loginIcon} />}
    </button>
  );
}
