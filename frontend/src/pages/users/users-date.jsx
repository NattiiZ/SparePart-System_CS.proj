// วันที่บน เวลาล่าง ในรายการคำขอ (label = ความหมายของวันที่ ชี้แล้วเห็น)
export default function UsersDate({ value, label }) {
  const date = value ? new Date(value) : null;
  return (
    <div className="users-date" title={label}>
      <span className="users-date-day">{date ? date.toLocaleDateString("th-TH", { dateStyle: "short" }) : "-"}</span>
      {date && <span className="users-date-time">{date.toLocaleTimeString("th-TH", { timeStyle: "short" })}</span>}
    </div>
  );
}
