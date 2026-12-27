import { Avatar, type Profile } from "./avatar";
import { navigate } from "./main";
import { conn } from "./net";
import { t } from "./i18n";

export function NavBar({ profile, onEdit, locked }: { profile: Profile | null; onEdit?: () => void; locked?: boolean }) {
  return (
    <header>
      <nav aria-label="Navigation principale" className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-3 sm:px-8 sm:py-5">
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
            className="flex min-h-11 items-center gap-2 rounded-full bg-panel py-1 pl-1 pr-4 text-sm font-bold hover:bg-card sm:text-lg">
            <Avatar seed={profile.avatar} size={36} /> <span className="max-w-[8rem] truncate">{profile.pseudo}</span>
          </button>
        )}
      </nav>
    </header>
  );
}
