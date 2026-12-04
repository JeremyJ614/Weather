import { redirect } from "next/navigation";

/** Contact forms moved into Admin → Contact box & forms. */
export default function ContactFormsAdmin() {
  redirect("/admin/inbox#forms");
}
