// อนิเมชันตอนป็อปอัพ/เมนูหายไป ใช้: <div data-anim="" ref={popupMotion}> (เมนูใช้ data-menu) คู่กับ common.css
// React ถอดป็อปอัพออกทันทีที่สั่งปิด ที่นี่วางตัวที่ถูกถอดกลับเข้าไปชั่วคราวให้จางออกจนจบแล้วลบ
// จึงใช้ได้ทุกจุดไม่ว่าจะปิดด้วยวิธีไหน และหน้าที่เรียกไม่ต้องหน่วงการปิดเอง
const EXIT_MS = 180;
const opened = new Set(); // ป็อปอัพที่เพิ่งขึ้นในรอบวาดนี้

const leave = (el, parent, scrolled) => {
  // ยังอยู่ในหน้า = ไม่ได้ปิดจริง / มี data-closing = เล่นขาออกไปแล้วด้วย useModalExit
  if (el.isConnected || el.dataset.closing !== undefined) return;

  // ปิดอันเก่าแล้วเปิดอันใหม่พร้อมกัน: ใช้ฉากเบลอของอันใหม่ทันที สลับแค่กล่อง ฉากไม่กะพริบ
  const next = el.dataset.anim !== undefined && [...opened].find((other) => other !== el && other.isConnected && other.dataset.anim !== undefined);
  if (next) {
    next.style.animation = "none";
    el.style.background = "transparent";
    el.style.backdropFilter = "none";
  }

  el.style.animation = ""; // ขึ้นมาแบบสลับถูกตั้งเป็น none ไว้ ขาออกต้องเล่นปกติ
  el.dataset.closing = "";
  el.inert = true;
  el.setAttribute("aria-hidden", "true");
  (parent?.isConnected ? parent : document.body).append(el);
  scrolled.forEach(([node, top]) => { node.scrollTop = top; });
  setTimeout(() => el.remove(), EXIT_MS);
};

export default function popupMotion(el) {
  const parent = el.parentElement;
  opened.add(el);
  setTimeout(() => opened.delete(el));
  return () => {
    // ตำแหน่งที่เลื่อนไว้หายเมื่อถูกถอด จำไว้คืนให้ ไม่งั้นเนื้อหากระโดดขึ้นบนตอนจางออก
    const scrolled = [el, ...el.querySelectorAll("div, section, main")].filter((node) => node.scrollTop > 0).map((node) => [node, node.scrollTop]);
    queueMicrotask(() => leave(el, parent, scrolled));
  };
}
