/** Joueurs fictifs pour tester seul (SALON_DEV_TOOLS). Un bot lit sa propre vue, comme un vrai joueur, et rend un coup au hasard. */
export interface BotMove { name: string; data?: unknown }

export const BOT_NAMES = ["Bot Ada", "Bot Bob", "Bot Cléo", "Bot Dan", "Bot Eva", "Bot Fred", "Bot Gina", "Bot Hugo", "Bot Iris", "Bot Jo", "Bot Kim", "Bot Léo"];
export const BOT_AVATARS = ["renard", "panda", "lion", "grenouille", "pingouin", "koala", "hibou", "lapin", "tigre", "chien", "chat", "ours"];
const CLUES = ["rond", "doux", "chaud", "vite", "grand", "vieux", "drôle", "bleu", "léger", "rare"];

const LINES = ["Je te l'avais dit !", "Qui a éteint la lumière ?", "Encore des pâtes ce soir ?", "Ceci n'est pas une réponse.", "Passe-moi le sel, vite."];

const pick = <T,>(a: T[], rnd: () => number): T => a[Math.floor(rnd() * a.length)]!;
type V = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- vue d'un jeu quelconque

/** `null` = rien à faire maintenant. Jamais de secret lu hors de la vue du bot. */
export function botMove(gameId: string, v: V, me: string, rnd: () => number = Math.random): BotMove | null {
  const n = Number(v.question?.choiceCount ?? 0);
  switch (gameId) {
    case "quiz":
      return v.phase === "question" && !v.iAnswered && n > 0 ? { name: "answer", data: { choices: [Math.floor(rnd() * n)] } } : null;
    case "blindtest":
      return v.phase === "listen" && !v.iAnswered && n > 0 ? { name: "answer", data: { choice: Math.floor(rnd() * n) } } : null;
    case "whoismost": {
      if (v.phase !== "vote" || v.iVoted) return null;
      const c = (v.candidates as string[]).filter((id) => id !== me || v.selfVote);
      return c.length ? { name: "vote", data: { target: pick(c, rnd) } } : null;
    }
    case "undercover": {
      if (!v.me) return null;
      if (v.phase === "roles" && !v.iReady) return { name: "ready" };
      if (v.phase === "clues" && v.myTurn) return { name: "clue", data: { text: pick(CLUES, rnd) } };
      if (v.phase === "vote" && v.me.alive && !v.iVoted) {
        const c = ((v.candidates ?? v.alive) as string[]).filter((id) => id !== me);
        return c.length ? { name: "vote", data: { target: pick(c, rnd) } } : null;
      }
      return v.phase === "guess" && v.iGuess ? { name: "guess", data: { text: pick(CLUES, rnd) } } : null;
    }
    case "uyw": {
      if (v.phase === "action" && !v.iAnswered) return { name: "answer", data: { text: pick(LINES, rnd).slice(0, v.game?.maxAnswer ?? 80) } };
      if (v.phase === "vote" && !v.iVoted) {
        const mine = new Set<string>(v.mine ?? []);
        const c = ((v.cards ?? []) as { id: string }[]).filter((x) => !mine.has(x.id));
        return c.length ? { name: "vote", data: { card: pick(c, rnd).id } } : null;
      }
      return null;
    }
    default: return null;
  }
}
