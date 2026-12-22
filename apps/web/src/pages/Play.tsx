import { useEffect, useState } from "react";
import { conn, device, forgetDevice, sendOnce, useNet } from "../net";
import { loadProfile, ProfileForm, saveProfile, type Profile } from "../avatar";
import { LegalFooter, NavBar } from "../NavBar";
import { ChoiceModal, ConfirmModal } from "../Modal";
import { CodeBoxes } from "../CodeBoxes";
import { navigate } from "../main";
import { t } from "../i18n";

/** /play : entrée du joueur (profil, rejoindre, créer, associer une TV). Dès qu'une room est ouverte, on passe sur /room/ID. */
export function Play({ code }: { code?: string }) {
  const { view, error } = useNet();
  const [profile, setProfile] = useState<Profile | null>(loadProfile());
  const [editing, setEditing] = useState(false);
  const [choosingMode, setChoosingMode] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  const [typed, setTyped] = useState("");
  const ready = !!profile && !editing;
  const joining = !!code && ready && !error; // connexion en cours

  const create = (mode: "host" | "distance") => profile && conn.start({ t: "create", mode, ...profile, ...device() });
  const join = (c: string) => profile && conn.start({ t: "join", code: c, ...profile, ...device() });
  const forget = async () => {
    setForgetting(true);
    await sendOnce({ t: "forget", ...device() }); // supprime aussi côté serveur
    conn.stop(); forgetDevice(); localStorage.removeItem("hasRoom");
    setProfile(null); setConfirmForget(false); setForgetting(false); navigate("/play");
  };

  // /play/CODE : rejoint dès que le profil est prêt.
  useEffect(() => { if (ready && code) join(code); }, [code, ready]);
  // Actualisation (F5) : si cet appareil a une room, on la reprend tout seul, sans bouton.
  useEffect(() => {
    if (ready && !code && localStorage.getItem("hasRoom")) conn.start({ t: "resume", ...device() });
  }, [ready, code]);
  // Rien à reprendre : on oublie le drapeau, sans afficher d'erreur.
  useEffect(() => { if (!code && error?.code === "room_not_found") localStorage.removeItem("hasRoom"); }, [error, code]);
  // La room est ouverte (créée, rejointe ou reprise) : on quitte /play.
  useEffect(() => { if (view) { localStorage.setItem("hasRoom", "1"); navigate(`/room/${view.roomId}`); } }, [view]);

  const shell = (children: React.ReactNode) => (
    <div className="flex min-h-dvh flex-col">
      <NavBar profile={profile} onEdit={() => setEditing(true)} />
      <h1 className="sr-only">{t.appName} : {t.playButton}</h1>
      {children}
      {editing && profile && <ProfileForm initial={profile} onCancel={() => setEditing(false)} submitLabel={t.save} onDone={(p) => { saveProfile(p); setProfile(p); setEditing(false); }} />}
      <LegalFooter />
    </div>
  );

  if (!profile) {
    return shell(
      <main className="mx-auto flex w-full max-w-5xl flex-1 px-4 py-6">
        <ProfileForm initial={profile} onCancel={profile ? () => setEditing(false) : undefined} submitLabel={profile ? t.save : t.continue}
          onDone={(p) => { saveProfile(p); setProfile(p); setEditing(false); }} />
      </main>,
    );
  }

  return shell(
    <main className="mx-auto my-auto grid w-full max-w-[74.75rem] flex-none gap-6 px-4 pb-10 pt-4 sm:px-12 md:grid-cols-2">
      {error && !(error.code === "room_not_found" && !code) && <p role="alert" aria-live="assertive" className="rounded-2xl bg-pink/20 p-3 text-pink md:col-span-2">{error.code === "room_not_found" ? t.codeUnknown : error.message}</p>}
      {localStorage.getItem("hasRoom") && (
        <button onClick={() => navigate("/room")} className="btn-ghost px-6 py-3 text-lg md:col-span-2">{t.resume}</button>
      )}
      <section aria-labelledby="join-title" className="flex flex-col gap-7 rounded-[36px] bg-panel p-7 sm:min-h-[26.25rem] sm:p-10">
        <h2 id="join-title" className="font-display text-4xl font-extrabold leading-[1.05] sm:text-[2.75rem]">{t.joinTitle[0]} <span className="text-lime">{t.joinTitle[1]}</span></h2>
        <CodeBoxes label={t.joinTitle.join(" ")} describedBy="join-help" invalid={!!error && !!code} onChange={setTyped} onComplete={(c) => navigate(`/play/${c}`)} />
        <p id="join-help" className="sr-only">{t.joinHelp}</p>
        <button type="button" disabled={typed.length < 5 || joining} aria-busy={joining} onClick={() => navigate(`/play/${typed}`)}
          className="btn-ghost mt-auto min-h-14 !border-[3px] !border-lime px-6 text-xl !text-lime disabled:opacity-50">{joining ? t.joining : t.join}</button>
      </section>
      <section aria-labelledby="create-title" className="flex flex-col gap-5 rounded-[36px] bg-lime p-7 text-ink sm:min-h-[26.25rem] sm:p-10">
        <h2 id="create-title" className="font-display text-4xl font-extrabold leading-[1.05] sm:text-[2.75rem]">{t.createTitle[0]} <span className="rounded-[14px] bg-ink px-3 text-lime">{t.createTitle[1]}</span></h2>
        <p className="text-xl font-medium leading-[1.45]">{t.createText}</p>
        <button onClick={() => setChoosingMode(true)} aria-haspopup="dialog" className="!outline-ink mt-auto flex min-h-14 items-center justify-center rounded-full bg-ink px-6 py-5 font-display text-2xl font-extrabold text-[#F6F3FF]">＋ {t.createButton} ›</button>
      </section>
      <div className="flex flex-wrap justify-center gap-3 md:col-span-2">
        <button onClick={() => navigate("/link")} className="btn-soft px-5 text-[15px]">{t.linkRoom}</button>
        <button onClick={() => setConfirmForget(true)} className="btn-soft px-5 text-[15px]">{t.forget}</button>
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
          <ul className="list-disc space-y-1 pl-5">{t.forgetItems.map((i) => <li key={i}>{i}</li>)}</ul>
          <p className="text-sm">{t.forgetAfter}</p>
        </ConfirmModal>
      )}
    </main>,
  );
}
