// พื้นที่รายการในการ์ดของหน้า Overview: จองความสูงเท่ากับรายการเต็มไว้ตั้งแต่ตอนโหลด
// ข้อมูลมาแล้วการ์ดจึงไม่ยืด/หด (ความสูงแถวอยู่ที่ --overview-queue-row ใน overview.css)
import "../../styles/pages/overview.css";

export const QUEUE_LIMIT = 6;

export default function QueueBody({ loading, message, children }) {
  return (
    <div className="overview-queue-body" role={loading ? "status" : undefined} aria-label={loading ? "Loading data..." : undefined}>
      {loading ? (
        Array.from({ length: QUEUE_LIMIT }, (_, i) => (
          <span key={i} className="overview-queue-skeleton" aria-hidden="true">
            <span className="overview-queue-skeleton-bar" />
            <span className="overview-queue-skeleton-bar" />
          </span>
        ))
      ) : message ? (
        <p className="overview-queue-empty">{message}</p>
      ) : (
        children
      )}
    </div>
  );
}
