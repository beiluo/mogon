#!/usr/bin/env node
/**
 * Thin Node CLI wrapper for `tools/monsters/bake-sprites.py`
 * so users can run either `node tools/monsters/bake-sprites.mjs ...`
 * or `python tools/monsters/bake-sprites.py ...`.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pyScript = path.join(__dirname, "bake-sprites.py");
const args = process.argv.slice(2);

const res = spawnSync("python", [pyScript, ...args], {
  stdio: "inherit",
});

if (res.error) {
  console.error("[error] Failed to launch python:", res.error.message);
  process.exit(1);
}
process.exit(res.status ?? 0);
