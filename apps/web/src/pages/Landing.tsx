import { navigate } from "../main";
import { t } from "../i18n";
import { Avatar } from "../avatar";
import { LegalFooter } from "../NavBar";
import { FAQ, HOW_STEPS, MODES } from "../landing-content";

/** Page d'accueil simple : aucune donnée de profil ici (le profil se règle sur /play). Maquette Main / MainFhd. */
export function Landing() {
  const go = (path: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(path); };
  return (
    <div className="bg-ink">
      <main>
      <section aria-label={t.appName} className="relative flex min-h-dvh flex-col overflow-hidden">
      <div aria-hidden className="absolute -right-[18vmin] top-[10vh] h-[62vmin] w-[62vmin] rounded-full bg-violet" />
      <div aria-hidden className="absolute right-[6vmin] top-[6vh] h-[9vmin] w-[9vmin] rounded-full bg-lime" />
      <div aria-hidden className="absolute bottom-[26vh] right-[44vmin] h-[6vmin] w-[6vmin] rounded-full border-[1.1vmin] border-pink" />
      {[["renard.330", "right-[22vw] top-[18vh] h-[20vmin] w-[20vmin]"], ["panda.200", "right-[6vw] top-[14vh] h-[16vmin] w-[16vmin]"], ["grenouille.90", "right-[4vw] top-[46vh] h-[14vmin] w-[14vmin]"], ["lion.45", "right-[24vw] top-[56vh] h-[12vmin] w-[12vmin]"]].map(([seed, pos]) => (
        <div key={seed} aria-hidden className={`absolute hidden rounded-full shadow-[0_0_0_.8vmin_#0F0B24] sm:block ${pos}`}><Avatar seed={seed!} size={300} fill /></div>
      ))}
      <div aria-hidden className="absolute bottom-[22vh] right-[10vw] hidden -rotate-6 rounded-[20px] bg-pink px-[3vmin] py-[1.2vmin] font-display text-[clamp(1.5rem,6vmin,3.5rem)] font-extrabold tracking-[.14em] text-ink sm:block">K7M2Q</div>
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-7 px-6 py-10 sm:px-12 lg:px-[6vw]">
        <h1 className="max-w-[10ch] font-display text-[clamp(3.5rem,15vw,8.25rem)] font-extrabold leading-[.92] tracking-[-.03em]">{t.appName}</h1>
        <p className="max-w-md text-xl leading-snug text-soft sm:text-2xl">{t.tagline}</p>
        <a href="/play" onClick={go("/play")} className="btn-lime self-start px-11 py-5 text-[1.625rem] leading-none shadow-[0_6px_0_#7FA600]">{t.playButton} ›</a>
      </div>
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center gap-2 px-6 pb-5 sm:px-12 lg:px-[6vw]">
        <a href="/tv" onClick={go("/tv")} className="btn-soft px-4 text-[#F6F3FF]">{t.linkTv}</a>
        <a href="/link" onClick={go("/link")} className="btn-soft px-4 text-[#F6F3FF]">{t.linkRoom}</a>
        <a href="#comment-ca-marche" className="btn-soft px-4 text-[#F6F3FF]">Comment ça marche ↓</a>
      </div>
      </section>

      <div className="mx-auto grid w-full max-w-6xl gap-16 px-6 py-16 sm:px-12 lg:px-[6vw]">
        <section aria-labelledby="comment-ca-marche">
          <h2 id="comment-ca-marche" tabIndex={-1} className="font-display text-4xl font-extrabold leading-[1.05] sm:text-5xl">Comment <span className="text-lime">ça marche</span></h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_STEPS.map((s, i) => (
              <li key={s.title} className="grid content-start gap-3 rounded-[28px] bg-panel p-6">
                <span aria-hidden className="grid h-11 w-11 place-items-center rounded-full bg-lime font-display text-xl font-extrabold text-ink">{i + 1}</span>
                <h3 className="font-display text-xl font-extrabold leading-tight">{s.title}</h3>
                <p className="leading-relaxed text-soft">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="modes-de-jeu">
          <h2 id="modes-de-jeu" className="font-display text-4xl font-extrabold leading-[1.05] sm:text-5xl">Les <span className="text-lime">modes de jeu</span></h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            {MODES.map((m) => (
              <li key={m.title} className="grid content-start gap-2 rounded-[28px] bg-card p-6">
                <h3 className="font-display text-2xl font-extrabold text-lime">{m.title}</h3>
                <p className="leading-relaxed text-soft">{m.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="faq" className="max-w-3xl">
          <h2 id="faq" className="font-display text-4xl font-extrabold leading-[1.05] sm:text-5xl">Questions <span className="text-lime">fréquentes</span></h2>
          <div className="mt-8 grid gap-3">
            {FAQ.map((f) => (
              <details key={f.q} className="group rounded-[22px] bg-panel open:ring-2 open:ring-line2">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-[22px] px-5 py-3 font-display text-lg font-extrabold [&::-webkit-details-marker]:hidden">
                  {f.q}<span aria-hidden className="text-2xl text-lime transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>
                </summary>
                <p className="px-5 pb-5 leading-relaxed text-soft">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <p>
          <a href="/play" onClick={go("/play")} className="btn-lime px-9 py-4 text-xl leading-none shadow-[0_6px_0_#7FA600]">{t.playButton} ›</a>
        </p>
      </div>
      </main>
      <LegalFooter />
    </div>
  );
}
