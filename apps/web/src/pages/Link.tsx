import { useEffect, useState } from "react";
import { conn, device, store, useNet } from "../net";
import { loadProfile, ProfileForm, saveProfile, type Profile } from "../avatar";
import { CodeBoxes, PAIR_LEN } from "../CodeBoxes";
import { ConnectionBanner, EntryError, LegalFooter, NavBar } from "../NavBar";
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
    <div className="play-root flex min-h-dvh flex-col">
      <NavBar profile={profile} onEdit={() => setEditing(true)} />
      {!profile ? (
        <main className="mx-auto flex w-full max-w-5xl flex-1 px-4 py-6">
          <h1 className="sr-only">{t.linkPageTitle}</h1>
          <ProfileForm initial={profile} submitLabel={t.continue} onDone={onDone} />
        </main>
      ) : (
        <main className="play-main link-main mx-auto my-auto grid w-full max-w-lg grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 text-center">
          <h1 className="font-display text-4xl font-extrabold">{t.linkPageTitle}</h1>
          <p id="link-help" className="text-soft">{t.linkPageText}</p>
          <ConnectionBanner show={status === "closed" && !!code} />
          {error && <EntryError code={error.code} message={error.message} linkMode onEditProfile={() => setEditing(true)} />}
          <CodeBoxes length={PAIR_LEN} numeric label={t.linkPageTitle} describedBy="link-help" invalid={!!error} initial={code}
            onChange={(c) => { setTyped(c); if (error) conn.clearError(); }} onComplete={(c) => { conn.clearError(); submit(c); }} />
          <p role="status" className="min-h-6 text-soft">{linking ? t.joining : ""}</p>
          <button onClick={() => navigate("/play")} className="btn-soft justify-self-center px-5 text-sm">← {t.playButton}</button>
        </main>
      )}
      {editing && profile && <ProfileForm initial={profile} onCancel={() => setEditing(false)} submitLabel={t.save} onDone={onDone} />}
      <div className="play-foot link-foot"><LegalFooter /></div>
    </div>
  );
}
