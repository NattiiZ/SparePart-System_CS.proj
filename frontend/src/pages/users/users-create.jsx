// ป็อปอัปสร้างบัญชีใหม่ (เปิดจากปุ่ม New user ในแท็บ User list) สร้างเสร็จได้ลิงก์ตั้งรหัสผ่าน
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, ShieldAlert, UserPlus, X } from "lucide-react";
import CheckedInput from "../../components/checked-input";
import Dropdown from "../../components/dropdown";
import useModalExit from "../../hooks/use-modal-exit";
import { runAction } from "../../utils/action-status";
import { ENGLISH_NAME_ERROR, MAX_NAME, createUser, emailProblem, formatName, getErrorMessage, isEnglishName, isValidEmail, nameProblem } from "../../services/api";

import "../../styles/pages/users-create.css";

const EMPTY_FORM = { employeeId: "", firstName: "", lastName: "", email: "", role: "" };

// ข้อความผิดพลาดแรกที่เจอ ("" = ผ่าน)
const checkForm = (form) => {
  if (!form.employeeId) return "Please enter an employee ID";
  if (!form.firstName || !form.lastName) return "Please enter first and last name";
  if (!isEnglishName(form.firstName) || !isEnglishName(form.lastName)) return ENGLISH_NAME_ERROR;
  if (!form.email) return "Please enter an email";
  if (!isValidEmail(form.email)) return "Invalid email format";
  if (!form.role) return "Please select a department";
  return "";
};

// roleOptions = Departmentที่เลือกได้ / onCreated(data) = สร้างสำเร็จ (data มีลิงก์ตั้งรหัสผ่าน) รอให้เสร็จก่อนปิดวงหมุน
export default function UsersCreate({ roleOptions, onCreated, onDone, onClose }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [closing, close] = useModalExit(onClose);
  const dialogRef = useRef(null);
  const creatingAdmin = form.role === "admin";
  const isEmpty = Object.values(form).every((value) => !value);

  const setField = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setError("");
  };

  useEffect(() => {
    // เมนู dropdown ที่เปิดอยู่รับ Esc ไปก่อน (defaultPrevented)
    const onKey = (e) => e.key === "Escape" && !e.defaultPrevented && !saving && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [saving, close]);

  // Tab วนอยู่ในกล่อง ไม่หลุดไปหลังฉาก
  const keepFocus = (e) => {
    if (e.key !== "Tab") return;
    const items = [...dialogRef.current.querySelectorAll("button, input")].filter((el) => !el.disabled);
    const edge = e.shiftKey ? items[0] : items[items.length - 1];
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? items[items.length - 1] : items[0]).focus();
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const values = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]));
    const problem = checkForm(values);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const data = await runAction("Creating account...", async () => {
        const created = await createUser(values);
        await onCreated();
        return created;
      }, { success: null });
      onDone(data); // ขึ้นลิงก์หลังวงหมุนปิดแล้ว ไม่ทับกัน
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't create account"));
      setSaving(false);
    }
  };

  // check = ตรวจรูปแบบเมื่อออกจากช่อง (ไม่ใส่ = ไม่ตรวจ)
  const textField = (key, label, { check = () => "", ...props }) => (
    <label className="users-create-field">
      <span className="users-create-label">{label}</span>
      <CheckedInput check={check} value={form[key]} onChange={(e) => setField(key, e.target.value)} autoComplete="off" className="users-create-input" {...props} />
    </label>
  );

  // กดนอกกล่องปิดได้เฉพาะตอนยังไม่ได้กรอกอะไร กันข้อมูลหายเพราะกดพลาด
  return createPortal(
    <div className="users-create-overlay" data-anim="" data-closing={closing || undefined}
      onMouseDown={(e) => e.target === e.currentTarget && isEmpty && !saving && close()}>
      <form ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="users-create-title" noValidate
        onSubmit={submit} onKeyDown={keepFocus} className="users-create-dialog">
        <div className="users-create-head">
          <span className="users-create-head-icon"><UserPlus /></span>
          <div>
            <h2 id="users-create-title" className="users-create-title">New user</h2>
            <p className="users-create-desc">You'll get a password link to send to the user</p>
          </div>
          <button type="button" onClick={close} disabled={saving} className="users-create-close" aria-label="Close"><X /></button>
        </div>

        <div className="users-create-body">
          {textField("employeeId", "Employee ID", {
            autoFocus: true,
            inputMode: "numeric",
            maxLength: 50,
            placeholder: "Used to sign in",
            onChange: (e) => setField("employeeId", e.target.value.replace(/[^0-9]/g, "")),
          })}
          <div className="users-create-names">
            {textField("firstName", "First name", { check: nameProblem, format: formatName, maxLength: MAX_NAME, placeholder: "Somjit" })}
            {textField("lastName", "Last name", { check: nameProblem, format: formatName, maxLength: MAX_NAME, placeholder: "Jaidee" })}
          </div>
          {textField("email", "Email", { check: emailProblem, type: "email", placeholder: "name@company.com" })}
          <div className="users-create-field">
            <span className="users-create-label">Department</span>
            <Dropdown value={form.role} onChange={(role) => setField("role", role)} options={roleOptions}
              placeholder="Select department" title="Department" highlight={creatingAdmin} className="users-create-role" />
          </div>
          {creatingAdmin && (
            <p className="users-create-note users-create-note-admin">
              <ShieldAlert /> Admin accounts can manage users and approve requests. Double-check before creating
            </p>
          )}
          {error && <p role="alert" className="users-create-note users-create-note-error"><AlertCircle /> {error}</p>}
        </div>

        <div className="users-create-actions">
          <button type="button" onClick={close} disabled={saving} className="users-create-cancel">Cancel</button>
          <button type="submit" disabled={saving} className="users-create-submit">
            {saving ? "Creating..." : creatingAdmin ? "Create admin" : "Create user"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
