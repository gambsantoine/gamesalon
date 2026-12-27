import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { conn, device, useNet } from "../net";
import { DisplayRoom } from "../room-ui";
import { t } from "../i18n";
import { useWakeLock } from "../wakelock";
import "../ds/entry.css";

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

  if (!view && !pairing) return <main className="en-tv"><div className="en-wait"><p role="status" className="ds-t-title ds-display">{t.tvConnecting}</p>{error && <p role="alert" className="ds-t-body" style={{ color: "var(--ds-pink)" }}>{error.message}</p>}</div></main>;

  if (!view && pairing) {
    const digits = (c: string) => c.split("").map((d, k) => <span key={k} aria-hidden className="en-digit">{d}</span>);
    return (
      <main className="en-tv">
        <div className="en-tv-in">
          <div className="en-tv-text">
            {error && <p role="alert" className="en-note ds-t-body" data-kind="error">{error.message}</p>}
            <h1 className="en-tv-title">{t.tvPairTitle}</h1>
            <p className="en-tv-help">Sur ton téléphone, ouvre <b>{location.host}/link</b> et saisis ce code.</p>
            <p className="en-digits">
              <span className="sr-only">{`Code d'association ${pairing.code.split("").join(" ")}`}</span>
              {digits(pairing.code.slice(0, 3))}<i aria-hidden />{digits(pairing.code.slice(3))}
            </p>
          </div>
          {qr && <img src={qr} alt="QR code d'association" className="en-qr" />}
        </div>
      </main>
    );
  }

  if (!view) return null;
  return (
    <DisplayRoom view={view} status={status} />
  );
}
