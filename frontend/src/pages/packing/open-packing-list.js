// เรียกเปิด popup ใบ Packing List จากหน้าไหนก็ได้ (key = คีย์ใบย่อยจาก subKeyOf หรือคีย์ใบรวม)
export const OPEN_EVENT = "packing-list:open";

export const openPackingList = (key) => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: key }));
