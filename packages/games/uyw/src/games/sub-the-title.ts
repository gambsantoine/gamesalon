import { pickFresh, type MiniGame } from "../minigame.js";
import scenes from "../../content/sub-scenes.json";

/**
 * Jeu 1 : « Sub the Title ».
 * Une courte scène vidéo muette s'affiche : tout le monde écrit ce que disent les personnages, puis tout le monde vote
 * (un vote chacun, jamais pour soi). Le « House Censor » glisse sa propre réponse (`censor`, propre à la scène) parmi les leurs.
 * Un vote reçu : +150 points ; voter pour le House Censor : −50 points.
 * Les scènes (vidéos libres de droits) sont dans `content/sub-scenes.json`.
 */
interface Scene { id: string; video: string; poster: string; text: string; censor: string }

export const subTheTitle: MiniGame = {
  id: "sub-the-title",
  name: "Sub the Title",
  emoji: "🎬",
  tagline: "Écris ce que disent les personnages.",
  rules: [
    "Regarde la scène : elle est muette.",
    "Écris ce que disent les personnages, en secret, sur ton téléphone.",
    "Vote pour la meilleure réponse, pas la tienne. Attention : le House Censor glisse la sienne (−50 points si tu la choisis).",
  ],
  introSeconds: 12,
  maxAnswer: 80,
  actionSeconds: 45,
  voteSeconds: 20,
  votePoints: 150,
  decoyPenalty: 50,
  pickPrompt(random, used) {
    const s = pickFresh(scenes as Scene[], used, random);
    return { text: s.text, video: s.video, poster: s.poster, decoys: [s.censor] };
  },
};
