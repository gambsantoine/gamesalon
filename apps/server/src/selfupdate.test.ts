import { describe, expect, it, vi } from "vitest";
import { selfUpdate, shouldSelfUpdate } from "./selfupdate.js";

describe("mise à jour automatique au démarrage", () => {
  it("active sous Pterodactyl par défaut, jamais en dev/Docker, désactivable", () => {
    expect(shouldSelfUpdate({ P_SERVER_UUID: "x" }, true)).toBe(true);
    expect(shouldSelfUpdate({ AUTO_UPDATE: "1" }, true)).toBe(true);
    expect(shouldSelfUpdate({ P_SERVER_UUID: "x", AUTO_UPDATE: "0" }, true)).toBe(false);
    expect(shouldSelfUpdate({}, true)).toBe(false); // poste de dev
    expect(shouldSelfUpdate({ AUTO_UPDATE: "1" }, false)).toBe(false); // pas de dépôt git (Docker)
    expect(shouldSelfUpdate({ AUTO_UPDATE: "1", SALON_UPDATED: "1" }, true)).toBe(false); // déjà fait par start.sh
  });
  it("ne plante jamais et ne recompile que s'il y a du nouveau", () => {
    const calls: string[] = [];
    const heads = ["aaa", "bbb"];
    const exec = vi.fn((cmd: string, args: string[]) => { calls.push(`${cmd} ${args.join(" ")}`); return cmd === "git" && args[0] === "rev-parse" ? heads.shift()! : ""; });
    selfUpdate(process.cwd(), exec as never, { AUTO_UPDATE: "1" }); // la racine du dépôt de test contient .git
    expect(calls.some((c) => c.startsWith("corepack pnpm install"))).toBe(true);
    const fail = vi.fn(() => { throw new Error("réseau coupé"); });
    expect(() => selfUpdate(process.cwd(), fail as never, { AUTO_UPDATE: "1" })).not.toThrow();
  });
});
