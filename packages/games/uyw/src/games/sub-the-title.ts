import { pickFresh, type MiniGame, type Prompt } from "../minigame.js";

/**
 * Jeu 1 : « Sub the Title ».
 * Une courte séquence muette (sans son ni paroles) s'affiche avec un sous-titre dont il manque le milieu :
 * on voit le début et la fin, les joueurs écrivent ce qui va dans la zone vide.
 * Le « House Censor » glisse sa propre réponse parmi les leurs.
 * Un vote reçu : +150 points ; voter pour le House Censor : −50 points.
 *
 * VIDÉOS : chaque énoncé peut porter `video` (séquence muette, chemin servi par le site, ex. "/uyw/sub/01.mp4") ;
 * `introVideo` est la vidéo d'explication avec une voix. Sans fichier, le sous-titre s'affiche seul.
 */
interface Scene { before: string; after: string; censor: string; video?: string }

const SCENES: Scene[] = [
  { before: "Je t'avais prévenu : ne touche jamais à", after: "avant minuit.", censor: "mon assiette" },
  { before: "Cette nuit, le capitaine a enfin avoué qu'il avait peur de", after: ".", censor: "l'eau froide" },
  { before: "Si tu veux sauver la ville, il faudra d'abord", after: "devant tout le monde.", censor: "chanter" },
  { before: "Le détective sourit : « Le coupable est celui qui a mangé", after: ". »", censor: "le dernier gâteau" },
  { before: "Les extraterrestres exigent une seule chose :", after: "immédiatement !", censor: "un peu de silence" },
  { before: "Après trois jours dans le désert, elle murmura :", after: "…", censor: "j'ai soif" },
  { before: "Le roi ordonna à ses gardes de", after: "avant le petit déjeuner.", censor: "fermer la porte" },
  { before: "Pardon, je ne voulais pas", after: "dans ta voiture.", censor: "m'asseoir" },
  { before: "Le professeur ouvrit le coffre et découvrit", after: ". Il n'en croyait pas ses yeux.", censor: "une vieille lettre" },
  { before: "On ne m'a jamais dit que", after: "faisait partie du contrat.", censor: "le week-end" },
  { before: "Regarde-moi dans les yeux et répète :", after: "", censor: "je n'ai rien vu" },
  { before: "Le dragon recula d'un pas, effrayé par", after: ".", censor: "un petit chien" },
  { before: "Dans ce village, la tradition veut qu'on", after: "à chaque pleine lune.", censor: "allume une bougie" },
  { before: "", after: "— voilà pourquoi je ne reviendrai jamais ici.", censor: "Trop de bruit, trop de monde" },
  { before: "Elle ouvrit la lettre et lut à voix haute :", after: "", censor: "« Rendez-vous à midi. »" },
  { before: "Le robot s'arrêta net et dit d'une voix grave :", after: "", censor: "« Erreur de connexion. »" },
  { before: "Le chef du village se leva :", after: "Tout le monde applaudit.", censor: "« Bonne récolte à tous ! »" },
  { before: "Au dernier moment, le héros cria :", after: "!", censor: "Attention" },
  { before: "Maman m'a toujours dit de ne jamais", after: "devant des inconnus.", censor: "courir" },
  { before: "Le pirate plissa les yeux et dit : « Sur cette île, il n'y a que", after: ". »", censor: "du sable" },
];

const prompt = (s: Scene): Prompt => ({
  text: `${s.before ? s.before + " " : ""}…${s.after ? " " + s.after : ""}`,
  before: s.before, after: s.after, decoys: [s.censor], ...(s.video ? { video: s.video } : {}),
});

export const subTheTitle: MiniGame = {
  id: "sub-the-title",
  name: "Sub the Title",
  emoji: "🎬",
  tagline: "Écris le sous-titre qui manque dans la scène.",
  rules: [
    "Une scène sans le son s'affiche, avec le début et la fin d'un sous-titre.",
    "Écris ce qui manque, en secret, sur ton téléphone.",
    "Le House Censor glisse sa propre réponse parmi les vôtres.",
    "Vote pour ta préférée : +150 points à son auteur. Voter pour le House Censor : −50 points.",
  ],
  introSeconds: 12,
  maxAnswer: 60,
  votePoints: 150,
  decoyPenalty: 50,
  pickPrompt(random, used) {
    const keyOf = (s: Scene) => prompt(s).text;
    const scene = pickFresh(SCENES.map((s) => ({ ...s, text: keyOf(s) })), used, random);
    return prompt(scene);
  },
};
