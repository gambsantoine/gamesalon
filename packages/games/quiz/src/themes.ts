import type { Choice, Question, Theme } from "./types.js";
import { GENERATED_THEMES } from "./themes.generated.js";

const t = (...texts: string[]): Choice[] => texts.map((text) => ({ text }));
const img = (...names: string[]): Choice[] => names.map((n) => ({ image: `/avatars/${n}.png` }));
const A = (n: string) => `/avatars/${n}.png`;

const culture: Question[] = [
  { id: "cg1", text: "Quelle est la capitale de l'Australie ?", choices: t("Sydney", "Melbourne", "Canberra", "Perth"), correct: [2] , seconds: 15 },
  { id: "cg2", text: "Une tomate est botaniquement un fruit.", choices: t("Vrai", "Faux"), correct: [0] , seconds: 10 },
  { id: "cg3", text: "Combien de joueurs par équipe sur le terrain au football ?", choices: t("9", "11", "13"), correct: [1] , seconds: 12 },
  { id: "cg4", text: "Quelle planète est la plus proche du Soleil ?", choices: t("Mercure", "Vénus", "Terre", "Mars", "Jupiter", "Saturne"), correct: [0] , seconds: 20 },
  { id: "cg5", text: "Quel est le plus long fleuve de France ?", choices: t("Seine", "Loire", "Rhône", "Garonne"), correct: [1] , seconds: 15 },
  { id: "cg6", text: "Qui a peint la Joconde ?", choices: t("Michel-Ange", "Léonard de Vinci", "Raphaël", "Botticelli"), correct: [1] , seconds: 15 },
];
const geo: Question[] = [
  { id: "ge1", text: "Quel est le plus grand pays du monde par sa superficie ?", choices: t("Canada", "Chine", "Russie", "États-Unis"), correct: [2] , seconds: 15 },
  { id: "ge2", text: "Le Nil traverse l'Égypte.", choices: t("Vrai", "Faux"), correct: [0] , seconds: 10 },
  { id: "ge3", text: "Quelle est la capitale du Canada ?", choices: t("Toronto", "Ottawa", "Montréal"), correct: [1] , seconds: 12 },
  { id: "ge4", text: "Sur quel continent se trouve le Brésil ?", choices: t("Afrique", "Europe", "Asie", "Amérique du Sud", "Océanie", "Antarctique"), correct: [3] , seconds: 20 },
  { id: "ge5", text: "Quelles villes sont des capitales ?", choices: t("Madrid", "Barcelone", "Rome", "Milan", "Lisbonne", "Porto"), correct: [0, 2, 4], multiple: true , seconds: 25 },
  { id: "ge6", text: "Quelle est la plus haute montagne du monde ?", choices: t("K2", "Mont Blanc", "Everest", "Kilimandjaro"), correct: [2] , seconds: 15 },
];
const sciences: Question[] = [
  { id: "sc1", text: "L'eau bout à 100 °C au niveau de la mer.", choices: t("Vrai", "Faux"), correct: [0] , seconds: 10 },
  { id: "sc2", text: "Quel est le symbole chimique de l'or ?", choices: t("Ag", "Au", "Or", "Fe"), correct: [1] , seconds: 15 },
  { id: "sc3", text: "Combien de pattes a une araignée ?", choices: t("6", "8", "10"), correct: [1] , seconds: 12 },
  { id: "sc4", text: "Quel gaz les plantes absorbent-elles pour la photosynthèse ?", choices: t("Oxygène", "Azote", "Dioxyde de carbone", "Hélium", "Hydrogène", "Méthane"), correct: [2] , seconds: 20 },
  { id: "sc5", text: "Lesquels sont des gaz ?", choices: t("Oxygène", "Fer", "Hélium", "Or"), correct: [0, 2], multiple: true , seconds: 25 },
  { id: "sc6", text: "Combien d'os compte le squelette d'un adulte ?", choices: t("106", "206", "306", "156"), correct: [1] , seconds: 15 },
];
const animaux: Question[] = [
  { id: "an1", text: "Quel est cet animal ?", image: A("renard"), choices: t("Loup", "Renard", "Chien", "Chat"), correct: [1] , seconds: 20 },
  { id: "an2", text: "Lequel de ces animaux est un panda ?", choices: img("koala", "ours", "panda", "lion"), correct: [2] , seconds: 15 },
  { id: "an3", text: "Retrouve le toucan !", choices: img("pingouin", "hibou", "singe", "toucan", "crabe", "pieuvre"), correct: [3] , seconds: 20 },
  { id: "an4", text: "Lequel est un chat ?", choices: img("chien", "chat"), correct: [1] , seconds: 10 },
  { id: "an5", text: "Comment s'appelle cet animal ?", image: A("koala"), choices: t("Koala", "Panda", "Paresseux"), correct: [0] , seconds: 17 },
  { id: "an7", text: "Coche tous les mammifères !", choices: img("lion", "tigre", "pingouin", "chat"), correct: [0, 1, 3], multiple: true , seconds: 25 },
  { id: "an6", text: "Quel est l'animal terrestre le plus rapide ?", choices: t("Lion", "Guépard", "Antilope"), correct: [1] , seconds: 12 },
];
const culturePop: Question[] = [
  { id: "cp1", text: "Dans quel film trouve-t-on le personnage de Simba ?", choices: t("Le Roi Lion", "Bambi", "Aladdin", "Tarzan"), correct: [0] , seconds: 15 },
  { id: "cp2", text: "Les Beatles sont un groupe britannique.", choices: t("Vrai", "Faux"), correct: [0] , seconds: 10 },
  { id: "cp3", text: "Combien de cordes a une guitare classique ?", choices: t("4", "6", "8"), correct: [1] , seconds: 12 },
  { id: "cp4", text: "Quel instrument a des touches noires et blanches ?", choices: t("Violon", "Piano", "Flûte", "Trompette", "Batterie", "Harpe"), correct: [1] , seconds: 20 },
  { id: "cp5", text: "Lesquels sont des instruments à cordes ?", choices: t("Violon", "Flûte", "Harpe", "Trompette", "Guitare", "Tambour"), correct: [0, 2, 4], multiple: true  },
  { id: "cp6", text: "Dans quel pays est née la pizza ?", choices: t("Italie", "Espagne", "Grèce", "France"), correct: [0]  },
];

/** Banque d'essai : remplaçable par une banque fournie par l'utilisateur. */
const BUILTIN: Theme[] = [
  { id: "culture-generale", name: "Culture générale", emoji: "🧠", hue: 265, questions: culture },
  { id: "geographie", name: "Géographie", emoji: "🌍", hue: 140, questions: geo },
  { id: "sciences", name: "Sciences", emoji: "🔬", hue: 200, questions: sciences },
  { id: "animaux", name: "Animaux", emoji: "🐾", hue: 30, questions: animaux },
  { id: "culture-pop", name: "Cinéma et musique", emoji: "🎬", hue: 330, questions: culturePop },
];

/** Thèmes intégrés + thèmes JSON de `content/themes` (un thème JSON remplace un intégré de même id). */
export const THEMES: Theme[] = [...BUILTIN.filter((b) => !GENERATED_THEMES.some((g) => g.id === b.id || g.name === b.name)), ...GENERATED_THEMES];
