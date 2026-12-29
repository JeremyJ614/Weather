"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "@/components/IntentLink";
import { ArrowLeft, CornerDownLeft, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { HumanCheck } from "@/features/account/HumanCheck";
import { signInWithGoogle } from "../login/actions";
import { startSignup } from "./actions";
import { emailTypo } from "@/lib/account/emailTypo";
import s from "../welcome/Interactive.module.css";

/** Email and a human check, then straight into the signup questions: no email to confirm. */
export function SignupStart({
  next,
  login = "/login",
  back = "/",
  then = "then pick your plan",
}: {
  next: string;
  /** Log in instead, coming back to the same place. */
  login?: string;
  back?: string;
  /** Where the questions lead, in a few words. */
  then?: string;
}) {
  const [start, startAction, startPending] = useActionState(startSignup, null);
  const [human, setHuman] = useState(false);
  const [email, setEmail] = useState("");
  // The human check runs while the email is typed; Continue never waits on it unless it's
  // still going, and then the form sends itself the moment it passes (W9-8).
  const [queued, setQueued] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!queued || !human) return;
    queueMicrotask(() => setQueued(false));
    form.current?.requestSubmit();
  }, [queued, human]);
  const typo = emailTypo(email);
  const [g, googleAction, googlePending] = useActionState(
    signInWithGoogle,
    null,
  );
  const err = start?.error ?? g?.error;
  return (
    <main className={s.shell}>
      <div className={s.top}>
        <Link
          href={back}
          className="btn-dark inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-4 text-[13px] font-semibold"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back
        </Link>
        <Link
          href="?showcase"
          scroll={false}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line px-3 text-[12.5px] font-semibold text-accent"
        >
          <Sparkles className="size-4" aria-hidden /> See what you get
        </Link>
      </div>
      <div className={s.stage}>
        <section className={`${s.step} ${s.on}`}>
          <form
            id="signup-email"
            ref={form}
            action={startAction}
            className="grid gap-5"
            onSubmit={(e) => {
              if (human) return;
              e.preventDefault();
              setQueued(true);
            }}
          >
            <input type="hidden" name="next" value={next} />
            <h1 className={s.q}>
              <small>STEP 1 · YOUR EMAIL</small>
              What&apos;s your email?
            </h1>
            <p className={s.help}>
              No confirmation email: you&apos;ll go straight to a few quick
              questions, {then}.
            </p>
            <input
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              autoFocus
              placeholder="you@example.com"
              className={s.field}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            {typo && (
              <p className="-mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                Did you mean <b className="text-text">{typo}</b>?
                <button
                  type="button"
                  className="inline-flex min-h-9 items-center rounded-full border border-[var(--lit-line)] px-3 text-[13px] font-semibold text-accent"
                  onClick={() => setEmail(typo)}
                >
                  Use {typo.split("@")[1]}
                </button>
              </p>
            )}
            <input
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden
              className="absolute -left-[9999px] h-px w-px opacity-0"
            />
            <HumanCheck onDone={setHuman} quiet />
            {err && (
              <p role="alert" className={s.error}>
                {err}
                {/already has an account/.test(err) && (
                  <Link
                    href={login}
                    className="mt-3 flex min-h-11 w-fit items-center rounded-xl border border-[var(--lit-line)] px-4 text-[14px] font-semibold text-accent"
                  >
                    Log in and keep going
                  </Link>
                )}
              </p>
            )}
          </form>
          <form action={googleAction}>
            <input type="hidden" name="next" value={next} />
            <Button
              type="submit"
              className="w-auto"
              still="under"
              disabled={googlePending}
            >
              {googlePending ? "Opening Google…" : "Or continue with Google"}
            </Button>
          </form>
          <p className="text-sm text-muted">
            Have an account?{" "}
            <Link href={login} className="text-accent underline">
              Log in
            </Link>
            . By continuing you agree to our{" "}
            <Link href="/privacy" className="text-accent underline">
              Privacy Policy
            </Link>
            .
          </p>
        </section>
      </div>
      <div className={s.foot}>
        <span />
        <div className="flex items-center gap-3">
          <span className={s.enter}>
            or press Enter{" "}
            <CornerDownLeft className="inline size-3" aria-hidden />
          </span>
          <Button
            type="submit"
            form="signup-email"
            variant="primary"
            className="w-auto px-6"
            disabled={startPending || queued}
          >
            {startPending || queued ? "Setting up…" : "Continue"}
          </Button>
        </div>
      </div>
    </main>
  );
}
