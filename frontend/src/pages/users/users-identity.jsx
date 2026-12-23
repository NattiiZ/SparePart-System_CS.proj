import Highlight from "../../components/highlight";
import { getInitials } from "../../utils/initials";

// ตัวคนในรายการคำขอ: วงกลมตัวย่อ ชื่อ และรหัสพนักงาน (ใช้ร่วม Account requests และ Password resets)
// children = ของต่อท้ายชื่อ เช่น ลูกศรกางรายละเอียด / query = คำค้นที่จะไฮไลต์
export default function UsersIdentity({ firstName = "", lastName = "", employeeId, query, children }) {
  return (
    <span className="users-identity">
      <span className="users-avatar" aria-hidden="true">{getInitials(firstName, lastName)}</span>
      <span className="users-identity-text">
        <span className="users-name"><span><Highlight text={`${firstName} ${lastName}`} q={query} words /></span>{children}</span>
        <span className="users-id"><Highlight text={employeeId} q={query} words /></span>
      </span>
    </span>
  );
}
