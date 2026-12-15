"use client";

import { useActionState, useEffect } from "react";
import { redeemGift } from "../gift/actions";
import s from "../gift/Gift.module.css";

export function RedeemForm({ code }: { code: string }) {
  const [state, act, pending] = useActionState(redeemGift, {});
  useEffect(() => {
    if (state.url) location.assign(state.url);
  }, [state.url]);
  return (
    <form action={act} className={s.form}>
      <label>
        Gift code
        <input
          name="code"
          defaultValue={code}
          required
          placeholder="GIFT-XXXX-XXXX"
          autoCapitalize="characters"
          autoComplete="off"
          className={s.code}
        />
      </label>
      {state.error && (
        <p role="alert" className={s.err}>
          {state.error}
        </p>
      )}
      <button type="submit" className={s.cta} disabled={pending}>
        {pending ? "Opening…" : "Open my gift"}
      </button>
    </form>
  );
}
