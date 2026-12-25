import { describe, expect, it } from "vitest";
import { isGoogleVideoHost, youtubeId } from "./devyt.js";

describe("outil de test yt-dlp : validation des adresses", () => {
  it("extrait l'identifiant des formes courantes de liens YouTube", () => {
    const id = "dND8ysuZqlA";
    for (const u of [id, `https://www.youtube.com/watch?v=${id}&t=5`, `https://youtu.be/${id}?si=x`, `https://m.youtube.com/watch?v=${id}`, `https://music.youtube.com/watch?v=${id}`, `https://www.youtube.com/shorts/${id}`, `https://www.youtube.com/embed/${id}`]) {
      expect(youtubeId(u)).toBe(id);
    }
  });
  it("refuse tout ce qui n'est pas YouTube", () => {
    for (const u of ["", "https://exemple.com/watch?v=dND8ysuZqlA", "http://127.0.0.1/x", "https://youtube.com.evil.com/watch?v=dND8ysuZqlA", "file:///etc/passwd", "court"]) expect(youtubeId(u)).toBeNull();
  });
  it("n'accepte de relayer que les serveurs vidéo de Google", () => {
    expect(isGoogleVideoHost("rr3---sn-abc.googlevideo.com")).toBe(true);
    expect(isGoogleVideoHost("googlevideo.com.evil.com")).toBe(false);
    expect(isGoogleVideoHost("127.0.0.1")).toBe(false);
  });
});
