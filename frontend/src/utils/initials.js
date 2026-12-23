// ตัวย่อ 2 ตัวจากชื่อ + นามสกุล (ใช้ร่วมหน้า Users และเมนูบัญชีขวาบน)
export const getInitials = (firstName = "", lastName = "") =>
  `${[...firstName][0] ?? ""}${[...lastName][0] ?? ""}`.toUpperCase();
