// Jay's Social Corner, server side (A5): GIFs and videos queued from Admin -> Social Corner are
// drawn here on GitHub Actions (.github/workflows/social-render.yml), so they finish even when
// the app is closed. `check` takes the oldest waiting job at once, before any tool is installed, so
// the Social Corner shows it moving within seconds; `run` makes it, then anything else waiting;
// `release` hands a taken job back when the runner couldn't be set up.
//   queue row (social_jobs) -> headless Chrome draws the page (capture.mjs) -> ffmpeg -> private
//   bucket social-renders for two hours -> row marked done.
// Every database and storage call goes through the OIDC relay (/api/jobs/sb), as hq.py does.
import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  barOf,
  CRF,
  ffmpegArgs,
  fileOf,
  KEEP_MS,
  limitOf,
  MAX_BYTES,
  shardsOf,
  stallOf,
  tighter,
} from "./lib.mjs";

const SITE = process.env.SITE ?? "https://weather.sswx.space";
const SB =
  process.env.SUPABASE_URL ?? "https://katgjzkvscexswsqqooi.supabase.co";
const BUCKET = "social-renders";
const RUN_MS = 100 * 60_000; // stop starting new clips after this (the job's cap is 340 minutes)

let token = { v: "", at: 0 };
async function oidc() {
  if (token.v && Date.now() - token.at < 240_000) return token.v;
  const r = await fetch(
    `${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=weather.sswx.space`,
    {
      headers: {
        authorization: `bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}`,
      },
    },
  );
  if (!r.ok) throw new Error(`oidc ${r.status}`);
  token = { v: (await r.json()).value, at: Date.now() };
  return token.v;
}

async function relay(path, { method = "GET", body, headers } = {}) {
  const r = await fetch(`${SITE}/api/jobs/sb/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${await oidc()}`,
      "content-type": "application/json",
      ...headers,
    },
    body:
      body === undefined
        ? undefined
        : typeof body === "string" || body instanceof Uint8Array
          ? body
          : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok)
    throw new Error(
      `${method} ${path.split("?")[0]} ${r.status} ${(await r.text()).slice(0, 160)}`,
    );
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const patch = (id, body, where = "") =>
  relay(`rest/v1/social_jobs?id=eq.${id}${where}`, {
    method: "PATCH",
    body,
    headers: { prefer: "return=representation" },
  });
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

/**
 * Files past their two hours go from the bucket; rows left "working" by a dead run go back in line
 * once and fail the second time; old rows drop. True when something went back in line.
 */
async function tidy() {
  const now = Date.now();
  const old =
    (await relay(
      `rest/v1/social_jobs?select=id,path&status=eq.done&expires_at=lt.${iso(now)}&limit=100`,
    )) ?? [];
  if (old.length) {
    const paths = old.map((r) => r.path).filter(Boolean);
    if (paths.length)
      await relay(`storage/v1/object/${BUCKET}`, {
        method: "DELETE",
        body: { prefixes: paths },
      });
    await relay(
      `rest/v1/social_jobs?id=in.(${old.map((r) => r.id).join(",")})`,
      {
        method: "PATCH",
        body: { status: "expired", path: null, note: "" },
        headers: { prefer: "return=minimal" },
      },
    );
    console.log(`expired ${old.length} file(s)`);
  }
  const gone = (
    (await relay(
      "rest/v1/social_jobs?select=id,kind,max_quality,secs,started_at,tries&status=eq.working&limit=100",
    )) ?? []
  ).filter((r) => Date.parse(r.started_at) < now - stallOf(r));
  const once = gone.filter((r) => !r.tries);
  if (once.length)
    await relay(
      `rest/v1/social_jobs?status=eq.working&id=in.(${once.map((r) => r.id).join(",")})`,
      {
        method: "PATCH",
        body: {
          status: "queued",
          progress: 0,
          note: "",
          started_at: null,
          tries: 1,
        },
        headers: { prefer: "return=minimal" },
      },
    );
  const dead = gone.filter((r) => r.tries);
  if (dead.length)
    await relay(
      `rest/v1/social_jobs?status=eq.working&id=in.(${dead.map((r) => r.id).join(",")})`,
      {
        method: "PATCH",
        body: {
          status: "failed",
          error: "The server stopped before this one finished. Try it again.",
          note: "",
        },
        headers: { prefer: "return=minimal" },
      },
    );
  await relay(
    `rest/v1/social_jobs?status=in.(failed,expired)&created_at=lt.${iso(now - 7 * 24 * 3600_000)}`,
    {
      method: "DELETE",
      headers: { prefer: "return=minimal" },
    },
  );
  return once.length > 0;
}

