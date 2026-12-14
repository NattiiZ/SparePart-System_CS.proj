import { flushSync } from "react-dom";

// ธีมสว่าง / มืด: เก็บค่าที่เครื่องผู้ใช้ (localStorage) และตั้งเป็น data-theme ที่ <html>
const THEME_KEY = "theme";

export const getTheme = () => (localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light");

export const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
};

// สลับธีมพร้อม transition: หน้าจอกับโลโก้เฟดเปลี่ยนสี (CSS อยู่ใน theme.css)
// commit ใช้อัปเดต state ของปุ่ม; เบราว์เซอร์ที่ไม่รองรับ หรือผู้ใช้ปิดแอนิเมชัน จะสลับทันที
let running = 0;
export const switchTheme = (theme, commit) => {
  const update = () => {
    applyTheme(theme);
    flushSync(() => commit(theme));
  };
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return;
  }
  const root = document.documentElement;
  root.classList.add("theme-switching");
  running += 1;
  const transition = document.startViewTransition(update);
  // กดรัว ๆ จะข้ามรอบก่อนหน้า (AbortError) ซึ่งไม่ใช่ข้อผิดพลาด
  transition.ready.catch(() => {});
  transition.finished.finally(() => {
    running -= 1;
    if (!running) root.classList.remove("theme-switching");
  });
};
