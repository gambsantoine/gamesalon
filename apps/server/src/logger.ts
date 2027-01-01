import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

type Level = "info" | "warn" | "error";
interface Config { dir?: string; maxBytes: number; keep: number; console: boolean }
/** Journal du serveur : console + fichier `server.log` avec rotation par taille (server.log.1 … .N). Sans `initLog`, rien n'est écrit (tests). */
let cfg: Config | null = null;

export function initLog(c: Partial<Config> = {}) {
  cfg = { maxBytes: 2_000_000, keep: 5, console: true, ...c };
  if (cfg.dir) mkdirSync(cfg.dir, { recursive: true });
}

/** server.log → .1 → .2 … ; le plus ancien (.keep) est supprimé. */
export function rotate(dir: string, keep: number) {
  const f = (n: number) => join(dir, n === 0 ? "server.log" : `server.log.${n}`);
  if (existsSync(f(keep))) rmSync(f(keep));
  for (let n = keep - 1; n >= 0; n--) if (existsSync(f(n))) renameSync(f(n), f(n + 1));
}

export function log(level: Level, msg: string) {
  if (!cfg) return;
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${msg}`;
  if (cfg.console) (level === "info" ? console.log : level === "warn" ? console.warn : console.error)(line);
  if (!cfg.dir) return;
  try {
    const file = join(cfg.dir, "server.log");
    if (existsSync(file) && statSync(file).size + line.length + 1 > cfg.maxBytes) rotate(cfg.dir, cfg.keep);
    appendFileSync(file, line + "\n");
  } catch { /* disque plein ou dossier illisible : le journal ne doit jamais faire tomber le serveur */ }
}
