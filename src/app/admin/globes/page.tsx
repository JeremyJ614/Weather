import { redirect } from "next/navigation";

/** Globes moved into Admin → Maps & Globes. */
export default function GlobesAdmin() {
  redirect("/admin/maps#globes");
}
