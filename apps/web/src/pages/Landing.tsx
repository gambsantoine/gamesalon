import { navigate } from "../main";
import { t } from "../i18n";
import { Avatar } from "../avatar";
import { LegalFooter } from "../NavBar";

/** Page d'accueil simple : aucune donnée de profil ici (le profil se règle sur /play). Maquette Main / MainFhd. */
export function Landing() {
  const go = (path: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(path); };
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-ink">
      <div aria-hidden className="absolute -right-[18vmin] top-[10vh] h-[62vmin] w-[62vmin] rounded-full bg-violet" />
      <div aria-hidden className="absolute right-[6vmin] top-[6vh] h-[9vmin] w-[9vmin] rounded-full bg-lime" />
      <div aria-hidden className="absolute bottom-[26vh] right-[44vmin] h-[6vmin] w-[6vmin] rounded-full border-[1.1vmin] border-pink" />
      {[["renard.330", "right-[22vw] top-[18vh] h-[20vmin] w-[20vmin]"], ["panda.200", "right-[6vw] top-[14vh] h-[16vmin] w-[16vmin]"], ["grenouille.90", "right-[4vw] top-[46vh] h-[14vmin] w-[14vmin]"], ["lion.45", "right-[24vw] top-[56vh] h-[12vmin] w-[12vmin]"]].map(([seed, pos]) => (
        <div key={seed} aria-hidden className={`absolute hidden rounded-full shadow-[0_0_0_.8vmin_#0F0B24] sm:block ${pos}`}><Avatar seed={seed!} size={300} fill /></div>
      ))}
      <div aria-hidden className="absolute bottom-[22vh] right-[10vw] hidden -rotate-6 rounded-[20px] bg-pink px-[3vmin] py-[1.2vmin] font-display text-[clamp(1.5rem,6vmin,3.5rem)] font-extrabold tracking-[.14em] text-ink sm:block">K7M2Q</div>
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-7 px-6 py-10 sm:px-12 lg:px-[6vw]">
        <h1 className="max-w-[10ch] font-display text-[clamp(3.5rem,15vw,8.25rem)] font-extrabold leading-[.92] tracking-[-.03em]">{t.appName}</h1>
        <p className="max-w-md text-xl leading-snug text-soft sm:text-2xl">{t.tagline}</p>
        <a href="/play" onClick={go("/play")} className="btn-lime self-start px-11 py-5 text-[1.625rem] leading-none shadow-[0_6px_0_#7FA600]">{t.playButton} ›</a>
      </main>
      <LegalFooter>
        <a href="/tv" onClick={go("/tv")} className="btn-soft px-4 text-[#F6F3FF]">{t.linkTv}</a>
        <a href="/link" onClick={go("/link")} className="btn-soft px-4 text-[#F6F3FF]">{t.linkRoom}</a>
      </LegalFooter>
    </div>
  );
}
