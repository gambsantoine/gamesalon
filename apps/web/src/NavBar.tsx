import { Avatar, type Profile } from "./avatar";
import { navigate } from "./main";
import { conn } from "./net";
import { t } from "./i18n";
import { InstallBanner } from "./Install";

const PSEUDO_ERRORS = new Set(["pseudo_taken", "pseudo_invalid"]);
export const isPseudoError = (code?: string) => !!code && PSEUDO_ERRORS.has(code);

/** Message d'erreur d'entrée (code inconnu, room verrouillée ou pleine, pseudo pris…), annoncé par les lecteurs d'écran. */
export function EntryError({ code, message, onEditProfile, linkMode, className = "" }: {
  code: string; message: string; onEditProfile?: () => void; linkMode?: boolean; className?: string;
}) {
  const text = linkMode && code === "room_not_found" ? t.linkInvalid : t.entryErrors[code] ?? message;
  return (
    <div role="alert" className={`flex flex-wrap items-center gap-3 rounded-2xl bg-pink/20 p-3 text-pink ${className}`}>
      <p className="min-w-0 flex-1">{text}</p>
      {isPseudoError(code) && onEditProfile && <button type="button" onClick={onEditProfile} className="btn-ghost px-4 !border-pink text-sm !text-pink">{t.changePseudo}</button>}
    </div>
  );
}

/** Perte de connexion au serveur : annoncée poliment, la reconnexion est automatique. */
export function ConnectionBanner({ show }: { show: boolean }) {
  return show ? <p role="status" className="mx-auto mb-2 w-fit max-w-full rounded-full bg-card px-4 py-2 text-center text-sm text-soft">{t.connectionLost}</p> : null;
}

export function NavBar({ profile, onEdit, locked, wide }: { profile: Profile | null; onEdit?: () => void; locked?: boolean; wide?: boolean }) {
  return (
    <header>
      <nav aria-label="Navigation principale" className={`mx-auto flex w-full items-center justify-between px-4 py-3 sm:py-5 ${wide ? "sm:px-12" : "max-w-5xl sm:px-8"}`}>
        {locked
          ? <span className="inline-flex min-h-11 items-center font-display text-xl font-extrabold sm:text-2xl">{t.appName}</span>
          : <a href="/" onClick={(e) => { e.preventDefault(); conn.clearError(); navigate("/"); }} className="inline-flex min-h-11 items-center font-display text-xl font-extrabold sm:text-[1.625rem]">{t.appName}</a>}
        {profile && locked && (
          <span className="flex min-h-11 items-center gap-2 rounded-full bg-panel py-1 pl-1 pr-4 text-sm font-bold sm:text-lg">
            <Avatar seed={profile.avatar} size={36} /> <span className="max-w-[8rem] truncate">{profile.pseudo}</span>
          </span>
        )}
        {profile && !locked && (
          <button onClick={() => onEdit?.()} aria-label={`${t.editProfile} (${profile.pseudo})`} title={t.editProfile}
            className={`flex min-h-11 items-center gap-2 rounded-full bg-panel pl-1 text-sm font-bold hover:bg-card sm:text-lg ${wide ? "py-1.5 pr-4 sm:gap-3 sm:pr-5" : "py-1 pr-4"}`}>
            <Avatar seed={profile.avatar} size={wide ? 44 : 36} /> <span className="max-w-[8rem] truncate">{profile.pseudo}</span>
          </button>
        )}
      </nav>
      {!locked && location.pathname.startsWith("/play") && <InstallBanner className="mb-3 px-4 sm:mb-0 sm:w-[calc(100%-6rem)]" />}
    </header>
  );
}

/** Pied de page commun (accueil, /play, /link) : info sur les données stockées + mentions légales dépliables. */
export function LegalFooter({ children }: { children?: React.ReactNode }) {
  return (
    <footer className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-5 pt-2 text-sm text-soft sm:px-12 lg:px-[6vw]">
      {children && <div className="mb-3 flex flex-wrap items-center gap-2">{children}</div>}
      <p>{t.cookieInfo} {t.retention}</p>
      <details id="mentions-legales" className="mt-1">
        <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-2">Mentions légales et données stockées</summary>
        <div className="mt-2 max-w-2xl space-y-2 rounded-2xl bg-panel p-4 leading-relaxed">
          <p><strong className="text-[#F6F3FF]">Éditeur.</strong> Salon Game, jeu de société en ligne gratuit. Coordonnées de l’éditeur : à compléter par l’exploitant du site.</p>
          <p><strong className="text-[#F6F3FF]">Sur cet appareil.</strong> Ton pseudo, ton avatar et un identifiant d’appareil sont enregistrés dans le stockage local du navigateur, uniquement pour te reconnaître et reprendre ta partie.</p>
          <p><strong className="text-[#F6F3FF]">Sur nos serveurs.</strong> Nous ne stockons que les données nécessaires au jeu : pseudo, avatar, jeton d’accès et identifiant d’appareil. Elles ne sont jamais conservées plus de 48 h après ta dernière visite, puis supprimées.</p>
          <p><strong className="text-[#F6F3FF]">Tes droits.</strong> « Oublier cet appareil » (page Jouer) supprime ces données de cet appareil et de nos serveurs.</p>
        </div>
      </details>
    </footer>
  );
}
