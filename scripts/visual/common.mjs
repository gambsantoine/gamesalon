// Constantes et utilitaires partagés du banc de captures.
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { existsSync, mkdirSync } from "node:fs";
export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, "../..");
export const SCRATCH = process.env.VISUAL_SCRATCH ?? "/tmp/claude-1000/s/447540243147/scratchpad";
export const OUT = process.env.VISUAL_OUT ?? SCRATCH;   // ref/ live/ diff/ côte-à-côte
export const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS ?? "/home/gambs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs";
export const LIBS = process.env.LD_LIBRARY_PATH ?? `${SCRATCH}/root/usr/lib/x86_64-linux-gnu`;
export const dir = (...p) => { const d = resolve(OUT, ...p); if (!existsSync(d)) mkdirSync(d, { recursive: true }); return d; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function launch() {
  const { chromium } = await import(PLAYWRIGHT);
  return chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
}
