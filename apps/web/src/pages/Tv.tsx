import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { conn, device, useNet } from "../net";
import { DisplayRoom } from "../room-ui";
import { t } from "../i18n";
import { u } from "../display";

/** Écran principal (/tv) : sans room, il affiche le code d'association ; une fois lié, le code de la room. */
export function Tv() {
  const { view, pairing, status, error } = useNet();
  const [qr, setQr] = useState("");
  useEffect(() => {
    // ROOM-18 : l'écran retrouve sa room via l'identifiant de l'appareil.
    conn.start({ t: "display", ...device() });
    return () => conn.stop();
  }, []);
  const target = view ? `${location.origin}/play/${view.code}` : pairing ? `${location.origin}/pair/${pairing.code}` : "";
  useEffect(() => {
    if (target) QRCode.toDataURL(target, { margin: 1, width: 320 }).then(setQr);
  }, [target]);

  if (!view && !pairing) return <main className="grid h-dvh place-items-center bg-ink p-10"><p role="status" className="text-center text-soft" style={{ fontSize: `max(20px, ${u(32)})` }}>{t.reconnecting}</p></main>;

  if (!view && pairing) {
    const tile: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", width: u(84), height: u(116), borderRadius: u(22), background: "#C6FF3D", color: "#0F0B24", fontFamily: "'Bricolage Grotesque', system-ui, sans-serif", fontSize: u(84), fontWeight: 800 };
    const digits = (c: string) => c.split("").map((d, k) => <span key={k} aria-hidden style={tile}>{d}</span>);
    return (
      <main style={{ position: "relative", height: "100dvh", width: "100%", boxSizing: "border-box", padding: `0 ${u(80)}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: u(48), overflow: "hidden", background: "#0F0B24" }}>
        <div aria-hidden style={{ position: "absolute", right: u(-160), top: u(-160), width: u(560), height: u(560), borderRadius: "50%", background: "#5B3FD6" }} />
        <div aria-hidden style={{ position: "absolute", left: u(60), bottom: u(60), width: u(60), height: u(60), borderRadius: "50%", background: "#FF5C9D" }} />
        <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: u(28), maxWidth: u(720), minWidth: 0 }}>
          {error?.code === "room_closed" && <p role="alert" style={{ margin: 0, borderRadius: u(24), background: "rgba(255,92,157,.2)", color: "#FF5C9D", padding: `${u(12)} ${u(24)}`, fontSize: `max(14px, ${u(20)})` }}>{error.message}</p>}
          <h1 style={{ margin: 0, fontFamily: "'Bricolage Grotesque', system-ui, sans-serif", fontSize: `max(28px, ${u(76)})`, lineHeight: 1, fontWeight: 800, letterSpacing: "-.02em" }}>{t.tvPairTitle}</h1>
          <p style={{ margin: 0, fontSize: `max(15px, ${u(26)})`, lineHeight: 1.4, color: "#C4BCEE" }}>Sur ton téléphone, ouvre <b style={{ color: "#F6F3FF" }}>{location.host}/link</b> et saisis ce code.</p>
          <p aria-label={`Code d'association ${pairing.code.split("").join(" ")}`} style={{ margin: 0, display: "flex", alignItems: "center", gap: u(12), flexWrap: "wrap" }}>
            {digits(pairing.code.slice(0, 3))}<span aria-hidden style={{ width: u(20) }} />{digits(pairing.code.slice(3))}
          </p>
        </div>
        {qr && <img src={qr} alt="QR code d'association" style={{ position: "relative", width: u(300), height: u(300), flex: "none", transform: "rotate(3deg)", background: "#fff", borderRadius: u(36), padding: u(20), boxSizing: "border-box", boxShadow: `0 0 0 ${u(10)} #0F0B24` }} />}
      </main>
    );
  }

  if (!view) return null;
  return (
    <DisplayRoom view={view} status={status}>
      <button type="button" onClick={() => conn.start({ t: "display", ...device(), forceNew: true })} className="btn-soft px-4" style={{ fontSize: `max(14px, ${u(16)})` }}>{t.newRoom}</button>
    </DisplayRoom>
  );
}
