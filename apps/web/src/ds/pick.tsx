import "./pick.css";

/** Rappel du thème / de la playlist choisi(e). */
export const Recap = ({ emoji, label, name }: { emoji: string; label: string; name: string }) => (
  <div className="pk-recap"><i aria-hidden>{emoji}</i><div><small>{label}</small><b>{name}</b></div></div>
);
