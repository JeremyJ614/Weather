"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import s from "./JoinFlow.module.css";

type Embedded = { mount: (el: HTMLElement) => void; destroy: () => void };
type StripeJs = (pk: string) => {
  initEmbeddedCheckout: (o: {
    fetchClientSecret: () => Promise<string>;
  }) => Promise<Embedded>;
};

let loading: Promise<StripeJs> | null = null;

/** Stripe.js, loaded once and only when someone opens the payment sheet. */
function loadStripe(): Promise<StripeJs> {
  const w = window as unknown as { Stripe?: StripeJs };
  if (w.Stripe) return Promise.resolve(w.Stripe);
  loading ??= new Promise((ok, fail) => {
    const tag = document.createElement("script");
    tag.src = "https://js.stripe.com/v3/";
    tag.async = true;
    const failed = () => {
      loading = null;
      tag.remove();
      fail(new Error("Stripe didn't load"));
    };
    tag.onload = () => (w.Stripe ? ok(w.Stripe) : failed());
    tag.onerror = failed;
    document.head.appendChild(tag);
  });
  return loading;
}

/**
 * Pay inside the site (W9-5): Stripe's Embedded Checkout in a bottom sheet, so the app never
 * leaves for another page. Apple Pay and Google Pay sit at the top when the device has them
 * (W9-6); the card form is below. Stripe returns to `/join?paid=1` when it's done.
 */
export function PaySheet({
  secret,
  pk,
  title,
  onClose,
  onHosted,
}: {
  secret: string;
  pk: string;
  title: string;
  onClose: () => void;
  /** Pays on Stripe's own page instead, when the form here won't load. */
  onHosted?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live: Embedded | null = null;
    let gone = false;
    loadStripe()
      .then((S) =>
        S(pk).initEmbeddedCheckout({ fetchClientSecret: async () => secret }),
      )
      .then((c) => {
        if (gone) return c.destroy();
        live = c;
        if (box.current) c.mount(box.current);
      })
      .catch(() => !gone && setFailed(true));
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      gone = true;
      live?.destroy();
      document.body.style.overflow = prev;
    };
  }, [secret, pk, tries]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className={s.scrim} role="dialog" aria-modal aria-label={title}>
      <div className={s.sheet}>
        <div className={s.sheetHead}>
          <span className={s.grip} aria-hidden />
          <b>{title}</b>
          <button
            type="button"
            className={s.close}
            onClick={onClose}
            aria-label="Close payment"
          >
            <X aria-hidden />
          </button>
        </div>
        {failed ? (
          <div className={s.retry} role="alert">
            <p className={s.payErr}>
              The payment form couldn&apos;t load. Nothing was charged.
            </p>
            <button
              type="button"
              className={s.cta}
              onClick={() => {
                setFailed(false);
                setTries(tries + 1);
              }}
            >
              Try again
            </button>
            {onHosted && (
              <button type="button" className={s.free} onClick={onHosted}>
                Pay on Stripe&apos;s page instead
              </button>
            )}
          </div>
        ) : (
          <div ref={box} className={s.stripe} aria-busy>
            <span className={s.spin} aria-hidden />
          </div>
        )}
        <p className={s.fine}>
          Payments by Stripe. Your card never touches our servers, and you get a
          receipt by email.
        </p>
      </div>
    </div>
  );
}
