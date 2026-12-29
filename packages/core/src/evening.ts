/** Points de soirée : conversion commune des points bruts d'une partie (échelles très différentes selon le jeu). */
export const WIN_POINTS = 10;
export const PLAY_POINTS = 2;
export const RARE_BONUS = 2;

export interface EveningGain { points: number; win: boolean }

/**
 * `raw` = points bruts du jeu ; `present` = joueurs encore là (ni exclus ni absents) : seuls eux comptent.
 * Avec `winners` (jeux de camps) : gagnant 10 (+2 si son camp pèse au plus un tiers), autre joueur présent 2.
 * Sans : classement, 1er = 10 et dernier = 1, réparti selon l'effectif ; ex aequo = moyenne des rangs ; tous à 0 = rien.
 */
export function eveningPoints(raw: Record<string, number>, present: (id: string) => boolean, winners?: string[]): Record<string, EveningGain> {
  const ids = Object.keys(raw).filter(present);
  const out: Record<string, EveningGain> = {};
  const n = ids.length;
  if (winners) {
    const won = ids.filter((id) => winners.includes(id));
    if (!won.length) return out;
    const bonus = won.length * 3 <= n ? RARE_BONUS : 0;
    for (const id of ids) out[id] = won.includes(id) ? { points: WIN_POINTS + bonus, win: true } : { points: PLAY_POINTS, win: false };
    return out;
  }
  if (!ids.some((id) => raw[id]! > 0)) return out;
  const sorted = [...ids].sort((a, b) => raw[b]! - raw[a]!);
  const f = (rank: number) => (n === 1 ? WIN_POINTS : 1 + (9 * (n - rank)) / (n - 1));
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && raw[sorted[j]!] === raw[sorted[i]!]) j++;
    let sum = 0;
    for (let r = i + 1; r <= j; r++) sum += f(r);
    const points = Math.round(sum / (j - i));
    for (let k = i; k < j; k++) out[sorted[k]!] = { points, win: i === 0 };
    i = j;
  }
  return out;
}
