import "../styles/OverviewPage.css";
import { useEffect, useState } from "react";
import { getFiles } from "../services/api";
import {
  FileSpreadsheet,
  ShoppingBag,
  Boxes,
  Clock,
  ArrowRight,
  Upload,
  Calendar,
  ArrowUpRight,
} from "lucide-react";

function formatFileSize(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" });
}

export default function OverviewPage({ onNavigate }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    getFiles()
      .then((data) => !cancelled && setFiles(Array.isArray(data) ? data : []))
      .catch(() => !cancelled && setError("ไม่สามารถโหลดข้อมูลได้"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const totalSize = files.reduce((sum, f) => sum + (f.file_size || 0), 0);
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const thisWeekCount = files.filter((f) => new Date(f.uploaded_at).getTime() >= weekAgo).length;
  const sorted = [...files].sort((a, b) => new Date(b.uploaded_at) - new Date(a.uploaded_at));
  const latest = sorted[0];
  const latestWeek = files.reduce((max, f) => Math.max(max, f.week_no || 0), 0);
  const show = (v) => (loading ? "…" : v);

  const stats = [
    {
      title: "ไฟล์ Excel ทั้งหมด",
      value: show(files.length),
      unit: "ไฟล์",
      isPositive: true,
      sub: `ขนาดรวม ${formatFileSize(totalSize)}`,
      icon: FileSpreadsheet,
      iconBg: "bg-blue-50 text-[#0C5CA8]",
      menu: "file",
    },
    {
      title: "อัปโหลดใน 7 วันล่าสุด",
      value: show(thisWeekCount),
      unit: "ไฟล์",
      isPositive: true,
      sub: "นับจากวันที่อัปโหลด",
      icon: Upload,
      iconBg: "bg-blue-50 text-blue-700",
      menu: "file",
    },
    {
      title: "สัปดาห์ล่าสุดในระบบ",
      value: show(latestWeek ? `W${latestWeek}` : "-"),
      unit: "",
      isPositive: true,
      sub: "จาก week_no ของไฟล์",
      icon: Calendar,
      iconBg: "bg-amber-50 text-amber-700",
      menu: "order",
    },
    {
      title: "อัปโหลดล่าสุด",
      value: show(latest ? formatDateTime(latest.uploaded_at) : "-"),
      unit: "",
      isPositive: true,
      sub: latest ? latest.original_filename : "ยังไม่มีไฟล์",
      icon: Clock,
      iconBg: "bg-teal-50 text-teal-700",
      menu: "file",
    },
  ];

  const quickActions = [
    {
      title: "จัดการไฟล์ Excel",
      subTitle: "File Manager",
      desc: "อัปโหลด ลบ หรือดูตัวอย่างข้อมูลไฟล์ Excel ประจำสัปดาห์",
      menu: "file",
      icon: FileSpreadsheet,
      accent: "from-[#0C5CA8] to-blue-600",
      tag: `${files.length} ไฟล์`,
    },
    {
      title: "ตรวจสอบคำสั่งซื้อ (Order)",
      subTitle: "Order Management",
      desc: "เลือกรอบไฟล์เพื่อตรวจเช็ครายชื่อลูกค้า ยอดเงิน และเลข Tracking",
      menu: "order",
      icon: ShoppingBag,
      accent: "from-blue-600 to-indigo-600",
      tag: "เลือกไฟล์ก่อน",
    },
    {
      title: "โต๊ะตรวจแพ็คสินค้า (Packing)",
      subTitle: "Packing Workstation",
      desc: "เลือกรอบไฟล์เพื่อสแกนบาร์โค้ด SKU บรรจุกล่อง และพิมพ์ใบปะหน้า",
      menu: "packing",
      icon: Boxes,
      accent: "from-amber-500 to-orange-600",
      tag: "สแกนบาร์โค้ด",
    },
  ];

  return (
    <div className="overview-page">


      {/* 2. สถิติ 4 ช่อง (Executive KPI Cards) */}
      <div className="overview-stats-grid">
        {stats.map((s, idx) => {
          const Icon = s.icon;
          return (
            <div
              key={idx}
              onClick={() => onNavigate(s.menu)}
              className="overview-stat-card group"
            >
              <div className="overview-row-between">
                <span className="overview-stat-title">{s.title}</span>
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110 shadow-xs ${s.iconBg}`}
                >
                  <Icon className="overview-stat-icon" />
                </div>
              </div>

              <div>
                <div className="overview-stat-value-row">
                  <span className="overview-stat-value">
                    {s.value}
                  </span>
                  <span className="overview-stat-unit">{s.unit}</span>
                </div>
                <p className="overview-stat-sub">{s.sub}</p>
              </div>

              <div className="overview-stat-trend">
                <span
                  className={`font-semibold flex items-center gap-1 ${
                    s.isPositive ? "text-[#0C5CA8]" : "text-amber-600"
                  }`}
                >
                </span>
                <ArrowUpRight className="overview-trend-icon" />
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. ทางลัดไปยังเมนูหลัก (Quick Actions) */}
      <div className="overview-section">
        <div className="overview-row-between">
          <div>
            <h2 className="overview-section-title">
              การทำงานหลัก (Quick Workflows)
            </h2>
            <p className="overview-section-subtitle">เข้าถึงเครื่องมือจัดการไฟล์ ออเดอร์ และการแพ็ค</p>
          </div>
        </div>

        <div className="overview-actions-grid">
          {quickActions.map((qa, idx) => {
            const Icon = qa.icon;
            return (
              <div
                key={idx}
                onClick={() => onNavigate(qa.menu)}
                className="overview-action-card group"
              >
                <div className="overview-action-body">
                  <div className="overview-row-between">
                    <div
                      className={`w-12 h-12 bg-gradient-to-tr ${qa.accent} text-white rounded-2xl flex items-center justify-center shadow-md group-hover:scale-105 transition-transform`}
                    >
                      <Icon className="overview-action-icon" />
                    </div>
                    <span className="overview-action-tag">
                      {qa.tag}
                    </span>
                  </div>

                  <div>
                    <span className="overview-action-subtitle">
                      {qa.subTitle}
                    </span>
                    <h3 className="overview-action-title">
                      {qa.title}
                    </h3>
                    <p className="overview-action-desc">
                      {qa.desc}
                    </p>
                  </div>
                </div>

                <div className="overview-action-link">
                  <span>เปิดใช้งานส่วนนี้</span>
                  <ArrowRight className="overview-action-arrow" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. กิจกรรมล่าสุด & ข้อมูลรถขนส่ง */}
      <div className="overview-bottom-grid">
        {/* ฝั่งซ้าย: ประวัติกิจกรรม */}
        <div className="overview-activity-card">
          <div className="overview-row-between">
            <h3 className="overview-activity-title">
              บันทึกกิจกรรมล่าสุดในระบบ (Activity Log)
            </h3>
            <span className="overview-muted-text">ล่าสุด 5 รายการ</span>
          </div>

          <div className="overview-activity-list">
            {error && <p className="overview-muted-text">{error}</p>}
            {!error && !loading && sorted.length === 0 && (
              <p className="overview-muted-text">ยังไม่มีกิจกรรม</p>
            )}
            {sorted.slice(0, 5).map((f) => (
              <div key={f.id} className="overview-activity-item">
                <div className="overview-activity-main">
                  <span className="overview-dot-upload"></span>
                  <div>
                    <p className="overview-activity-text">
                      อัปโหลดไฟล์ {f.original_filename}
                    </p>
                    <p className="overview-muted-text">
                      ขนาด {formatFileSize(f.file_size)} • สัปดาห์ W{f.week_no}
                    </p>
                  </div>
                </div>
                <span className="overview-activity-time">{formatDateTime(f.uploaded_at)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
