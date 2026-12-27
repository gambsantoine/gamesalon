import { Avatar } from "../avatar";
import { t } from "../i18n";
import { LegalFooter, NavLink } from "../ds/entry";
import { FAQ, HOW_STEPS, MODES } from "../landing-content";

const ART = [["renard.330", 55, 100, 210], ["panda.200", 295, 60, 170], ["grenouille.90", 340, 280, 150], ["lion.45", 100, 350, 130]] as const;

/** Page d'accueil : héros (illustration + bouton Jouer), puis contenu éditorial indexable. Aucune donnée de profil ici (elle se règle sur /play). */
export function Landing() {
  const ak = (n: number) => `calc(${n} * var(--ak))`;
  return (
    <div className="en-site">
      <main>
        <section aria-label={t.appName} className="en-hero">
          <div aria-hidden className="en-art">
            <div className="en-art-disc" />
            <div className="en-art-dot" />
            <div className="en-art-ring" />
            {ART.map(([seed, x, y, sz]) => (
              <div key={seed} className="en-art-av" style={{ left: ak(x), top: ak(y), width: ak(sz), height: ak(sz) }}><Avatar seed={seed} size={300} fill /></div>
            ))}
            <div className="en-art-tag">K7M2Q</div>
          </div>
          <div className="en-hero-text">
            <h1 className="en-title"><span>Salon</span> <span>Game</span></h1>
            <p className="en-lead">{t.tagline}</p>
            <NavLink to="/play" className="ds-btn ds-btn-lime en-cta">{t.playButton} ›</NavLink>
            <div className="en-pills">
              <NavLink to="/tv" className="en-pill">{t.linkTv}</NavLink>
              <NavLink to="/link" className="en-pill">{t.linkRoom}</NavLink>
              <a href="#comment-ca-marche" className="en-pill">Comment ça marche ↓</a>
            </div>
          </div>
        </section>

        <section aria-labelledby="comment-ca-marche" className="en-sec">
          <h2 id="comment-ca-marche" tabIndex={-1} className="ds-t-title ds-display">Comment <em>ça marche</em></h2>
          <ol className="en-steps">
            {HOW_STEPS.map((s, i) => (
              <li key={s.title} className="en-tile">
                <span aria-hidden className="en-num">{i + 1}</span>
                <h3 className="ds-t-sub ds-display">{s.title}</h3>
                <p className="ds-t-body">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="modes-de-jeu" className="en-sec">
          <h2 id="modes-de-jeu" className="ds-t-title ds-display">Les <em>modes de jeu</em></h2>
          <ul className="en-modes">
            {MODES.map((m) => (
              <li key={m.title} className="en-tile" data-tone="card">
                <h3 className="ds-t-sub ds-display">{m.title}</h3>
                <p className="ds-t-body">{m.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="faq" className="en-sec">
          <h2 id="faq" className="ds-t-title ds-display">Questions <em>fréquentes</em></h2>
          <div className="en-faq">
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary className="ds-t-sub">{f.q}</summary>
                <p className="ds-t-body">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <p className="en-sec en-end"><NavLink to="/play" className="ds-btn ds-btn-lime en-cta">{t.playButton} ›</NavLink></p>
      </main>
      <LegalFooter />
    </div>
  );
}
