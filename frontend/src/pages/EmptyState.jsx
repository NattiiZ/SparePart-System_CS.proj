import { Inbox } from "lucide-react";

// กล่องแจ้งว่าไม่มีรายการ ใช้ในหน้าคำขอต่างๆ
export default function EmptyState({ title, desc, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="flex items-center justify-center w-14 h-14 mb-1 rounded-full bg-[#0C5CA8]/10 text-[#0C5CA8]">
        <Icon className="w-7 h-7" />
      </div>
      <p className="text-sm font-bold text-slate-700">{title}</p>
      {desc && <p className="text-xs text-slate-400">{desc}</p>}
    </div>
  );
}
