import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/** Mise à jour automatique au démarrage (hébergement Pterodactyl) : `git pull`, puis réinstallation + recompilation seulement s'il y a du nouveau.
 *  Active si AUTO_UPDATE=1, ou si la variable est absente et que l'on tourne sous Pterodactyl (P_SERVER_UUID). Jamais sur un poste de dev ni dans Docker. */
export function shouldSelfUpdate(env: Record<string, string | undefined>, hasGit: boolean): boolean {
  if (!hasGit || env.SALON_UPDATED === "1") return false;
  if (env.AUTO_UPDATE === "1") return true;
  if (env.AUTO_UPDATE === undefined) return !!env.P_SERVER_UUID;
  return false;
}

type Run = (cmd: string, args: string[], opts: { cwd: string; timeout: number; inherit?: boolean }) => string;
const run: Run = (cmd, args, { cwd, timeout, inherit }) =>
  execFileSync(cmd, args, { cwd, timeout, encoding: "utf8", stdio: inherit ? "inherit" : ["ignore", "pipe", "inherit"], env: { ...process.env, GIT_TERMINAL_PROMPT: "0", CI: "true" } }).toString();

/** Ne lève jamais d'exception : un échec de mise à jour n'empêche pas de démarrer la version actuelle. */
export function selfUpdate(root = resolve(import.meta.dirname, "../../.."), exec: Run = run, env = process.env): void {
  if (!shouldSelfUpdate(env, existsSync(resolve(root, ".git")))) return;
  const log = (m: string) => console.log(`[update] ${m}`);
  try {
    log("recherche d'une nouvelle version…");
    const before = exec("git", ["rev-parse", "HEAD"], { cwd: root, timeout: 15_000 }).trim();
    exec("git", ["pull", "--ff-only"], { cwd: root, timeout: 90_000, inherit: true });
    const after = exec("git", ["rev-parse", "HEAD"], { cwd: root, timeout: 15_000 }).trim();
    if (before === after && existsSync(resolve(root, "apps/web/dist/index.html"))) { log("déjà à jour."); return; }
    log("nouvelle version : installation des dépendances et compilation du site (1 à 2 min)…");
    exec("corepack", ["pnpm", "install", "--frozen-lockfile"], { cwd: root, timeout: 600_000, inherit: true });
    exec("corepack", ["pnpm", "--filter", "@canape/web", "build"], { cwd: root, timeout: 600_000, inherit: true });
    log("terminé.");
  } catch (e) {
    log(`échec (${e instanceof Error ? e.message.split("\n")[0] : String(e)}) : démarrage de la version actuelle.`);
  }
}
