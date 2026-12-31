/** Joueurs fictifs pour tester seul (SALON_DEV_TOOLS). Un bot lit sa propre vue, comme un vrai joueur, et rend un coup au hasard. */
import { VOTE_REASONS } from "@canape/game-werewolf";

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
    case "werewolf": {
      const p = v.me?.prompt;
      if (!p) {
        const w = v.me?.chats?.wolves;
        return w?.canWrite && rnd() < 0.2 ? { name: "quick", data: { channel: "wolves", id: pick(w.quick as string[], rnd) } } : null;
      }
      const others = (ids: string[]) => ids.filter((id) => id !== me);
      switch (p.kind) {
        case "ready": return { name: "ready" };
        case "pick": {
          if (p.id !== "wolves" && rnd() < 0.15) return { name: "skip" }; // passer son tour, comme un humain
          const c: string[] = [...p.candidates];
          if (c.length < p.count) return null;
          const targets: string[] = [];
          while (targets.length < p.count) targets.push(c.splice(Math.floor(rnd() * c.length), 1)[0]!);
          return { name: "act", data: { id: p.id, targets } };
        }
        case "potions": {
          if (p.life && p.single !== "death" && rnd() < 0.5) return { name: "act", data: { id: "witch", choice: "life" } };
          const alive = others((v.seats as { playerId: string; alive: boolean }[]).filter((x) => x.alive).map((x) => x.playerId));
          return p.death && alive.length && rnd() < 0.25 ? { name: "act", data: { id: "witch", choice: "death", targets: [pick(alive, rnd)] } } : { name: "act", data: { id: "witch", choice: "none" } };
        }
        case "power": {
          const c = others(p.candidates);
          return { name: "act", data: { id: p.id, targets: c.length && rnd() < 0.8 ? [pick(c, rnd)] : [] } };
        }
        case "vote": return p.candidates.length && !p.revote ? { name: "vote", data: { target: pick(p.candidates as string[], rnd), reason: pick([...VOTE_REASONS], rnd) } } : null;
        case "mayor":
          if (!p.running && rnd() < 0.3) return { name: "run" };
          return p.candidates.length ? { name: "vote", data: { target: pick(p.candidates as string[], rnd) } } : null;
        default: return null;
      }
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
