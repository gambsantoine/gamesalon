import { Avatar, type Profile } from "./avatar";
import { navigate } from "./main";
import { t } from "./i18n";

export function NavBar({ profile, onEdit, locked }: { profile: Profile | null; onEdit?: () => void; locked?: boolean }) {
  return (
    <header>
      <nav aria-label="Navigation principale" className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-3 sm:px-8 sm:py-5">
        {locked
          ? <span className="inline-flex min-h-11 items-center font-display text-xl font-extrabold sm:text-2xl">{t.appName}</span>
          : <a href="/" onClick={(e) => { e.preventDefault(); navigate("/"); }} className="inline-flex min-h-11 items-center font-display text-xl font-extrabold sm:text-2xl">{t.appName}</a>}
        {profile && locked && (
          <span className="flex min-h-11 items-center gap-2 rounded-full bg-panel py-1 pl-1 pr-4 text-sm font-bold sm:text-lg">
            <Avatar seed={profile.avatar} size={36} /> <span className="max-w-[8rem] truncate">{profile.pseudo}</span>
          </span>
        )}
        {profile && !locked && (
          <button onClick={() => onEdit?.()} aria-label={`${t.editProfile} (${profile.pseudo})`} title={t.editProfile}
            className="flex min-h-11 items-center gap-2 rounded-full bg-panel py-1 pl-1 pr-4 text-sm font-bold hover:bg-card sm:text-lg">
            <Avatar seed={profile.avatar} size={36} /> <span className="max-w-[8rem] truncate">{profile.pseudo}</span>
          </button>
        )}
      </nav>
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
          <p><strong className="text-[#F6F3FF]">Sur nos serveurs.</strong> L’identifiant d’appareil, le pseudo et l’avatar sont mémorisés 12 mois.</p>
          <p><strong className="text-[#F6F3FF]">Tes droits.</strong> « Oublier cet appareil » (page Jouer) supprime ces données de cet appareil et de nos serveurs.</p>
        </div>
      </details>
    </footer>
  );
}
