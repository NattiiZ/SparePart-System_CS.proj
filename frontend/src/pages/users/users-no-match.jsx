// ค้นหาแล้วไม่เจอในแท็บที่เปิดอยู่: บอกว่าเจออีกแท็บ หรือให้ไปดูต่อที่ User list
import { Search } from "lucide-react";
import EmptyState from "../../components/empty-state";

export default function UsersNoMatch({ tabs, value, counts, onChange }) {
  const other = tabs.find((t) => t.id !== value && counts?.[t.id] > 0);
  return (
    <EmptyState
      icon={Search}
      title="No matching requests"
      desc={other
        ? `${counts[other.id]} found in ${other.label}`
        : "Completed requests are not listed here. Check the User list"}
      action={other && { label: `Show ${other.label}`, onClick: () => onChange(other.id) }}
    />
  );
}
