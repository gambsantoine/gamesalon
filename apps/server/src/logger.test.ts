import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { initLog, log } from "./logger.js";

describe("journal du serveur", () => {
  it("écrit dans server.log et fait tourner les fichiers (5 au plus)", () => {
    const dir = mkdtempSync(join(tmpdir(), "log-"));
    initLog({ dir, maxBytes: 200, keep: 3, console: false });
    for (let i = 0; i < 40; i++) log("info", `ligne ${i} ${"x".repeat(30)}`);
    const files = readdirSync(dir).sort();
    expect(files).toEqual(["server.log", "server.log.1", "server.log.2", "server.log.3"]);
    expect(readFileSync(join(dir, "server.log"), "utf8")).toContain("ligne 39");
    expect(readFileSync(join(dir, "server.log"), "utf8").length).toBeLessThanOrEqual(200);
  });
});
