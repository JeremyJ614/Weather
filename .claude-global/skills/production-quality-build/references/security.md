# Security checklist
- Secrets only in server env vars (Vercel/Supabase). Nothing secret in `NEXT_PUBLIC_*`, client bundles, logs or git.
- Every Supabase table has RLS; policies scoped to `auth.uid()` / role; service-role key used server-side only.
- AuthZ on every server route and action: check the caller may touch *this* record (no IDOR).
- Validate all input (Zod) on the server; reject unknown fields; cap sizes; sanitize HTML (no raw
  `dangerouslySetInnerHTML` of user content).
- Uploads: type/size limits, private buckets unless public by design, signed URLs.
- Payments/webhooks: verify signatures, idempotency keys, never trust client prices.
- Errors: generic messages to users, details to server logs only.
- Rate-limit public write endpoints and AI calls; keep third-party keys behind a server proxy.
- Admin areas behind auth with an allow-list of owner accounts.
