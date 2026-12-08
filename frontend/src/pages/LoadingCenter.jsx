// ตัวโหลด: ฉากเบลอทับเฉพาะกรอบข้อมูลที่ครอบอยู่ + การ์ดวงหมุนตรงกลางกรอบ
// กรอบที่ครอบต้องมี position: relative (.table-scroll, .order-table-container, .preview-modal)
export default function LoadingCenter({ children }) {
  return (
    <div className="loading-overlay">
      <div className="loading-center" role="status">
        <span className="loading-spinner" />
        {children}
      </div>
    </div>
  );
}
