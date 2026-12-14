// แถวเดียวของตาราง Orders (memo ไว้ ไม่วาดใหม่ถ้าข้อมูลแถวไม่เปลี่ยน)
import { memo } from "react";
import { Ban, Eye, TriangleAlert } from "lucide-react";
import Highlight from "../../components/highlight";
import StatusBadge from "./orders-status";
import { AGING_CLASS, agingText, isCancelled, isUrgent } from "./orders-display";
import orderPageStyles from "../../styles/pages/orders.module.css";

const LINK_TITLES = {
  packed: { done: "View this order's Packing List", cancel: "View cancellation reason" },
  sent: { done: "Go to the delivery confirmation page", cancel: "View cancellation reason" },
};

const OrderRow = memo(function OrderRow({ order, idx, checked, isJobDoor, onOpen, onStatusLink, q }) {
  // ส่วนที่ตรงกับคำค้น = ไฮไลต์เหลือง
  const H = (v) => <Highlight text={v} q={q} />;
  return (
                    <tr data-idx={idx} data-cancelled={isCancelled(order) || undefined} className={`${orderPageStyles.orderRow} ${isCancelled(order) ? orderPageStyles.rowCancelled : ""} ${checked ? orderPageStyles.rowPicked : ""}`} onDoubleClick={() => onOpen(order)}>
                      <td className={orderPageStyles.orderDetailCol}>
                        <span className={orderPageStyles.detailSlot}>
                        {/* ช่องติ๊กกับปุ่มดูรายละเอียดมีอยู่ตลอด สลับการแสดงด้วย CSS (class selecting บนกรอบตาราง)
                            กดปุ่ม Select แล้วไม่ต้องวาดแถวใหม่ทั้งตาราง จึงไม่ต้องขึ้นโหลด */}
                        {isCancelled(order) ? (
                          // ยกเลิกแล้ว = เลือกไม่ได้: แสดงไอคอนห้ามแทนช่องติ๊ก
                          <Ban className={`${orderPageStyles.rowCheck} ${orderPageStyles.rowBan}`} aria-label="Cancelled, can't be selected" />
                        ) : (
                          <input type="checkbox" className={orderPageStyles.rowCheck} checked={checked} readOnly aria-label="Select row" />
                        )}
                        <button
                          type="button"
                          onClick={() => onOpen(order)}
                          title="View details"
                          aria-label="View details"
                          className={`${orderPageStyles.orderDetailBtn} ${orderPageStyles.rowDetailIcon}`}
                        >
                          <Eye className={orderPageStyles.icon} />
                        </button>
                        </span>
                      </td>
                      <td className={orderPageStyles.cellItem}>{H(order.item)}</td>
                      <td className={`col-key ${orderPageStyles.colPo} ${orderPageStyles.cellBold}`}>
                        <span className={orderPageStyles.orderPo}>
                          <span className={orderPageStyles.orderDotSlot}>
                            {isUrgent(order) && <TriangleAlert className={orderPageStyles.orderUrgentMark} role="img" aria-label="Urgent" title="Urgent" />}
                          </span>
                          <span>{H(order.poNo)}</span>
                        </span>
                      </td>
                      <td className={`col-key ${orderPageStyles.colSo} ${orderPageStyles.cellMonoCenter}`}>
                        {/* SO ไม่ใช่เลข 10 หลัก (เช่น "รอ SCM ทำราคา") = ตัวแดง แบบเดียวกับหน้า Packing */}
                        {order.so && order.so !== "-" && !/^\d{10}$/.test(order.so)
                          ? <span className={orderPageStyles.soWarn} title="This SO doesn't look like a valid SO number. Check the Excel file.">{H(order.so)}</span>
                          : H(order.so)}
                      </td>
                      <td className={orderPageStyles.cellCenter}><StatusBadge value={order.statusPacked} onLink={(st) => onStatusLink(order, "packed", st)} linkTitle={LINK_TITLES.packed} kind="packed" /></td>
                      <td className={orderPageStyles.cellCenter}><StatusBadge value={order.statusSent} onLink={(st) => onStatusLink(order, "sent", st)} linkTitle={LINK_TITLES.sent} kind="sent" /></td>
                      <td className={orderPageStyles.cellCenter}>
                        {order.agingLevel === "muted" || order.aging === "-" ? (
                          <span className={orderPageStyles.dash}>-</span>
                        ) : (
                          <span className={`${orderPageStyles.agingValue} ${AGING_CLASS[order.agingLevel] || ""}`}>{agingText(order)}</span>
                        )}
                      </td>
                      <td title={order.partDescription} className={orderPageStyles.cellDesc}>
                        {H(order.partDescription)}
                      </td>
                      <td className={`col-key ${orderPageStyles.colQty} ${orderPageStyles.cellQty}`}>{order.qty?.toLocaleString()}</td>
                      <td className={orderPageStyles.cellPartNo}>{H(order.haierPartNo)}</td>
                      <td className={orderPageStyles.cellPartNo}>{H(order.customerPartNo)}</td>
                      {isJobDoor && (
                        <td className={orderPageStyles.cellMonoCenter}>{order.jobNo ? H(order.jobNo) : "-"}</td>
                      )}
                      <td className={orderPageStyles.cellWeek}>{H(order.week)}</td>
                      <td className={orderPageStyles.cellWeek}>
                        {order.submitDate === "-" ? <span className={orderPageStyles.dash}>-</span> : order.submitDate}
                      </td>
                      <td className={orderPageStyles.cellMuted}>{H(order.startDate)}</td>
                      <td className={`col-key ${orderPageStyles.colTarget} ${orderPageStyles.cellBoldCenter}`}>{H(order.targetDelivery)}</td>
                      <td className={orderPageStyles.cellCustomer}>{H(order.customer)}</td>
                      <td className={orderPageStyles.cellMuted}>{H(order.customerId)}</td>
                      <td className={orderPageStyles.cellMuted}>{H(order.orderReceived)}</td>
                    </tr>
  );
});

export default OrderRow;
