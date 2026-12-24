#!/usr/bin/env node
/**
 * WordForge Monster Asset Generator (ToAPIs Muse Image 2 + Muse Video 2)
 *
 * Reads monster specs & prompts directly from `src/data/monsters.ts`,
 * authenticates using `env.txt` (or process.env), generates 1K 1:1 pure-black
 * base portraits via `muse-image-2`, and generates 4-state 720p 1:1 4s MP4
 * animations (`idle`, `attack`, `hit`, `death`) via `muse-video-2`.
 *
 * - `idle` sets BOTH `first_frame_image` and `last_frame_image` to the base
 *   image URL for a guaranteed seamless loop.
 * - `attack`, `hit`, `death` set `first_frame_image` to the base image URL.
 * - Resumes automatically from `src/assets/monsters/manifest.json` (even
 *   re-attaching to in-flight `taskId`s so interrupted runs never double-bill).
 *
 * Usage:
 *   node tools/monsters/generate-monsters.mjs --dry-run
 *   node tools/monsters/generate-monsters.mjs --monster=0
 *   node tools/monsters/generate-monsters.mjs --monster=inferno-drake,frostfang-wolf --state=all
 *   node tools/monsters/generate-monsters.mjs --monster=0 --state=image
 *   node tools/monsters/generate-monsters.mjs --monster=0 --state=attack,hit,death --upload-local
 *   node tools/monsters/generate-monsters.mjs --all --bake
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { MONSTERS } from "../../src/data/monsters.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const ENV_PATH = path.join(ROOT, "env.txt");
const RAW_DIR = path.join(ROOT, "assets", "monsters", "raw");
const MANIFEST_PATH = path.join(ROOT, "src", "assets", "monsters", "manifest.json");
const DEFAULT_BASE_URL = "https://api.toapis.cn";
const ALL_VIDEO_STATES = ["idle", "attack", "hit", "death"];

// ---------------------------------------------------------------------------
// 1. CLI & env.txt parsing
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    force: false,
    uploadLocal: false,
    bake: false,
    monsters: null, // null = all
    states: ["image", ...ALL_VIDEO_STATES],
    pollIntervalMs: 5000,
    timeoutMs: 15 * 60 * 1000,
    concurrency: 2,
    monsterConcurrency: 1,
    duration: 4,
    resolution: "1K",
    baseUrlOverride: null,
  };

  for (const raw of argv) {
    if (raw === "--dry-run") opts.dryRun = true;
    else if (raw === "--force") opts.force = true;
    else if (raw === "--upload-local") opts.uploadLocal = true;
    else if (raw === "--bake") opts.bake = true;
    else if (raw === "--all") opts.monsters = null;
    else if (raw === "--help" || raw === "-h") {
      printHelp();
      process.exit(0);
    } else if (raw.startsWith("--monster=") || raw.startsWith("--monsters=")) {
      const val = raw.split("=")[1] ?? "";
      opts.monsters = val
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (raw.startsWith("--state=") || raw.startsWith("--states=")) {
      const val = raw.split("=")[1] ?? "";
      if (val === "all") {
        opts.states = ["image", ...ALL_VIDEO_STATES];
      } else {
        opts.states = val
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
      }
    } else if (raw.startsWith("--poll-interval=")) {
      opts.pollIntervalMs = Math.max(1000, Number(raw.split("=")[1]) || 5000);
    } else if (raw.startsWith("--concurrency=")) {
      opts.concurrency = Math.max(1, Math.min(6, Number(raw.split("=")[1]) || 2));
    } else if (raw.startsWith("--monster-concurrency=")) {
      opts.monsterConcurrency = Math.max(1, Math.min(5, Number(raw.split("=")[1]) || 1));
    } else if (raw.startsWith("--duration=")) {
      opts.duration = Math.max(4, Math.min(30, Number(raw.split("=")[1]) || 4));
    } else if (raw.startsWith("--resolution=")) {
      opts.resolution = raw.split("=")[1] === "2K" ? "2K" : "1K";
    } else if (raw.startsWith("--base-url=")) {
      opts.baseUrlOverride = raw.split("=")[1]?.trim() || null;
    } else {
      console.warn(`[warn] Unknown flag ignored: ${raw}`);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`
WordForge ToAPIs Monster Generator (muse-image-2 + muse-video-2)

Flags:
  --dry-run                Print exact planned API payloads without calling API
  --monster=<list>         Comma-separated indices (0..9) or IDs (e.g. 0,1 or inferno-drake)
  --all                    Target all 10 monsters (default)
  --state=<list>           image,idle,attack,hit,death or all (default: all)
  --force                  Regenerate even if manifest already shows completed
  --upload-local           Upload local raw base.png via /v1/uploads/images when needed
  --duration=<4..30>       Muse Video 2 duration in seconds (default: 4)
  --resolution=<1K|2K>     Muse Image 2 resolution (default: 1K)
  --poll-interval=<ms>     Status polling interval (default: 5000)
  --concurrency=<1..6>     Parallel video state tasks per monster (default: 2)
  --base-url=<url>         Override API base URL (default: https://api.toapis.cn)
  --bake                   Run bake-sprites.py automatically after downloading
`);
}

function stripQuotesAndBearer(value) {
  let v = String(value ?? "").trim();
  if (
    (v.startsWith('"') && v.endsWith('"')) ||
    (v.startsWith("'") && v.endsWith("'"))
  ) {
    v = v.slice(1, -1).trim();
  }
  if (/^bearer\s+/i.test(v)) {
    v = v.replace(/^bearer\s+/i, "").trim();
  }
  return v;
}

export function loadEnvConfig(envFilePath = ENV_PATH, baseUrlOverride = null) {
  const parsed = {};
  let bareToken = "";
  let bareBaseUrl = "";
  let bareImageModel = "";
  let bareVideoModel = "";

  if (fs.existsSync(envFilePath)) {
    const text = fs.readFileSync(envFilePath, "utf8");
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));

    for (const line of lines) {
      const eq = line.indexOf("=");
      if (eq > 0 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(line.slice(0, eq).trim())) {
        const key = line.slice(0, eq).trim();
        const val = line.slice(eq + 1).trim();
        parsed[key] = val;
        continue;
      }
      const clean = stripQuotesAndBearer(line);
      if (/^https?:\/\//i.test(clean)) {
        if (!bareBaseUrl) bareBaseUrl = clean;
      } else if (/^muse[-_]?image/i.test(clean)) {
        if (!bareImageModel) bareImageModel = clean;
      } else if (/^muse[-_]?video/i.test(clean)) {
        if (!bareVideoModel) bareVideoModel = clean;
      } else if (/^(sk-|tk-|api_|toapis_)/i.test(clean) || /^bearer\s+/i.test(line)) {
        if (!bareToken) bareToken = clean;
      } else if (!bareToken && clean.length >= 20 && !/\s/.test(clean)) {
        bareToken = clean;
      }
    }
  }

  const rawKey =
    parsed.TOAPIS_API_KEY ||
    parsed.MUSE_API_KEY ||
    parsed.API_KEY ||
    parsed.TOKEN ||
    parsed.OPENAI_API_KEY ||
    bareToken ||
    process.env.TOAPIS_API_KEY ||
    process.env.MUSE_API_KEY ||
    process.env.API_KEY ||
    "";

  const rawBase =
    baseUrlOverride ||
    parsed.TOAPIS_BASE_URL ||
    parsed.BASE_URL ||
    parsed.API_BASE_URL ||
    bareBaseUrl ||
    process.env.TOAPIS_BASE_URL ||
    DEFAULT_BASE_URL;

  const imageModel =
    stripQuotesAndBearer(
      parsed.MUSE_IMAGE_MODEL ||
        parsed.IMAGE_MODEL ||
        bareImageModel ||
        process.env.MUSE_IMAGE_MODEL ||
        "muse-image-2"
    ) || "muse-image-2";

  const videoModel =
    stripQuotesAndBearer(
      parsed.MUSE_VIDEO_MODEL ||
        parsed.VIDEO_MODEL ||
        bareVideoModel ||
        process.env.MUSE_VIDEO_MODEL ||
        "muse-video-2"
    ) || "muse-video-2";

  const apiKey = stripQuotesAndBearer(rawKey);
  const baseUrl = stripQuotesAndBearer(rawBase)
    .replace(/\/+$/, "")
    .replace(/\/v1$/i, "");

  return { apiKey, baseUrl, imageModel, videoModel };
}

// ---------------------------------------------------------------------------
// 2. Resumable Manifest IO (matches MonsterSpriteManifest in src/types.ts)
// ---------------------------------------------------------------------------

function loadManifest() {
  if (fs.existsSync(MANIFEST_PATH)) {
    try {
      const data = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
      if (data && typeof data === "object") {
        data.version = data.version || 1;
        data.frameWidth = data.frameWidth || 320;
        data.frameHeight = data.frameHeight || 320;
        data.monsters = data.monsters || {};
        return data;
      }
    } catch (err) {
      console.warn(`[warn] Failed to parse existing manifest.json: ${err.message}`);
    }
  }
  return {
    version: 1,
    frameWidth: 320,
    frameHeight: 320,
    monsters: {},
  };
}

function saveManifest(manifest) {
  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
}

function ensureMonsterEntry(manifest, monsterId) {
  if (!manifest.monsters[monsterId]) {
    manifest.monsters[monsterId] = {
      id: monsterId,
      videoTasks: {},
      states: {},
    };
  }
  const entry = manifest.monsters[monsterId];
  if (!entry.videoTasks) entry.videoTasks = {};
  if (!entry.states) entry.states = {};
  return entry;
}

// ---------------------------------------------------------------------------
// 3. ToAPIs HTTP Client (Muse Image 2, Muse Video 2, Upload, Status Poll)
// ---------------------------------------------------------------------------

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractMediaUrl(taskJson) {
  return (
    taskJson?.result?.data?.[0]?.url ||
    taskJson?.result?.url ||
    taskJson?.data?.[0]?.url ||
    taskJson?.output?.url ||
    taskJson?.url ||
    null
  );
}

async function fetchWithRetry(url, init = {}, maxAttempts = 5) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 90_000);
      try {
        const res = await fetch(url, { ...init, signal: controller.signal });
        // Retry on transient 429 / 5xx server hiccups
        if (
          (res.status === 429 || (res.status >= 500 && res.status <= 599)) &&
          attempt < maxAttempts
        ) {
          const wait = Math.min(15_000, 1500 * attempt);
          console.warn(
            `  [retry ${attempt}/${maxAttempts}] HTTP ${res.status} from ${url}, waiting ${wait}ms...`
          );
          await sleep(wait);
          continue;
        }
        return res;
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        const wait = Math.min(15_000, 1500 * attempt);
        console.warn(
          `  [retry ${attempt}/${maxAttempts}] Network error (${err.message}), waiting ${wait}ms...`
        );
        await sleep(wait);
      }
    }
  }
  throw lastErr || new Error(`fetch failed after ${maxAttempts} attempts: ${url}`);
}

async function apiJson(url, apiKey, init = {}) {
  const res = await fetchWithRetry(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(init.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, json, text };
}

async function uploadLocalImage(filePath, { baseUrl, apiKey }) {
  const bytes = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === ".jpg" || ext === ".jpeg"
      ? "image/jpeg"
      : ext === ".webp"
        ? "image/webp"
        : "image/png";
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mime }), path.basename(filePath));

  const res = await apiJson(`${baseUrl}/v1/uploads/images`, apiKey, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    throw new Error(
      `Upload failed (${res.status}): ${res.text.slice(0, 300)}`
    );
  }
  const url = res.json?.data?.url || res.json?.url || extractMediaUrl(res.json);
  if (!url) {
    throw new Error(`Upload succeeded but no URL returned: ${res.text.slice(0, 300)}`);
  }
  return url;
}

async function pollTask({ taskId, kind, baseUrl, apiKey, pollIntervalMs, timeoutMs, label }) {
  const primaryPath =
    kind === "image"
      ? `/v1/images/generations/${encodeURIComponent(taskId)}`
      : `/v1/videos/generations/${encodeURIComponent(taskId)}`;
  const fallbackPath = `/v1/tasks/${encodeURIComponent(taskId)}`;

  let useFallback = false;
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    const endpoint = `${baseUrl}${useFallback ? fallbackPath : primaryPath}`;
    const res = await apiJson(endpoint, apiKey, { method: "GET" });

    if (!res.ok && !useFallback && (res.status === 404 || res.status === 405)) {
      useFallback = true;
      continue;
    }

    if (!res.ok) {
      throw new Error(
        `[${label}] Poll failed (${res.status}) at ${endpoint}: ${res.text.slice(0, 300)}`
      );
    }

    const data = res.json || {};
    const status = String(data.status || "").toLowerCase();
    const progress = typeof data.progress === "number" ? `${data.progress}%` : "?";
    console.log(`  [${label}] task=${taskId} status=${status} progress=${progress}`);

    if (status === "completed" || status === "succeeded" || status === "success") {
      const mediaUrl = extractMediaUrl(data);
      if (!mediaUrl) {
        throw new Error(
          `[${label}] Task completed without result URL: ${JSON.stringify(data).slice(0, 400)}`
        );
      }
      return { url: mediaUrl, raw: data };
    }

    if (status === "failed" || status === "error" || status === "canceled") {
      const msg =
        data?.error?.message || data?.message || JSON.stringify(data).slice(0, 300);
      const err = new Error(`[${label}] Task failed: ${msg}`);
      err.isApiTaskFailure = true;
      throw err;
    }

    await sleep(pollIntervalMs);
  }

  throw new Error(`[${label}] Timed out polling task ${taskId} after ${timeoutMs / 1000}s`);
}

async function downloadFile(url, destPath) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const res = await fetchWithRetry(url, {}, 5);
  if (!res.ok) {
    throw new Error(`Download failed (${res.status}) for ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  return buf.length;
}

// ---------------------------------------------------------------------------
// 4. Payload Builders (Verified against muse-image-2.md & muse-video-2.md)
// ---------------------------------------------------------------------------

function buildImagePayload(monster, opts, ctx) {
  return {
    model: ctx.imageModel || "muse-image-2",
    prompt: monster.prompts.imagePrompt,
    resolution: opts.resolution,
    size: "1:1",
    n: 1,
  };
}

function buildVideoPayload(monster, state, baseImageUrl, opts, ctx) {
  const payload = {
    model: ctx.videoModel || "muse-video-2",
    prompt: monster.prompts.videoPrompts[state],
    duration: opts.duration,
    resolution: "720p",
    aspect_ratio: "1:1",
    generate_audio: false,
    first_frame_image: baseImageUrl,
  };
  // Seamless loop for idle: lock both first and last frame to base image
  if (state === "idle") {
    payload.last_frame_image = baseImageUrl;
  }
  return payload;
}

// ---------------------------------------------------------------------------
// 5. Generation Orchestration
// ---------------------------------------------------------------------------

async function ensureBaseImage(monster, manifest, ctx, opts) {
  const entry = ensureMonsterEntry(manifest, monster.id);
  const localPath = path.join(RAW_DIR, monster.id, "base.png");
  const relLocal = path.relative(ROOT, localPath).replace(/\\/g, "/");
  const payload = buildImagePayload(monster, opts, ctx);

  if (opts.dryRun) {
    console.log(`\n[DRY-RUN] POST ${ctx.baseUrl}/v1/images/generations (${monster.id})`);
    console.log(JSON.stringify(payload, null, 2));
    return entry.baseImageUrl || `https://example.invalid/${monster.id}/base.png`;
  }

  const hasLocal = fs.existsSync(localPath);
  if (!opts.force && entry.baseImageUrl && hasLocal) {
    console.log(`[skip] ${monster.id} base image already completed (${relLocal})`);
    return entry.baseImageUrl;
  }

  if (!opts.force && opts.uploadLocal && hasLocal) {
    console.log(`[upload] ${monster.id} uploading local ${relLocal}...`);
    const uploadedUrl = await uploadLocalImage(localPath, ctx);
    entry.baseImageUrl = uploadedUrl;
    entry.baseImageLocal = relLocal;
    entry.updatedAt = new Date().toISOString();
    saveManifest(manifest);
    return uploadedUrl;
  }

  let taskId = !opts.force ? entry.baseImageTaskId : null;

  if (!taskId) {
    console.log(`[image] Submitting muse-image-2 for #${monster.index} ${monster.name} (${monster.id})...`);
    const res = await apiJson(`${ctx.baseUrl}/v1/images/generations`, ctx.apiKey, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(
        `[${monster.id}:image] Submit failed (${res.status}): ${res.text.slice(0, 300)}`
      );
    }
    taskId = res.json?.id;
    if (!taskId) {
      throw new Error(`[${monster.id}:image] Missing task id: ${res.text.slice(0, 300)}`);
    }
    entry.baseImageTaskId = taskId;
    entry.updatedAt = new Date().toISOString();
    saveManifest(manifest);
  } else {
    console.log(`[resume] Resuming existing image task ${taskId} for ${monster.id}...`);
  }

  const { url } = await pollTask({
    taskId,
    kind: "image",
    baseUrl: ctx.baseUrl,
    apiKey: ctx.apiKey,
    pollIntervalMs: opts.pollIntervalMs,
    timeoutMs: opts.timeoutMs,
    label: `${monster.id}:image`,
  });

  const bytes = await downloadFile(url, localPath);
  console.log(`  [saved] ${relLocal} (${(bytes / 1024).toFixed(1)} KB)`);

  entry.baseImageUrl = url;
  entry.baseImageLocal = relLocal;
  entry.updatedAt = new Date().toISOString();
  saveManifest(manifest);
  return url;
}

async function ensureVideoState(monster, state, baseImageUrl, manifest, ctx, opts) {
  const entry = ensureMonsterEntry(manifest, monster.id);
  const localPath = path.join(RAW_DIR, monster.id, `${state}.mp4`);
  const relLocal = path.relative(ROOT, localPath).replace(/\\/g, "/");
  const payload = buildVideoPayload(monster, state, baseImageUrl, opts, ctx);

  if (opts.dryRun) {
    console.log(`\n[DRY-RUN] POST ${ctx.baseUrl}/v1/videos/generations (${monster.id}:${state})`);
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  const rec = entry.videoTasks[state] || {};
  if (!opts.force && rec.status === "completed" && fs.existsSync(localPath)) {
    console.log(`[skip] ${monster.id}:${state} already completed (${relLocal})`);
    return;
  }

  let taskId = !opts.force && rec.status !== "failed" ? rec.taskId : null;

  if (!taskId) {
    console.log(
      `[video] Submitting muse-video-2 (${state}${state === "idle" ? ", seamless first+last" : ""}) for ${monster.id}...`
    );
    const res = await apiJson(`${ctx.baseUrl}/v1/videos/generations`, ctx.apiKey, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      entry.videoTasks[state] = { ...rec, status: "failed" };
      entry.updatedAt = new Date().toISOString();
      saveManifest(manifest);
      throw new Error(
        `[${monster.id}:${state}] Submit failed (${res.status}): ${res.text.slice(0, 300)}`
      );
    }
    taskId = res.json?.id;
    if (!taskId) {
      throw new Error(`[${monster.id}:${state}] Missing task id: ${res.text.slice(0, 300)}`);
    }
    entry.videoTasks[state] = {
      taskId,
      status: "pending",
      localFile: relLocal,
    };
    entry.updatedAt = new Date().toISOString();
    saveManifest(manifest);
  } else {
    console.log(`[resume] Resuming existing video task ${taskId} for ${monster.id}:${state}...`);
  }

  try {
    const { url } = await pollTask({
      taskId,
      kind: "video",
      baseUrl: ctx.baseUrl,
      apiKey: ctx.apiKey,
      pollIntervalMs: opts.pollIntervalMs,
      timeoutMs: opts.timeoutMs,
      label: `${monster.id}:${state}`,
    });

    const bytes = await downloadFile(url, localPath);
    console.log(`  [saved] ${relLocal} (${(bytes / (1024 * 1024)).toFixed(2)} MB)`);

    entry.videoTasks[state] = {
      taskId,
      url,
      localFile: relLocal,
      status: "completed",
    };
    entry.updatedAt = new Date().toISOString();
    saveManifest(manifest);
  } catch (err) {
    // Only mark task failed when API explicitly rejected/failed the job;
    // keep status "pending" on transient network errors so resume re-attaches without double billing.
    entry.videoTasks[state] = {
      ...entry.videoTasks[state],
      taskId,
      status: err?.isApiTaskFailure ? "failed" : "pending",
    };
    entry.updatedAt = new Date().toISOString();
    saveManifest(manifest);
    throw err;
  }
}

async function runPool(items, concurrency, fn) {
  const results = [];
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current], current);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function selectMonsters(filter) {
  if (!filter || filter.length === 0) return [...MONSTERS];
  const out = [];
  for (const token of filter) {
    if (/^\d+$/.test(token)) {
      const idx = Number(token);
      const found = MONSTERS.find((m) => m.index === idx);
      if (!found) throw new Error(`Monster index out of range: ${token} (valid: 0..${MONSTERS.length - 1})`);
      if (!out.includes(found)) out.push(found);
    } else {
      const found = MONSTERS.find((m) => m.id === token);
      if (!found) throw new Error(`Unknown monster id: ${token}`);
      if (!out.includes(found)) out.push(found);
    }
  }
  return out;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const ctx = loadEnvConfig(ENV_PATH, opts.baseUrlOverride);
  const selected = selectMonsters(opts.monsters);
  const wantImage = opts.states.includes("image");
  const wantVideos = ALL_VIDEO_STATES.filter((s) => opts.states.includes(s));

  console.log("=== WordForge Monster Asset Generator ===");
  console.log(`Base URL : ${ctx.baseUrl}`);
  console.log(`Models   : image=${ctx.imageModel}, video=${ctx.videoModel}`);
  console.log(`API Key  : ${ctx.apiKey ? `${ctx.apiKey.slice(0, 6)}...(${ctx.apiKey.length} chars)` : "(MISSING — env.txt is empty)"}`);
  console.log(`Monsters : ${selected.map((m) => `${m.index}:${m.id}`).join(", ")}`);
  console.log(`States   : ${[...(wantImage ? ["image"] : []), ...wantVideos].join(", ")}`);
  console.log(`Mode     : ${opts.dryRun ? "DRY-RUN" : "LIVE API"}`);

  if (!opts.dryRun && !ctx.apiKey) {
    console.error("\n[error] No API key found in env.txt or environment variables.");
    console.error("Add `TOAPIS_API_KEY=your_key` (or paste your bare API key) into e:\\Kiro\\背单词\\env.txt and re-run.");
    console.error("Tip: run with `--dry-run` to preview all payloads without an API key.");
    process.exit(1);
  }

  const manifest = loadManifest();
  const failures = [];

  await runPool(selected, opts.dryRun ? 1 : opts.monsterConcurrency, async (monster) => {
    console.log(`\n--- [#${monster.index}] ${monster.name} (${monster.enName} · ${monster.id}) ---`);
    try {
      let baseImageUrl = manifest.monsters[monster.id]?.baseImageUrl || null;

      if (wantImage || (wantVideos.length > 0 && !baseImageUrl)) {
        baseImageUrl = await ensureBaseImage(monster, manifest, ctx, opts);
      }

      if (wantVideos.length > 0) {
        if (!baseImageUrl && !opts.dryRun) {
          throw new Error(`No baseImageUrl available for ${monster.id}; run with --state=image or --upload-local first.`);
        }
        await runPool(wantVideos, opts.dryRun ? 1 : opts.concurrency, async (state) => {
          await ensureVideoState(monster, state, baseImageUrl, manifest, ctx, opts);
        });
      }
    } catch (err) {
      console.error(`[error] ${monster.id}: ${err.message}`);
      failures.push({ id: monster.id, error: err.message });
    }
  });

  if (!opts.dryRun && opts.bake) {
    console.log("\n=== Running sprite-sheet baker ===");
    const bakeArgs = [
      path.join(__dirname, "bake-sprites.py"),
      `--monster=${selected.map((m) => m.id).join(",")}`,
    ];
    const r = spawnSync("python", bakeArgs, { stdio: "inherit", cwd: ROOT });
    if (r.status !== 0) {
      failures.push({ id: "bake-sprites", error: `bake-sprites.py exited with ${r.status}` });
    }
  }

  console.log("\n=== Summary ===");
  if (failures.length > 0) {
    console.error(`Completed with ${failures.length} error(s):`);
    for (const f of failures) console.error(`  - ${f.id}: ${f.error}`);
    process.exit(1);
  }
  console.log(opts.dryRun ? "Dry-run validated cleanly (0 errors)." : "All requested tasks completed cleanly.");
}

main().catch((err) => {
  console.error("[fatal]", err);
  process.exit(1);
});
