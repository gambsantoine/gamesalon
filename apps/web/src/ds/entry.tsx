import type { AnchorHTMLAttributes, ReactNode } from "react";
import { Avatar, type Profile } from "../avatar";
import { navigate } from "../main";
import { conn } from "../net";
import { t } from "../i18n";
import { Button } from "./index";
import "./entry.css";

/** Pied légal commun aux pages d'entrée : une ligne d'information + mentions dépliables. */
export function LegalFooter() {
  return (
    <footer className="en-legal ds-t-small">
      <p>{t.cookieInfo} {t.retention}</p>
      <details id="mentions-legales">
        <summary>Mentions légales et données stockées</summary>
        <div>
          <p><strong>Éditeur.</strong> Canapé Club, jeu de société en ligne gratuit. Coordonnées de l’éditeur : à compléter par l’exploitant du site.</p>
          <p><strong>Sur cet appareil.</strong> Ton pseudo, ton avatar et un identifiant d’appareil sont enregistrés dans le stockage local du navigateur, uniquement pour te reconnaître et reprendre ta partie.</p>
          <p><strong>Sur nos serveurs.</strong> Nous ne stockons que les données nécessaires au jeu : pseudo, avatar, jeton d’accès et identifiant d’appareil. Elles ne sont jamais conservées plus de 48 h après ta dernière visite, puis supprimées.</p>
          <p><strong>Tes droits.</strong> « Oublier cet appareil » (page Jouer) supprime ces données de cet appareil et de nos serveurs.</p>
        </div>
      </details>
    </footer>
  );
}

/** Lien interne (navigation sans rechargement) habillé comme un bouton ou une pastille. */
export function NavLink({ to, onGo, ...p }: { to: string; onGo?: () => void } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...p} href={to} onClick={(e) => { e.preventDefault(); onGo?.(); navigate(to); }} />;
}

/** Cadre des pages /play et /link : barre (accueil + profil), zone centrale qui défile seule, pied légal. */
export function EntryPage({ profile, onEdit, narrow, children }: { profile: Profile | null; onEdit: () => void; narrow?: boolean; children: ReactNode }) {
  return (
    <div className="en-page">
      <header className="en-bar">
        <NavLink to="/" className="en-brand" onGo={() => conn.clearError()}>{t.appName}</NavLink>
        {profile && (
          <button type="button" className="en-me" onClick={onEdit} aria-label={`${t.editProfile} (${profile.pseudo})`} title={t.editProfile}>
            <Avatar seed={profile.avatar} size={36} /><span>{profile.pseudo}</span>
          </button>
        )}
      </header>
      <div className="en-scroll">
        <main className="en-main" data-narrow={narrow ? "true" : undefined}>{children}</main>
        <LegalFooter />
      </div>
    </div>
  );
}

export const Card = ({ tone, title, children }: { tone?: "lime"; title: ReactNode; children: ReactNode }) => (
  <section className="en-card" data-tone={tone}>
    <h2 className="ds-t-title ds-display ds-balance">{title}</h2>
    {children}
  </section>
);

/** Erreur d'entrée (code inconnu, room verrouillée ou pleine, pseudo pris…) ; « pseudo » propose de le changer. */
export function EntryNotice({ code, message, onEditProfile, linkMode }: { code: string; message: string; onEditProfile?: () => void; linkMode?: boolean }) {
  const text = linkMode && code === "room_not_found" ? t.linkInvalid : t.entryErrors[code] ?? message;
  return (
    <div role="alert" className="en-note ds-t-body" data-kind="error">
      <p>{text}</p>
      {(code === "pseudo_taken" || code === "pseudo_invalid") && onEditProfile && <Button variant="ghost" onClick={onEditProfile}>{t.changePseudo}</Button>}
    </div>
  );
}

/** Perte de connexion au serveur : annoncée poliment, la reconnexion est automatique. */
export const ConnectionNote = () => <p role="status" className="en-note ds-t-body">{t.connectionLost}</p>;
