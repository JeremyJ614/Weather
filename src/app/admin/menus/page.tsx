import { redirect } from "next/navigation";

/** Menu & theme defaults moved into Admin → Menus & theme. */
export default function MenusAdmin() {
  redirect("/admin/navigation#defaults");
}
