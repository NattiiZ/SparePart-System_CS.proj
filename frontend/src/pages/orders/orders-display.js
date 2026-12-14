// =====================================================================
// ตัวช่วยแสดงผลข้อมูล order (ใช้ร่วมกันหลายส่วนของหน้า Orders และหน้า Packing)
// =====================================================================
import { orderState } from "../../services/orders";
import orderPageStyles from "../../styles/pages/orders.module.css";

// สีตัวเลข Aging ตามระดับ (ใช้ร่วมกับหน้า Packing)
export const AGING_CLASS = { overdue: orderPageStyles.agingOverdue, urgent: orderPageStyles.agingUrgent, ok: orderPageStyles.agingOk };

export const isUrgent = (order) => order.orderType.toLowerCase().includes("urgent");

// แท็กสถานะเป็นแท็กธรรมดา (ไม่ทำเป็นลิงก์) ตามแนว design system ทั่วไป
// ถ้ามีการกระทำต่อ (finish / cancel) ให้เป็นปุ่มไอคอนเล็กแยกอยู่ข้างแท็ก พร้อม tooltip
// onLink: ถ้ามี จะเว้นช่องไอคอนไว้ข้างแท็กทุกแถว (แท็กจึงตรงแนวเดียวกัน) และแสดงปุ่มเฉพาะ done/cancel
// Aging แสดงเป็นตัวเลขจำนวนวันอย่างเดียว: เหลือ 1 วัน = 1, วันนี้ = 0, เลยกำหนด 1 วัน = -1 (หน่วยอยู่ที่หัวคอลัมน์)
export const agingText = (o) => (o.agingDays === null || o.agingDays === undefined ? o.aging : String(o.agingDays));

// แถวที่มี Cancel (Packed หรือ Sent) = เทา เลือกไม่ได้
export const isCancelled = (o) => orderState(o.statusPacked) === "cancel" || orderState(o.statusSent) === "cancel";
