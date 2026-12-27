import { useEffect, useState } from "react";
import { conn, device, store, useNet } from "../net";
import { loadProfile, ProfileForm, saveProfile, type Profile } from "../avatar";
import { CodeBoxes, PAIR_LEN } from "../CodeBoxes";
import { ConnectionNote, EntryNotice, EntryPage } from "../ds/entry";
import { Button } from "../ds";
import { navigate } from "../main";
import { t } from "../i18n";

/** /link et /pair/CODE : le joueur se lie à une TV ; la room naît et il en devient l'hôte (ENTRY-11). */
export function Link({ code }: { code?: string }) {
  const { view, error, status } = useNet();
  const [profile, setProfile] = useState<Profile | null>(loadProfile());
  const [editing, setEditing] = useState(false);
  const ready = !!profile && !editing;
  const [typed, setTyped] = useState(code ?? "");
  const submit = (c: string) => profile && conn.start({ t: "link", code: c, ...profile, ...device() });

  useEffect(() => { if (ready && code) submit(code); }, [ready, code]);
  useEffect(() => { if (view) { store.set("hasRoom", "1"); navigate(`/room/${view.roomId}`); } }, [view]); // la connexion reste ouverte : /room affiche la room

  const onDone = (p: Profile) => { saveProfile(p); setProfile(p); setEditing(false); };
  const linking = !!code && ready && !error && typed === code;
  return (
    <EntryPage narrow profile={profile} onEdit={() => setEditing(true)}>
      {!profile ? (
        <>
          <h1 className="sr-only">{t.linkPageTitle}</h1>
          <ProfileForm initial={profile} submitLabel={t.continue} onDone={onDone} />
        </>
      ) : (
        <>
          <h1 className="ds-t-title ds-display ds-balance" style={{ margin: 0 }}>{t.linkPageTitle}</h1>
          <p id="link-help" className="ds-t-body" style={{ margin: 0, color: "var(--ds-soft)" }}>{t.linkPageText}</p>
          {status === "closed" && !!code && <ConnectionNote />}
          {error && <EntryNotice code={error.code} message={error.message} linkMode onEditProfile={() => setEditing(true)} />}
          <CodeBoxes length={PAIR_LEN} numeric label={t.linkPageTitle} describedBy="link-help" invalid={!!error} initial={code}
            onChange={(c) => { setTyped(c); if (error) conn.clearError(); }} onComplete={(c) => { conn.clearError(); submit(c); }} />
          <p role="status" className="ds-t-body" style={{ margin: 0, minHeight: "1.4em", color: "var(--ds-soft)" }}>{linking ? t.joining : ""}</p>
          <div className="en-actions"><Button variant="ghost" onClick={() => navigate("/play")}>← {t.playButton}</Button></div>
        </>
      )}
      {editing && profile && <ProfileForm initial={profile} onCancel={() => setEditing(false)} submitLabel={t.save} onDone={onDone} />}
    </EntryPage>
  );
}
