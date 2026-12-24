import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { conn, device, useNet } from "../net";
import { DisplayRoom } from "../room-ui";
import { t } from "../i18n";
import { useWakeLock } from "../wakelock";
import { u } from "../display";

/** Écran principal (/tv) : sans room, il affiche le code d'association ; une fois lié, le code de la room. */
export function Tv() {
  const { view, pairing, status, error } = useNet();
  useWakeLock(true, status); // la TV ne doit jamais se mettre en veille
  const [qr, setQr] = useState("");
  useEffect(() => {
    // ROOM-18 : l'écran retrouve sa room via l'identifiant de l'appareil.
    conn.start({ t: "display", ...device() });
    return () => conn.stop();
  }, []);
  const target = view ? `${location.origin}/play/${view.code}` : pairing ? `${location.origin}/pair/${pairing.code}` : "";
  useEffect(() => {
    if (!target) { setQr(""); return; }
    let alive = true;
    QRCode.toDataURL(target, { margin: 1, width: 640 }).then((d) => { if (alive) setQr(d); }).catch(() => { if (alive) setQr(""); });
    return () => { alive = false; };
  }, [target]);

  if (!view && !pairing) return <main className="grid h-dvh place-items-center bg-ink p-10"><div className="grid gap-4 text-center"><p role="status" className="text-soft" style={{ fontSize: `max(20px, ${u(32)})`, margin: 0 }}>{t.tvConnecting}</p>{error && <p role="alert" className="text-pink" style={{ fontSize: `max(16px, ${u(22)})`, margin: 0 }}>{error.message}</p>}</div></main>;

  if (!view && pairing) {
    const tile: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", width: `max(44px, ${u(84)})`, height: `max(60px, ${u(116)})`, borderRadius: u(22), background: "#C6FF3D", color: "#0F0B24", fontFamily: "'Bricolage Grotesque', system-ui, sans-serif", fontSize: `max(36px, ${u(84)})`, fontWeight: 800 };
    const digits = (c: string) => c.split("").map((d, k) => <span key={k} aria-hidden style={tile}>{d}</span>);
    return (
      <main style={{ position: "relative", height: "100dvh", width: "100%", boxSizing: "border-box", padding: `max(16px, ${u(24)}) max(16px, ${u(80)})`, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: `max(16px, ${u(48)})`, overflowX: "hidden", overflowY: "auto", background: "#0F0B24" }}>
        <div aria-hidden style={{ position: "absolute", right: u(-160), top: u(-160), width: u(560), height: u(560), borderRadius: "50%", background: "#5B3FD6" }} />
        <div aria-hidden style={{ position: "absolute", left: u(60), bottom: u(60), width: u(60), height: u(60), borderRadius: "50%", background: "#FF5C9D" }} />
        <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: u(28), maxWidth: u(720), minWidth: 0 }}>
          {error && <p role="alert" style={{ margin: 0, borderRadius: u(24), background: "rgba(255,92,157,.2)", color: "#FF5C9D", padding: `${u(12)} ${u(24)}`, fontSize: `max(14px, ${u(20)})` }}>{error.message}</p>}
          <h1 style={{ margin: 0, fontFamily: "'Bricolage Grotesque', system-ui, sans-serif", fontSize: `max(28px, ${u(76)})`, lineHeight: 1, fontWeight: 800, letterSpacing: "-.02em" }}>{t.tvPairTitle}</h1>
          <p style={{ margin: 0, fontSize: `max(18px, ${u(28)})`, lineHeight: 1.4, color: "#C4BCEE" }}>Sur ton téléphone, ouvre <b style={{ color: "#F6F3FF" }}>{location.host}/link</b> et saisis ce code.</p>
          <p style={{ margin: 0, display: "flex", alignItems: "center", gap: u(12), flexWrap: "wrap" }}>
            <span className="sr-only">{`Code d'association ${pairing.code.split("").join(" ")}`}</span>
            {digits(pairing.code.slice(0, 3))}<span aria-hidden style={{ width: u(20) }} />{digits(pairing.code.slice(3))}
          </p>
        </div>
        {qr && <img src={qr} alt="QR code d'association" style={{ position: "relative", width: `max(180px, ${u(300)})`, height: `max(180px, ${u(300)})`, imageRendering: "pixelated", flex: "none", transform: "rotate(3deg)", background: "#fff", borderRadius: u(36), padding: u(20), boxSizing: "border-box", boxShadow: `0 0 0 ${u(10)} #0F0B24` }} />}
      </main>
    );
  }

  if (!view) return null;
  return (
    <DisplayRoom view={view} status={status} />
  );
}
