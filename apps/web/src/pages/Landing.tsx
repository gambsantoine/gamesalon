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
      <section aria-label={t.appName} className="lp-hero">
        <div aria-hidden className="lp-art">
          <div className="lp-disc" />
          <div className="lp-dot" />
          <div className="lp-ring" />
          {([["renard.330", 55, 100, 210], ["panda.200", 295, 60, 170], ["grenouille.90", 340, 280, 150], ["lion.45", 100, 350, 130]] as const).map(([seed, x, y, sz]) => (
            <div key={seed} className="lp-av" style={{ left: `calc(${x} * var(--u))`, top: `calc(${y} * var(--u))`, width: `calc(${sz} * var(--u))`, height: `calc(${sz} * var(--u))` }}><Avatar seed={seed} size={300} fill /></div>
          ))}
          <div className="lp-tag">K7M2Q</div>
        </div>
        <div className="lp-text">
          <h1 className="lp-title"><span>Salon</span> <span>Game</span></h1>
          <p className="lp-lead">{t.tagline}</p>
          <a href="/play" onClick={go("/play")} className="lp-play">{t.playButton} ›</a>
        </div>
        <div className="lp-foot">
          <a href="/tv" onClick={go("/tv")} className="lp-pill">{t.linkTv}</a>
          <a href="/link" onClick={go("/link")} className="lp-pill">{t.linkRoom}</a>
          <span className="lp-note">Cet appareil est reconnu par un identifiant stocké localement.</span>
          <a href="#comment-ca-marche" className="lp-pill lp-more">Comment ça marche ↓</a>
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
