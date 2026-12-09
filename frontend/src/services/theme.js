// ธีมสว่าง / มืด: เก็บค่าที่เครื่องผู้ใช้ (localStorage) และตั้งเป็น data-theme ที่ <html>
const THEME_KEY = "theme";

export const getTheme = () => (localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light");

export const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
};

