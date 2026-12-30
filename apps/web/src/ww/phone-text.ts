/** Libellés d'interface des téléphones de Loup-Garou (les textes du moteur passent par `ww()` dans `text.ts`). */
export const P = {
  rules: "Règles", villageTab: "Village", close: "Fermer", night: "Nuit {n}", day: "Jour {n}",
  // carte
  dealTitle: "Découvre ta carte", dealSub: "Elle est secrète. Ne la montre à personne.", dealCount: "{done}/{total} ont vu leur carte",
  seen: "J'ai vu ma carte", holdCard: "Maintiens pour voir ta carte", yourCard: "Ta carte", cardSeen: "Carte vue. Attends les autres joueurs.",
  // règles
  holdRole: "Maintiens pour voir ton rôle", goal: "But : ", rolesIn: "Rôles en jeu (en vie / au départ)",
  goalOf: { village: "éliminer tous les loups et les solitaires.", wolves: "dévorer le village : plus aucun non-loup en vie.", solo: "gagner seul, selon les règles de ton rôle." },
  camp: { village: "Village", wolves: "Loups", solo: "Solitaire" },
  // nuit
  sleep: "Le village dort", sleepSub: "Ferme les yeux et pose ton téléphone.", sleepNote: "Quand c'est à toi de jouer, ton téléphone vibre.",
  known: "Ce que tu sais", hintGood: "Indice : le vote du village est plutôt bon.", hintBad: "Indice : le vote du village se trompe sans doute.",
  wolvesMark: "Tes loups : {names}", loversMark: "Amoureux : {names}", infectedMark: "Contaminés : {names}",
  mayorTag: "Maire",
  // invites
  chosen: "{n}/{total} choisis.", pass: "Passer", wait: "Un instant…",
  pick: {
    cupid: { title: "Désigne deux amoureux", sub: "Tu peux te choisir.", note: "Si l'un meurt, l'autre le suit.", send: "Lier {a} et {b}", step: "Cupidon" },
    seer: { title: "Qui veux-tu sonder ?", sub: "Tu découvres son rôle.", send: "Sonder {a}", step: "Voyante" },
    guard: { title: "Qui protèges-tu ?", sub: "Tu peux te protéger. Jamais deux nuits de suite le même.", send: "Protéger {a}", skip: "Ne protéger personne", step: "Garde" },
    hunter: { title: "Tu es mort : emmène quelqu'un", sub: "", send: "Tirer sur {a}", skip: "Ne tirer sur personne", step: "Chasseur" },
    "mayor-successor": { title: "Tu es mort : choisis ton successeur", sub: "Le village aura un nouveau Maire.", send: "Désigner {a}", skip: "Ne désigner personne", step: "Maire" },
    gravedigger: { title: "Tu es mort : désigne un joueur", sub: "Deux noms seront annoncés.", send: "Désigner {a}", skip: "Ne désigner personne", step: "Fossoyeur" },
    other: { title: "Choisis un joueur", sub: "", send: "Valider : {a}", skip: "Passer", step: "" },
  } as Record<string, { title: string; sub: string; note?: string; send: string; skip?: string; step: string }>,
  wolvesStep: "Les loups",
  seerResultStep: "Voyante",
  potions: { title: "Une potion ?", life: "Potion de vie", lifeSub: "Sauver {a}", death: "Potion de mort", deathSub: "Tuer un joueur", none: "Ne rien faire", once: "Une seule potion par nuit.",
    attacked: "Les loups ont attaqué {a}", attackedSub: "Il mourra à l'aube, sauf si tu le sauves.", noVictim: "Les loups n'ont attaqué personne", noVictimSub: "Tu peux quand même empoisonner.",
    pickDeath: "Qui empoisonnes-tu ?", okLife: "Valider : sauver {a}", okDeath: "Valider : empoisonner {a}", okNone: "Valider : ne rien faire", step: "Sorcière" },
  guess: { title: "Quel est son rôle ?", sub: "Tu tentes de deviner le rôle de {a}.", send: "Deviner : {r}", step: "Nain Tracassin" },
  mayor: { title: "Qui sera Maire ?", cands: "Candidats : {names}", noCands: "Personne ne s'est présenté pour l'instant.", run: "Je me présente", runSub: "Ton nom apparaît sur la télé", running: "Tu te présentes", vote: "Voter {a}", secret: "Élection du Maire : vote secret, définitif.", voted: "Vote enregistré.", wait: "Attends la fin du vote." },
  // vote
  vote: { against: "Votent contre : {names}", none: "Aucun vote pour l'instant", mine: "ton vote", tap: "Touche un joueur pour voter contre lui.", send: "Voter contre {a}", change: "Changer mon vote : {from} → {a}", withdraw: "Retirer mon vote",
    addReason: "Ajouter une raison", optional: "{a} a déjà {n} voix : la raison est facultative.", retouch: "Retouche ton vote pour le retirer.", counter: "{n} voix",
    why: "Pourquoi {a} ?", mustWhy: "Personne n'a encore voté contre lui : choisis une raison.", niceWhy: "Raison facultative.", other: "Autre", free: "Ou écris ta raison…", seenBy: "Ta raison sera lue par tout le village, dans le journal.",
    sendWhy: "Voter {a} : « {r} »", cancel: "Annuler", dead: "Tu ne peux plus voter." },
  // jour et fins de phase
  dayTitle: "Le village débat", daySub: "Parlez à voix haute : qui est un loup ?", dawn: "Le jour se lève", reveal: "Résultat du vote", waitPower: "Un dernier souffle…", waitMayor: "Le village élit son Maire.", waitVote: "Le village vote.",
  // mort
  dead: "Tu es mort", deadSub: "Regarde la télé. Tu ne peux plus parler ni voter.", alive: "Encore en vie : {n}", deadNote: "Rien de secret ici : tout le monde peut voir ton écran.",
  // fin
  over: "Partie terminée", winners: "{who} gagne !", winnersPlural: "{who} gagnent !", youWere: "Tu étais {role}", won: "camp gagnant", lost: "camp perdant", nobody: "Personne n'a gagné.",
  // chat
  chat: { wolves: "Meute", lovers: "Amoureux", dead: "Morts" }, wolfTitle: "Meute : {names}", wolfSub: "Seuls les loups lisent ce chat. Fermé au lever du jour, historique effacé.",
  spyTitle: "Tu espionnes les loups", spySub: "Pseudos tirés au hasard à chaque message. Fermé au lever du jour, historique effacé.", spyRead: "Lecture seule : tu ne peux pas écrire. Chut…",
  loverTitle: "Toi et {a}", loverSub: "Chat actif la nuit seulement. Fermé au lever du jour, historique effacé.",
  deadTitle: "Chat des morts", deadChatSub: "Les morts se parlent ici. Ne dévoile rien aux vivants.",
  anon: "Loup anonyme {n}", wolfTag: "{name} (loup)", deadTag: "{name} (mort)", you: "Toi", aims: "vise {a}",
  target: "Cible : {a} · {n} voix", noTarget: "Choisis une cible", write: "Écris ici…", writeTo: { wolves: "Écris à la meute…", lovers: "Écris à ton amoureux…", dead: "Écris aux morts…" }, send: "Envoyer", closed: "Chat fermé pour l'instant.",
  // pouvoirs bloqués / mots (lot C) : n'apparaissent que si le moteur les envoie
  word: "Ton mot du jour", wordSub: "Place-le dans la discussion.", avoid: "Lettre interdite", blocked: "Ton pouvoir est bloqué cette nuit.",
} as const;

export const fill = (s: string, v: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

export const pickText = (id: string) => P.pick[id] ?? P.pick.other!;
