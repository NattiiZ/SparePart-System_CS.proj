// แถบหัวของกรอบรายการ: ปุ่มสลับ Pending / Approved ทางซ้าย ช่องค้นหาและปุ่มเรียงตามวันที่ทางขวา (ใช้ร่วม Account requests และ Password resets)
// ตั้งใจให้ต่างจากแท็บหลักด้านบนที่เป็นขีดเส้นใต้
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search, X } from "lucide-react";
import TabIndicator from "../../components/tab-indicator";
import { SORTS } from "./users-rows";

// counts = จำนวนที่ค้นเจอของแต่ละแท็บ มีเฉพาะตอนค้นหา
export default function UsersSwitch({ tabs, value, onChange, sort, onSort, query, onQuery, counts }) {
  const current = SORTS.find((s) => s.id === sort);
  const next = SORTS.find((s) => s.id !== sort);
  const SortIcon = sort === "oldest" ? ArrowUpNarrowWide : ArrowDownWideNarrow;
  return (
    <div className="users-switch-bar">
      <div className="users-switch" role="group" aria-label="Request status">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={value === t.id}
            data-tab-on={value === t.id || undefined}
            onClick={() => onChange(t.id)}
            className={`users-switch-button ${value === t.id ? "users-switch-button-active" : ""}`}
          >
            {t.label}
            {counts?.[t.id] != null && <span className="users-switch-count">{counts[t.id]}</span>}
          </button>
        ))}
        <TabIndicator value={value} variant="pill" />
      </div>
      <div className="users-search">
        <Search className="users-search-icon" />
        <input
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Search ID / name / email"
          aria-label="Search requests"
          className="users-search-input"
        />
        {query && (
          <button type="button" className="users-search-clear" onClick={() => onQuery("")} title="Clear search" aria-label="Clear search">
            <X className="users-icon-sm" />
          </button>
        )}
      </div>
      {/* กดแล้วสลับลำดับ ข้อความบนปุ่ม = ลำดับที่ใช้อยู่ */}
      <button type="button" className="users-sort-button" onClick={() => onSort(next.id)} title={`Sorted by date. Click for ${next.label.toLowerCase()}`}>
        <SortIcon className="users-icon-sm" /> {current.label}
      </button>
    </div>
  );
}
