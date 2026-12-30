import { describe, expect, it } from "vitest";
import { AudioRelay } from "./audio.js";

const png = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/jpeg", "content-length": "3" } });
const relay = (f: typeof fetch) => new AudioRelay({ fetch: f, lookup: async () => ["93.184.216.34"] });

describe("pochette par lien https (relais)", () => {
  it("renvoie l'image d'un hôte public", async () => {
    const r = await relay(async () => png()).coverUrl("https://is1-ssl.mzstatic.com/a/600x600bb.jpg");
    expect(r?.headers.get("content-type")).toBe("image/jpeg");
  });
  it("refuse ce qui n'est pas une image", async () => {
    const r = await relay(async () => new Response("<html>", { headers: { "content-type": "text/html" } })).coverUrl("https://exemple.fr/a.jpg");
    expect(r).toBeNull();
  });
  it("refuse une adresse privée (SSRF)", async () => {
    const rel = new AudioRelay({ fetch: async () => png(), lookup: async () => ["10.0.0.5"] });
    await expect(rel.coverUrl("https://exemple.fr/a.jpg")).rejects.toMatchObject({ code: "private_address" });
  });
});
