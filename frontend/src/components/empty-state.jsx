// ข้อความตอนไม่มีข้อมูล (ใช้ร่วมกันทุกหน้า)
import { Inbox } from "lucide-react";

import "../styles/components/empty-state.css";
// กล่องแจ้งว่าไม่มีรายการ ใช้ในหน้าคำขอต่างๆ
// action: { label, onClick, icon } = ปุ่มพาไปทำต่อ เช่น ไปหน้า Files เพื่ออัปโหลด
export default function EmptyState({ title, desc, icon: Icon = Inbox, action }) {
  const ActionIcon = action?.icon;
  return (
    <div className="empty-state-box">
      <div className="empty-state-icon-wrap">
        <Icon className="empty-state-icon" />
      </div>
      <p className="empty-state-title">{title}</p>
      {desc && <p className="empty-state-hint">{desc}</p>}
      {action && (
        <button type="button" className="empty-state-action" onClick={action.onClick}>
          {ActionIcon && <ActionIcon className="empty-state-action-icon" />}
          {action.label}
        </button>
      )}
    </div>
  );
}
