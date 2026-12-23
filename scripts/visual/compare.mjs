// Compare ref/<planche>.png et live/<scénario>_<LxH>.png : côte à côte (sbs/) et différence (diff/).
import { readFileSync, existsSync } from "node:fs";
import { dir } from "./common.mjs";

export async function compare(browser, key, refName) {
  const refF = `${dir("ref")}/${refName}.png`, liveF = `${dir("live")}/${key}.png`;
  if (!existsSync(refF) || !existsSync(liveF)) return null;
  const a = readFileSync(refF).toString("base64"), b = readFileSync(liveF).toString("base64");
  const page = await browser.newPage();
  await page.setContent("<body style='margin:0'></body>");
  const r = await page.evaluate(async ([a, b]) => {
    const load = (d) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = "data:image/png;base64," + d; });
    const [ia, ib] = [await load(a), await load(b)];
    const W = Math.max(ia.width, ib.width), H = Math.max(ia.height, ib.height);
    // côte à côte
    const s = document.createElement("canvas"); s.width = W * 2 + 24; s.height = H + 28; const sx = s.getContext("2d");
    sx.fillStyle = "#777"; sx.fillRect(0, 0, s.width, s.height); sx.fillStyle = "#fff"; sx.font = "bold 18px sans-serif";
    sx.fillText(`MAQUETTE ${ia.width}x${ia.height}`, 8, 20); sx.fillText(`RENDU RÉEL ${ib.width}x${ib.height}`, W + 32, 20);
    sx.drawImage(ia, 0, 28); sx.drawImage(ib, W + 24, 28);
    // différence
    const cv = (img) => { const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, W, H); x.drawImage(img, 0, 0); return x.getImageData(0, 0, W, H); };
    const da = cv(ia), db = cv(ib), out = new ImageData(W, H); let bad = 0;
    for (let i = 0; i < da.data.length; i += 4) {
      const d = Math.abs(da.data[i] - db.data[i]) + Math.abs(da.data[i + 1] - db.data[i + 1]) + Math.abs(da.data[i + 2] - db.data[i + 2]);
      const g = (da.data[i] + da.data[i + 1] + da.data[i + 2]) / 3 * 0.35;
      if (d > 90) { bad++; out.data[i] = 255; out.data[i + 1] = 40; out.data[i + 2] = 90; } else { out.data[i] = out.data[i + 1] = out.data[i + 2] = g; }
      out.data[i + 3] = 255;
    }
    const dc = document.createElement("canvas"); dc.width = W; dc.height = H; dc.getContext("2d").putImageData(out, 0, 0);
    return { sbs: s.toDataURL("image/png").split(",")[1], diff: dc.toDataURL("image/png").split(",")[1], pct: +(bad / (W * H) * 100).toFixed(1), sizeOk: ia.width === ib.width && ia.height === ib.height };
  }, [a, b]);
  await page.close();
  const { writeFileSync } = await import("node:fs");
  writeFileSync(`${dir("sbs")}/${key}.png`, Buffer.from(r.sbs, "base64"));
  writeFileSync(`${dir("diff")}/${key}.png`, Buffer.from(r.diff, "base64"));
  return { pct: r.pct, sizeOk: r.sizeOk };
}
