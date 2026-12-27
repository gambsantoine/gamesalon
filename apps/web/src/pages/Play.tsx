import { useEffect, useState } from "react";
import { conn, device, forgetDevice, sendOnce, store, useNet } from "../net";
import { loadProfile, ProfileForm, saveProfile, type Profile } from "../avatar";
import { Card, ConnectionNote, EntryNotice, EntryPage } from "../ds/entry";
import { Button } from "../ds";
import { InstallBanner } from "../Install";
import { ChoiceModal, ConfirmModal } from "../Modal";
import { CodeBoxes } from "../CodeBoxes";
import { navigate } from "../main";
import { t } from "../i18n";
import { useWakeLock } from "../wakelock";

/** /play : entrée du joueur (profil, rejoindre, créer, associer une TV). Dès qu'une room est ouverte, on passe sur /room/ID. */
export function Play({ code }: { code?: string }) {
  const { view, error, status } = useNet();
  useWakeLock(true, status);
  const [profile, setProfile] = useState<Profile | null>(loadProfile());
  const [editing, setEditing] = useState(false);
  const [choosingMode, setChoosingMode] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  const [typed, setTyped] = useState(code ?? "");
  const ready = !!profile && !editing;
  const joining = !!code && ready && !error && typed === code; // connexion en cours

  const create = (mode: "host" | "distance") => profile && conn.start({ t: "create", mode, ...profile, ...device() });
  const join = (c: string) => profile && conn.start({ t: "join", code: c, ...profile, ...device() });
  // Saisie du code : même code resaisi après une erreur = nouvel essai (l'URL ne change pas, donc on rejoint directement).
  const submitCode = (c: string) => { if (c === code) { conn.clearError(); join(c); } else navigate(`/play/${c}`); };
  const forget = async () => {
    setForgetting(true);
    await sendOnce({ t: "forget", ...device() }); // supprime aussi côté serveur
    conn.stop(); forgetDevice(); store.remove("hasRoom");
    setProfile(null); setConfirmForget(false); setForgetting(false); navigate("/play");
  };

  // /play/CODE : rejoint dès que le profil est prêt.
  useEffect(() => { if (ready && code) join(code); }, [code, ready]);
  // Actualisation (F5) : si cet appareil a une room, on la reprend tout seul, sans bouton.
  useEffect(() => {
    if (ready && !code && store.get("hasRoom")) conn.start({ t: "resume", ...device() });
  }, [ready, code]);
  // Rien à reprendre : on oublie le drapeau, sans afficher d'erreur.
  useEffect(() => { if (!code && error?.code === "room_not_found") store.remove("hasRoom"); }, [error, code]);
  // La room est ouverte (créée, rejointe ou reprise) : on quitte /play.
  useEffect(() => { if (view) { store.set("hasRoom", "1"); navigate(`/room/${view.roomId}`); } }, [view]);

  const shell = (children: React.ReactNode) => (
    <EntryPage profile={profile} onEdit={() => setEditing(true)}>
      <h1 className="sr-only">{t.appName} : {t.playButton}</h1>
      {children}
      {editing && profile && <ProfileForm initial={profile} onCancel={() => setEditing(false)} submitLabel={t.save} onDone={(p) => { saveProfile(p); setProfile(p); setEditing(false); }} />}
    </EntryPage>
  );

  if (!profile) {
    return shell(<ProfileForm initial={profile} submitLabel={t.continue} onDone={(p) => { saveProfile(p); setProfile(p); setEditing(false); }} />);
  }

  const offline = status === "closed" && (!!code || !!store.get("hasRoom"));
  const showError = !!error && !(error.code === "room_not_found" && !code);
  return shell(
    <>
      <InstallBanner />
      {offline && <ConnectionNote />}
      {showError && error && <EntryNotice code={error.code} message={error.message} onEditProfile={() => setEditing(true)} />}
      {store.get("hasRoom") && <Button variant="ghost" wide onClick={() => navigate("/room")}>{t.resume}</Button>}
      <div className="en-cards">
        <Card title={<>{t.joinTitle[0]} <em>{t.joinTitle[1]}</em></>}>
          <CodeBoxes label={t.joinTitle.join(" ")} describedBy="join-help" invalid={!!error && !!code} initial={code}
            onChange={(c) => { setTyped(c); if (error) conn.clearError(); }} onComplete={submitCode} />
          <p id="join-help" className="sr-only">{t.joinHelp}</p>
          <Button wide disabled={typed.length < 5 || joining} aria-busy={joining} onClick={() => submitCode(typed)}>{joining ? t.joining : t.join}</Button>
          <p role="status" className="sr-only">{joining ? t.joining : ""}</p>
        </Card>
        <Card tone="lime" title={<>{t.createTitle[0]} <em>{t.createTitle[1]}</em></>}>
          <p className="ds-t-body">{t.createText}</p>
          <Button wide className="en-ink" aria-haspopup="dialog" onClick={() => setChoosingMode(true)}>+ {t.createButton} ›</Button>
        </Card>
      </div>
      <div className="en-actions">
        <Button variant="ghost" onClick={() => navigate("/link")}>{t.linkRoom}</Button>
        <Button variant="danger" onClick={() => setConfirmForget(true)}>{t.forget}</Button>
      </div>

      {choosingMode && (
        <ChoiceModal title={t.chooseModeTitle} cancelLabel={t.cancel} onCancel={() => setChoosingMode(false)}
          options={[
            { title: t.modeHostTitle, text: t.modeHostText, onPick: () => create("host") },
            { title: t.modeDistanceTitle, text: t.modeDistanceText, onPick: () => create("distance") },
          ]} />
      )}
      {confirmForget && (
        <ConfirmModal title={t.forgetTitle} confirmLabel={t.forgetConfirm} cancelLabel={t.cancel} danger busy={forgetting}
          onConfirm={forget} onCancel={() => setConfirmForget(false)}>
          <p>{t.forgetWhat}</p>
          <ul className="en-list">{t.forgetItems.map((i) => <li key={i}>{i}</li>)}</ul>
          <p>{t.forgetAfter}</p>
        </ConfirmModal>
      )}
    </>,
  );
}
