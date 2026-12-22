import { useEffect, useState } from "react";
import { conn, device, useNet } from "../net";
import { loadProfile, ProfileForm, saveProfile, type Profile } from "../avatar";
import { CodeBoxes, PAIR_LEN } from "../CodeBoxes";
import { LegalFooter, NavBar } from "../NavBar";
import { navigate } from "../main";
import { t } from "../i18n";

/** /link et /pair/CODE : le joueur se lie à une TV ; la room naît et il en devient l'hôte (ENTRY-11). */
export function Link({ code }: { code?: string }) {
  const { view, error } = useNet();
  const [profile, setProfile] = useState<Profile | null>(loadProfile());
  const [editing, setEditing] = useState(false);
  const ready = !!profile && !editing;
  const submit = (c: string) => profile && conn.start({ t: "link", code: c, ...profile, ...device() });

  useEffect(() => { if (ready && code) submit(code); }, [ready, code]);
  useEffect(() => { if (view) navigate(`/room/${view.roomId}`); }, [view]); // la connexion reste ouverte : /room affiche la room

  const onDone = (p: Profile) => { saveProfile(p); setProfile(p); setEditing(false); };
  const linking = !!code && ready && !error;
  return (
    <div className="flex min-h-dvh flex-col">
      <NavBar profile={profile} onEdit={() => setEditing(true)} />
      {!profile ? (
        <main className="mx-auto flex w-full max-w-5xl flex-1 px-4 py-6">
          <h1 className="sr-only">{t.linkPageTitle}</h1>
          <ProfileForm initial={profile} submitLabel={t.continue} onDone={onDone} />
        </main>
      ) : (
        <main className="mx-auto my-auto grid w-full max-w-lg gap-6 px-4 py-6 text-center">
          <h1 className="font-display text-4xl font-extrabold">{t.linkPageTitle}</h1>
          <p id="link-help" className="text-soft">{t.linkPageText}</p>
          {error && <p role="alert" aria-live="assertive" className="rounded-2xl bg-pink/20 p-3 text-pink">{error.code === "room_not_found" ? t.linkInvalid : error.message}</p>}
          <CodeBoxes length={PAIR_LEN} numeric label={t.linkPageTitle} describedBy="link-help" invalid={!!error} onComplete={submit} />
          {linking && <p role="status" className="text-soft">{t.joining}</p>}
          <button onClick={() => navigate("/play")} className="btn-soft justify-self-center px-5 text-sm">← {t.playButton}</button>
        </main>
      )}
      {editing && profile && <ProfileForm initial={profile} onCancel={() => setEditing(false)} submitLabel={t.save} onDone={onDone} />}
      <LegalFooter />
    </div>
  );
}
