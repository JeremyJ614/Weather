import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { getContactForms } from "@/lib/help/forms";
import { FormsEditor } from "../contact-forms/FormsEditor";
import { Message, type Msg } from "./Message";

export const metadata: Metadata = {
  title: "Contact box & forms · Admin · StormSync Media",
};

/**
 * Admin → Contact box & forms: the inbox (messages from every form, VIP #32, kept one year) and
 * the Contact Us forms editor, as two tabs (owner, Fix it List #44).
 */
export default async function Inbox() {
  const { supabase } = await requireAdmin("inbox");
  const { data } = await supabase
    .from("contact_messages")
    .select("id, form, name, email, subject, body, read, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as Msg[];
  // Disaster Response organization sign-ups carry their approval with them.
  const ids = rows.filter((m) => m.form === "disaster-org").map((m) => m.id);
  if (ids.length) {
    const { data: orgs } = await supabase
      .from("disaster_orgs")
      .select("id, status, message_id")
      .in("message_id", ids);
    for (const r of orgs ?? []) {
      const m = rows.find((x) => x.id === r.message_id);
      if (m) m.review = { id: r.id, status: r.status };
    }
  }
  const unread = rows.filter((m) => !m.read).length;
  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <h1 className="display text-3xl text-accent">Contact box &amp; forms</h1>
      <AdminTabs
        tabs={[
          {
            id: "inbox",
            label: unread ? `Inbox (${unread})` : "Inbox",
            panel: (
              <section className="grid gap-4">
                <p className="text-sm text-muted">
                  {unread} unread of {rows.length}. Every form that writes to
                  the team lands here, tagged with the form it came from.
                  Disaster Response sign-ups are approved or declined here.
                  Messages are kept for a year.
                </p>
                {!rows.length ? (
                  <p className="text-muted">No messages yet.</p>
                ) : (
                  <ul className="grid gap-2">
                    {rows.map((m) => (
                      <Message key={m.id} m={m} />
                    ))}
                  </ul>
                )}
              </section>
            ),
          },
          {
            id: "forms",
            label: "Forms",
            panel: (
              <section className="grid gap-4">
                <p className="text-sm text-muted">
                  Each form is a tab on the Contact Us page. Every message lands
                  in the Inbox tagged with its form, and you get a notice, a
                  push and an email. Every form asks for a name, an email and a
                  message; you can rename those and add anything else.
                </p>
                <FormsEditor forms={await getContactForms()} />
              </section>
            ),
          },
        ]}
      />
    </main>
  );
}
