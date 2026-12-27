/** Contenu éditorial de l'accueil (indexable). La FAQ doit rester identique au JSON-LD FAQPage de index.html. */
export const HOW_STEPS = [
  { title: "Crée ou rejoins un salon", text: "Depuis « Jouer », crée ton salon ou saisis le code à 5 caractères d'un salon déjà ouvert. Un lien de partage ou un QR code permet aussi d'entrer directement." },
  { title: "Affiche sur une TV ou joue au téléphone", text: "Ouvre la page /tv sur l'écran principal, ou prends ton ordinateur ou ta tablette comme écran (mode Host). Chacun rejoint ensuite avec son téléphone." },
  { title: "Joue au quiz", text: "L'hôte lance le quiz : chacun répond depuis son téléphone aux questions qui s'affichent." },
  { title: "Suis les scores", text: "Les scores et le classement se mettent à jour pendant la partie et restent visibles à la fin." },
] as const;

export const MODES = [
  { title: "TV", text: "Une TV (ou un écran) affiche le code du salon et un QR code. Un joueur saisit le code à 6 chiffres de la TV sur son téléphone pour l'associer : il devient l'hôte, les autres rejoignent avec le code du salon." },
  { title: "Host", text: "Ton écran, ordinateur, tablette ou TV branchée, sert d'écran principal. Les joueurs rejoignent avec leur téléphone. Toi, tu animes et tu joues aussi avec ton téléphone." },
  { title: "Distanciel", text: "Chacun joue sur son propre écran, chez soi, avec le même code de salon." },
] as const;

export const FAQ = [
  { q: "Le jeu est-il gratuit ?", a: "Oui. Jouer est gratuit et il n'y a rien à acheter pour créer ou rejoindre un salon." },
  { q: "Faut-il créer un compte ?", a: "Non. Il suffit de choisir un avatar et un pseudo. Ils sont enregistrés sur ton appareil, sans adresse e-mail ni mot de passe." },
  { q: "Combien de joueurs peuvent jouer ensemble ?", a: "Un salon accueille jusqu'à 24 joueurs. L'hôte peut aussi le verrouiller pour que plus personne ne puisse entrer." },
  { q: "Sur quels appareils peut-on jouer ?", a: "Sur tout appareil doté d'un navigateur web récent : téléphone, tablette, ordinateur ou TV. Il n'y a rien à installer." },
  { q: "Le projet est-il open source ?", a: "Oui, le jeu est gratuit et open source." },
  { q: "Quelles données sont stockées ?", a: "Ton pseudo, ton avatar et un identifiant d'appareil sont enregistrés dans le stockage local de ton navigateur pour te reconnaître et reprendre ta partie. Nos serveurs ne gardent que ce qui est nécessaire au jeu (pseudo, avatar, identifiant d'appareil et jeton d'accès), au plus 48 h après ta dernière visite, puis tout est supprimé. « Oublier cet appareil » (page Jouer) les supprime tout de suite de l'appareil et des serveurs." },
] as const;