/** Takes the oldest waiting job (the PATCH matches nothing when another run already did). */
async function claim() {
  for (let i = 0; i < 6; i++) {
    const [next] =
      (await relay(
        "rest/v1/social_jobs?select=id&status=eq.queued&order=created_at.asc&limit=1",
      )) ?? [];
    if (!next) return null;
    const [job] =
      (await patch(
        next.id,
        {
          status: "working",
          started_at: iso(Date.now()),
          progress: 0.02,
          note: "The server is on it",
        },
        "&status=eq.queued",
      )) ?? [];
    if (job) return job;
  }
  return null;
}

async function check() {
  const job = await claim();
  console.log(job ? `took ${job.scene} ${job.kind}` : "nothing queued");
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `n=${job ? 1 : 0}\njob=${job?.id ?? ""}\n`,
    );
  if (!job)
    await tidy().catch((e) => console.log("tidy", String(e).slice(0, 200)));
}

/** A runner that couldn't be set up: its job says so instead of sitting at two percent. */
async function release(id) {
  if (!/^[\w-]{8,64}$/.test(id ?? "")) return;
  await patch(
    id,
    {
      status: "failed",
      note: "",
      error: "The server couldn't get its tools ready. Tap Make it again.",
    },
    "&status=eq.working&progress=lte.0.02",
  );
}

const has = (cmd) =>
  new Promise((ok) => {
    const p = spawn(cmd, ["-version"], { stdio: "ignore" });
    p.on("error", () => ok(false));
    p.on("close", (c) => ok(c === 0));
  });

/** ffmpeg installs while the page is being drawn (the workflow starts it), so wait for it here. */
async function ffmpegReady() {
  for (let i = 0; i < 180; i++) {
    if (await has("ffmpeg")) return;
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  throw new Error("ffmpeg never installed");
}

function encode(args) {
  return new Promise((ok, no) => {
    const p = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err = (err + d).slice(-600)));
    p.on("error", no);
    p.on("close", (c) =>
      c === 0 ? ok() : no(new Error(`ffmpeg ${c}: ${err}`)),
    );
  });
}

async function upload(name, type, path) {
  const signed = await relay(
    `storage/v1/object/upload/sign/${BUCKET}/${name}`,
    { method: "POST", body: {}, headers: { "x-upsert": "true" } },
  );
  const r = await fetch(`${SB}/storage/v1${signed.url}`, {
    method: "PUT",
    headers: { "content-type": type, "x-upsert": "true" },
    body: await readFile(path),
    signal: AbortSignal.timeout(300_000),
  });
  if (!r.ok)
    throw new Error(`upload ${r.status} ${(await r.text()).slice(0, 120)}`);
}

