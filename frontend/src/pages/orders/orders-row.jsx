// แถวเดียวของตาราง Orders (memo ไว้ ไม่วาดใหม่ถ้าข้อมูลแถวไม่เปลี่ยน)
import { memo } from "react";
import { Ban, Eye, TriangleAlert } from "lucide-react";
import { ORDER_EYE_ENABLED, ORDER_FIRST_COL } from "../../config";
import Highlight from "../../components/highlight";
import StatusBadge from "./orders-status";
import { AGING_CLASS, agingText, isCancelled, isUrgent } from "./orders-display";
import "../../styles/pages/orders.css";

const LINK_TITLES = {
  packed: { done: "View this order's Packing List", cancel: "View cancellation reason" },
  sent: { done: "Go to the delivery confirmation page", cancel: "View cancellation reason" },
};

const OrderRow = memo(function OrderRow({ order, idx, checked, isJobDoor, onOpen, onStatusLink, q }) {
  // ส่วนที่ตรงกับคำค้น = ไฮไลต์เหลือง
  const H = (v) => <Highlight text={v} q={q} />;
  // คลิกที่แถว (หรือ Tab มาที่แถวแล้วกด Enter) = ดูรายละเอียด
  const openByClick = (e) => {
    if (e.target.closest("button, a, input")) return;
    if (window.getSelection()?.toString()) return; // ลากคลุมข้อความเพื่อคัดลอก ไม่ใช่คลิก
    onOpen(order);
  };
  const openByEnter = (e) => {
    if (e.key !== "Enter" || e.target !== e.currentTarget) return;
    e.preventDefault();
    onOpen(order);
  };
  return (
                    <tr data-idx={idx} data-cancelled={isCancelled(order) || undefined} className={`orders-order-row ${isCancelled(order) ? "orders-row-cancelled" : ""} ${checked ? "orders-row-picked" : ""}`} tabIndex={0} onClick={openByClick} onKeyDown={openByEnter}>
                      {ORDER_FIRST_COL && (
                      <td className="orders-order-detail-col">
                        <span className="orders-detail-slot">
                        {/* ช่องติ๊กกับปุ่มดูรายละเอียดมีอยู่ตลอด สลับการแสดงด้วย CSS (class selecting บนกรอบตาราง)
                            กดปุ่ม Select แล้วไม่ต้องวาดแถวใหม่ทั้งตาราง จึงไม่ต้องขึ้นโหลด */}
                        {isCancelled(order) ? (
                          // ยกเลิกแล้ว = เลือกไม่ได้: แสดงไอคอนห้ามแทนช่องติ๊ก
                          <Ban className="orders-row-check orders-row-ban" aria-label="Cancelled, can't be selected" />
                        ) : (
                          <input type="checkbox" className="orders-row-check" checked={checked} readOnly aria-label="Select row" />
                        )}
                        {ORDER_EYE_ENABLED && (
                        <button
                          type="button"
                          onClick={() => onOpen(order)}
                          title="View details"
                          aria-label="View details"
                          className="orders-order-detail-btn orders-row-detail-icon"
                        >
                          <Eye className="orders-icon" />
                        </button>
                        )}
                        </span>
                      </td>
                      )}
                      <td className="orders-cell-item">{H(order.item)}</td>
                      <td className="col-key orders-col-po orders-cell-bold">
                        <span className="orders-order-po">
                          <span className="orders-order-dot-slot">
                            {isUrgent(order) && <TriangleAlert className="orders-order-urgent-mark" role="img" aria-label="Urgent" title="Urgent" />}
                          </span>
                          <span className="orders-po-text" title={order.poNo}>{H(order.poNo)}</span>
                        </span>
                      </td>
                      <td className="col-key orders-col-so orders-cell-mono-center">
                        {/* SO ไม่ใช่เลข 10 หลัก (เช่น "รอ SCM ทำราคา") = ตัวแดง แบบเดียวกับหน้า Packing */}
                        {order.so && order.so !== "-" && !/^\d{10}$/.test(order.so)
                          ? <span className="orders-so-warn orders-so-text" title="This SO doesn't look like a valid SO number. Check the Excel file.">{H(order.so)}</span>
                          : H(order.so)}
                      </td>
                      <td className="orders-cell-center"><StatusBadge value={order.statusPacked} onLink={(st) => onStatusLink(order, "packed", st)} linkTitle={LINK_TITLES.packed} kind="packed" /></td>
                      <td className="orders-cell-center"><StatusBadge value={order.statusSent} onLink={(st) => onStatusLink(order, "sent", st)} linkTitle={LINK_TITLES.sent} kind="sent" /></td>
                      <td className="orders-cell-center">
                        {order.agingLevel === "muted" || order.aging === "-" ? (
                          <span className="orders-dash">-</span>
                        ) : (
                          <span className={`orders-aging-value ${AGING_CLASS[order.agingLevel] || ""}`}>{agingText(order)}</span>
                        )}
                      </td>
                      <td title={order.partDescription} className="orders-cell-desc">
                        {H(order.partDescription)}
                      </td>
                      <td className="col-key orders-col-qty orders-cell-qty">{order.qty?.toLocaleString()}</td>
                      <td className="orders-cell-part-no" title={order.haierPartNo}>{H(order.haierPartNo)}</td>
                      <td className="orders-cell-part-no" title={order.customerPartNo}>{H(order.customerPartNo)}</td>
                      {isJobDoor && (
                        <td className="orders-cell-mono-center">{order.jobNo ? H(order.jobNo) : "-"}</td>
                      )}
                      <td className="orders-cell-week">{H(order.week)}</td>
                      <td className="orders-cell-week">
                        {order.submitDate === "-" ? <span className="orders-dash">-</span> : order.submitDate}
                      </td>
                      <td className="orders-cell-muted">{H(order.startDate)}</td>
                      <td className="col-key orders-col-target orders-cell-bold-center">{H(order.targetDelivery)}</td>
                      <td className="orders-cell-customer" title={order.customer}>{H(order.customer)}</td>
                      <td className="orders-cell-muted">{H(order.customerId)}</td>
                      <td className="orders-cell-muted">{H(order.orderReceived)}</td>
                    </tr>
  );
});

export default OrderRow;
