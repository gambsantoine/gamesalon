import { useInstall, useFullscreen } from "./pwa";

const txt = {
  title: "Installer l’app",
  prompt: "Joue en plein écran, sans barre d’adresse, depuis ton écran d’accueil.",
  ios: "Sur iPhone : touche Partager, puis « Sur l’écran d’accueil ».",
  install: "Installer l’app", later: "Plus tard", gotIt: "Compris",
  fs: "Plein écran", fsOff: "Quitter le plein écran",
};

/** Invitation à installer la PWA (page /play uniquement, hors room) ; refusable, mémorisé 14 jours. */
export function InstallBanner({ className = "" }: { className?: string }) {
  const { kind, install, later } = useInstall();
  if (!kind) return null;
  return (
    <section aria-labelledby="install-title" className={`mx-auto flex w-full max-w-[74.75rem] flex-wrap items-center gap-3 rounded-[28px] bg-panel px-5 py-3 ${className}`}>
      <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-lime text-ink">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <h2 id="install-title" className="font-display text-lg font-extrabold leading-tight">{txt.title}</h2>
        <p className="text-sm text-soft">{kind === "ios" ? txt.ios : txt.prompt}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {kind === "prompt" && <button type="button" onClick={() => void install()} className="btn-lime px-5 text-base">{txt.install}</button>}
        <button type="button" onClick={later} className="btn-soft px-4 text-base">{kind === "ios" ? txt.gotIt : txt.later}</button>
      </div>
    </section>
  );
}

/** Bouton discret « Plein écran » 44 px (téléphone, dans la room) ; rien si l'API n'existe pas (iPhone) ou si l'app est déjà installée. */
export function FullscreenButton() {
  const { supported, on, toggle } = useFullscreen();
  if (!supported) return null;
  const label = on ? txt.fsOff : txt.fs;
  return (
    <button type="button" onClick={toggle} aria-label={label} title={label} aria-pressed={on}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-soft hover:bg-card active:bg-card">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {on ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
      </svg>
    </button>
  );
}