async function make(job) {
  const dir = await mkdtemp(join(tmpdir(), "social-"));
  let sent = 0;
  const report = (p, note) => {
    // The bar moves every eight seconds at most: each write passes through the server.
    if (Date.now() - sent < 8000) return;
    sent = Date.now();
    patch(job.id, { progress: barOf(p), note: note.slice(0, 200) }).catch(
      () => {},
    );
  };
  try {
    // Loaded here so `check` runs with no packages installed.
    const { capture } = await import("./capture.mjs");
    const t0 = Date.now();
    const got = await capture({
      site: SITE,
      job,
      dir: `${dir}/frames`,
      onProgress: report,
      limitMs: limitOf(job),
    });
    if (!got.frames) throw new Error("The page made no frames.");
    const t1 = Date.now();
    await patch(job.id, { progress: 0.9, note: "Making the file" });
    const f = fileOf(job.id, job.kind);
    const out = `${dir}/out.${f.ext}`;
    let crf = CRF;
    let bytes = 0;
    await ffmpegReady();
    for (;;) {
      await encode(
        ffmpegArgs({
          kind: job.kind,
          fps: got.fps,
          dir: `${dir}/frames`,
          ext: got.ext,
          out,
          crf,
        }),
      );
      bytes = (await stat(out)).size;
      if (bytes <= MAX_BYTES) break;
      const next = job.kind === "video" ? tighter(crf, bytes) : null;
      if (next == null)
        throw new Error(
          "The file came out larger than the 50 MB limit. Make it shorter or at Standard quality.",
        );
      crf = next;
    }
    const t2 = Date.now();
    await patch(job.id, { progress: 0.96, note: "Saving the file" });
    await upload(f.name, f.type, out);
    const finished = await patch(job.id, {
      status: "done",
      progress: 1,
      note: "",
      path: f.name,
      ext: f.ext,
      bytes,
      w: got.w - (got.w % 2 && job.kind === "video" ? 1 : 0),
      h: got.h - (got.h % 2 && job.kind === "video" ? 1 : 0),
      done_at: iso(Date.now()),
      expires_at: iso(Date.now() + KEEP_MS),
    });
    if (!finished?.length) {
      // The row was removed while it was being made: the file has no owner, so it goes too.
      await relay(`storage/v1/object/${BUCKET}`, {
        method: "DELETE",
        body: { prefixes: [f.name] },
      }).catch(() => {});
      console.log("removed while making", job.id);
      return;
    }
    console.log(
      "done",
      job.scene,
      job.kind,
      bytes,
      `frames ${got.frames} in ${Math.round((t1 - t0) / 1000)}s,`,
      `browsers ${shardsOf(job)},`,
      `encode ${Math.round((t2 - t1) / 1000)}s at ${crf},`,
      `save ${Math.round((Date.now() - t2) / 1000)}s`,
    );
    await fetch(`${SITE}/api/social/render/done`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${await oidc()}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ id: job.id }),
      signal: AbortSignal.timeout(30_000),
    }).catch((e) => console.log("push", String(e).slice(0, 120)));
  } catch (e) {
    console.log("failed", job.scene, job.kind, String(e).slice(0, 400));
    const msg = e instanceof Error ? e.message : "The render failed.";
    // What a person can act on is kept; machine detail stays in the log above.
    const shown = /^ffmpeg|^upload|^(GET|POST|PATCH|DELETE) /.test(msg)
      ? "The server could not finish the file. Try it again."
      : msg;
    await patch(job.id, {
      status: "failed",
      error: shown.slice(0, 380),
      note: "",
    }).catch(() => {});
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function run() {
  const t0 = Date.now();
  const mine = process.env.SOCIAL_JOB;
  let [job] = mine
    ? ((await relay(
        `rest/v1/social_jobs?select=*&id=eq.${mine}&status=eq.working`,
      )) ?? [])
    : [];
  for (;;) {
    job ??= await claim();
    if (!job) {
      const more = await tidy().catch((e) =>
        console.log("tidy", String(e).slice(0, 200)),
      );
      if (more) continue;
      break;
    }
    await make(job);
    job = null;
    if (Date.now() - t0 > RUN_MS) break;
  }
}

const cmd = process.argv[2];
if (cmd === "check") await check();
else if (cmd === "run") await run();
else if (cmd === "release") await release(process.argv[3]);
else console.log("usage: render.mjs check|run|release <job>");
