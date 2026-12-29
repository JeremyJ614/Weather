"use client";

import { useActionState } from "react";
import Link from "@/components/IntentLink";
import { askResponder } from "./actions";
import s from "./Perks.module.css";

const ROLES = [
  "SKYWARN spotter",
  "Firefighter",
  "EMS",
  "Police",
  "Emergency manager",
  "Other first responder",
];

/** Asking for the spotter / first-responder discount: role, agency and a photo of the card. */
export function Responder({
  status,
  signedIn,
}: {
  status: "none" | "pending" | "approved" | "declined";
  signedIn: boolean;
}) {
  const [state, act, sending] = useActionState(askResponder, {});
  if (status === "approved")
    return (
      <p className={s.on}>
        You&apos;re approved. The discount is applied at checkout.
      </p>
    );
  if (status === "pending" || state.ok)
    return (
      <p className={s.on} role="status">
        {state.ok ?? "Your request is in. We'll let you know soon."}
      </p>
    );
  if (!signedIn)
    return (
      <>
        <p>
          Make your free account first (about a minute); you come straight back
          here to ask for it.
        </p>
        <Link
          className={s.btn}
          href={`/signup?next=${encodeURIComponent("/join?offer=responder")}`}
        >
          Make my account
        </Link>
        <Link
          className={s.textLink}
          href={`/login?next=${encodeURIComponent("/join?offer=responder")}`}
        >
          I have one
        </Link>
      </>
    );
  return (
    <form action={act} className={s.form}>
      <label>
        Role
        <select name="role" defaultValue="" required>
          <option value="" disabled>
            Choose…
          </option>
          {ROLES.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      <label>
        Agency, department or spotter ID
        <input name="agency" maxLength={120} required />
      </label>
      <label>
        Photo of your ID or spotter card
        <input name="photo" type="file" accept="image/*" required />
      </label>
      {state.error && (
        <small className={s.err} role="alert">
          {state.error}
        </small>
      )}
      <button type="submit" className={s.btn} disabled={sending}>
        {sending ? "Sending…" : "Ask for the discount"}
      </button>
      <small className={s.muted}>
        Only the team sees the photo, and only to check it.
      </small>
    </form>
  );
}
