# Loup-Garou (jeu de salon, écran partagé obligatoire)

Moteur : `packages/games/werewolf/src` (logique pure, sans écran). Id `werewolf`, `hostPlays`, `requiresDisplay`, **5 à 20 joueurs**.
Règles de référence : Wolfy (rôles, variantes, « Wolfy en jeu »). Contrat de données : `types.ts`.

## Organisation du code
| Fichier | Rôle |
|---|---|
| `types.ts` | contrat partagé (rôles, options, phases, `WwPublic` / `WwMe` / `WwPrompt`) |
| `state.ts` | état sérialisable, rythmes, constantes du chat, `pickTargets` |
| `core.ts` | phases, minuteurs, morts en chaîne, vote, Maire, chat, fin de partie |
| `view.ts` | projections par rôle (anti-fuite) |
| `compose.ts` | `suggestComposition`, `validateComposition`, `parseOptions` |
| `camps.ts` | camp et aura de chaque rôle |
| `roles/<id>.ts` + `roles/index.ts` | **registre** : un fichier par rôle (`RoleDef` dans `roles/def.ts`) |

Ajouter un rôle (lots B/C) = un fichier `roles/<id>.ts` + une ligne dans `roles/index.ts` (et `STEP_END` s'il clôt une étape). Le noyau n'est pas touché. Tant qu'un rôle n'est pas dans le registre, la composition le refuse : « « Loup Noir » n'est pas encore disponible. »

## Déroulé
`deal` (chacun voit sa carte, `ready`) → **nuit 1** → `dawn` → (jour 2 : `mayor`) → `day` (discussion orale) → `vote` → `reveal` → `power` si besoin → nuit suivante… → `done`.
Un minuteur par phase (`s<seq>`, `resume` le réarme). L'hôte peut `skip` (phase suivante : étape de nuit, discussion, vote… ; jamais avant `minAt` à l'intérieur d'une étape) ou `end` (fin sans vainqueur, sans points) ; sur le téléphone de l'hôte, `WerewolfHostControls` expose « Passer l'étape / le vote / le tour » et « Terminer la partie ».

| Phase | Durée `fast / normal / long` |
|---|---|
| étape de nuit | 15 / 25 / 40 s |
| discussion | 90 / 180 / 300 s |
| vote | 30 / 45 / 60 s |
| élection du Maire | 45 / 60 / 90 s |
| pouvoir (Chasseur, successeur) | 30 / 45 / 60 s |
| carte (`deal`) 60 s · aube 8 s · révélation 8 s | |

### Ordre de nuit (`NIGHT_STEPS`)
Ordre fixe : Héritier → Cupidon → Rat Malade → Nain Tracassin → Garde → Voyante → Pyromancien → **Loups** → Sorcière → Loup Blanc → Nécromancien.
**Seules les étapes dont un rôle est dans la composition de départ existent** (`nightPlan`, calculé à `initialState`, public : il ne dit pas qui porte quoi) ; les autres sont sautées sans attente ni narration. Les loups sont toujours là. Étape ↔ rôles : Héritier ← Héritier/Pillard ; Voyante ← Voyante et ses variantes ; Sorcière ← Sorcière/Guérisseuse/Empoisonneuse ; les autres ← leur rôle. L'ordre ci-dessus est strictement respecté ; Héritier et Cupidon n'ont lieu que la nuit 1.
Le plan suit la **composition, pas les vivants** : un rôle sélectionné dont le porteur est mort (ou sans potion…) garde son étape, même durée, même narration (`ww.say.wake.<étape>`), pour que la mort ne s'entende pas au rythme de la nuit. Moins de rôles = nuit plus courte.

## Rôles du lot A
| Rôle | Règle |
|---|---|
| Simple Villageois | aucun pouvoir |
| Loup-Garou | vote commun à son étape ; chacun peut changer sa cible tant que l'étape dure ; égalité = tirage entre ex æquo ; aucun vote = aucune mort ; ne vise jamais un loup |
| Voyante | voit le rôle exact d'un autre joueur (résultat dans `me.info`, `ww.info.seer`) |
| Voyante Bavarde | comme la Voyante ; le **rôle** vu (jamais qui) est annoncé à l'aube (`ww.log.chattySeer`) |
| Voyante d'Aura | voit l'aura `light` / `dark` (`ww.info.aura`) ; obscur = peut tuer (loups, Sorcière, Empoisonneuse, Chasseur ; tables dans `camps.ts`) |
| Sorcière | 1 potion de vie (sur la victime des loups, qu'elle voit) + 1 de mort ; **une seule potion par nuit** ; la mort outrepasse Garde et Chaperon |
| Guérisseuse / Empoisonneuse | Sorcière réduite à la potion de vie / de mort (`single` dans l'invite) |
| Petite Fille | lit le chat des loups **anonymisé** (`anon1`…, fixe pour la partie) pendant leur étape ; n'écrit pas |
| Chasseur | à sa mort (loups, vote, chagrin, potion) tire sur un vivant ou personne (phase `power`) ; sans réponse = personne |
| Garde | protège un joueur (lui-même compris) ; jamais deux nuits de suite le même ; passer libère la restriction |
| Cupidon | nuit 1 : lie deux joueurs (lui-même possible) ; les amoureux se découvrent aussitôt (`ww.info.lover`), ont un chat privé la nuit ; Cupidon voit le couple (`marks.lovers`) sans y écrire. Si l'un meurt, l'autre meurt de chagrin. Camps opposés et seuls survivants = **victoire à deux** |
| Chaperon Rouge | immunisé contre les loups tant que le Chasseur vit ; exige un Chasseur |
| Chaperon Bleu | immunisé tant qu'un Simple Villageois vit ; +2 Villageois automatiques |
| Chaperon Rose | immunisé tant que les deux amoureux vivent ; exige Cupidon |
| **Maire** (règle générale) | élu au début du **jour 2** : candidatures (`run`) puis voix ; plus de voix gagne (égalité = tirage), aucun candidat = pas de Maire. Il **tranche les égalités du vote** (sa voix compte comme les autres) : s'il a voté pour l'un des ex æquo, celui-ci meurt, sinon tirage entre eux. À sa mort il **désigne son successeur** (sans réponse : plus de Maire). **Sans Maire, une égalité n'exécute personne** |

Nuit résolue à l'aube : attaques des loups arrêtées par une protection (Garde, potion de vie) ou une immunité (Chaperon) ; la potion de mort tue toujours. Puis morts en chaîne (amoureux), pouvoirs (Chasseur, successeur du Maire), puis victoire ou jour suivant.

### Victoire
Village : plus aucun loup (ni solitaire). Loups : plus aucun non-loup. Amoureux de camps opposés : seuls vivants. Tous morts : aucun vainqueur. Scores : **+100** au camp vainqueur (morts compris), **+50** par survivant.

## Composition et réglages (`WwOptions`)
`composition` (rôle → nombre), `revealDead` (défaut `true`), `pace` (`fast|normal|long`, défaut `normal`), `voice` (`off|short|long`, défaut `long` : Coupée / Rapide / Longue, textes courts dans `SHORT_SAY`), `music` (défaut `true` : effets sonores courts, plus de musique de fond).
- `suggestComposition(n)` : ≈ 1 loup pour 4, puis Voyante, Sorcière, Chasseur, Cupidon, Petite Fille, Garde, Chaperon Rouge, le reste en villageois (valide de 5 à 20 ; à 5 : Loup-Garou, Voyante, Sorcière, 2 Villageois).
- `validateComposition(c, n)` → `{ ok, errors[], composition (ajouts compris), added }`. Règles : rôles connus et disponibles ; **une seule carte** de chaque rôle sauf Villageois et Loup-Garou ; **une seule variante par rôle de base** ; ajouts automatiques (Rouge ⇒ Chasseur, Bleu ⇒ +2 Villageois, Rose ⇒ Cupidon) ; somme = nombre de joueurs ; ≥ 1 loup et ≥ 1 non-loup.
- `initialState` revalide tout (jamais confiance au client) et lève `RoomError("bad_message", …)`. Sans `composition`, la composition conseillée est prise.

## Anti-fuite
- **Durée des étapes** : chaque étape de nuit dure `PACE.step` pour tous (`endsAt` public identique), le rôle existe, est mort ou n'a plus de potion. Elle peut finir plus tôt **seulement** si tous ses acteurs ont joué, et jamais avant `minAt`, tiré au sort (25 à 45 % de la durée) **à chaque étape, acteur ou non** : une étape sans acteur finit à `minAt`, exactement comme une étape jouée vite. Reste visible : une étape qui va jusqu'au bout a un acteur lent (accepté ; les durées longues le rendent peu parlant).
- **Vue publique** (télé, hôte sans carte, spectateur) : phase, étape (identique pour tous), sièges, journal, narration, composition de départ, rôles restants (**figés si `revealDead` est faux**), progression, et les votants du jour (publics par règle). Aucun rôle de vivant, aucune action de nuit.
- **Vue joueur** = vue publique + `me` : sa carte ; `prompt` et `wake` seulement à son étape (un seul joueur par étape) ; `info` privées ; `marks` (loups pour les loups, amoureux pour eux et Cupidon) ; chats : loups (loups vivants et morts, la nuit ; Petite Fille anonymisée à l'étape des loups), amoureux (la nuit), morts (les morts). Les cibles des loups (`wolfTargets`) ne vont qu'aux loups vivants à leur étape.
- **Mort** : plus aucune info ni indicatif ni action ; seulement le chat des morts (+ chat et compagnons des loups pour un loup mort).
- Le journal n'a jamais d'action secrète (qui a protégé, vu, soigné…).

## Vote du jour (public, avec raison)
Le vote du jour n'est **pas** secret : `WwPublic.votes` (cible → votants) est visible de tous pendant le vote et la révélation, et le journal annonce chaque vote, changement et retrait. Chacun peut changer ou retirer sa voix tant que le vote est ouvert (le scrutin se ferme quand tous les vivants ont une voix, ou au minuteur, ou par `skip`). **Raison obligatoire** si nul autre ne vote déjà pour la cible (sinon facultative) : un identifiant rapide de `VOTE_REASONS` (`silent|accused|flip|suspect|feeling`, texte `ww.reason.<id>`, annoncé en `reasonKey`) ou un texte libre nettoyé de 60 caractères (`reason`) ; un vote sans raison obligatoire est ignoré. Inchangés et secrets : vote nocturne des loups (marques de cible aux loups seuls) et élection du Maire.

## Chats (`chat {channel, text}`, `quick {channel, id}`)
Canaux `wolves` (loups vivants, à leur étape), `dead` (morts) ; pas de chat des amoureux. Texte nettoyé (contrôles et espaces réduits, **80 caractères** max), **1 message / 1,5 s** et **60 par nuit** par joueur, 100 lignes gardées. Messages rapides : `ww.quick.agree|disagree|hurry|silent|unsure` (la ligne contient la clé). Les chats loups et amoureux sont vidés à chaque nuit.

## Événements
Joueur : `ready` · `act {id, targets?, choice?}` (`id` = étape de nuit : `cupid|guard|seer|wolves|witch`, ou pouvoir : `hunter|mayor-successor` ; `targets: []` = passer quand c'est optionnel ; Sorcière : `choice: "life"|"death"|"none"` + `targets:[cible]` pour la mort) · `run` (candidat Maire) · `vote {target, reason?}` (jour : un vivant autre que soi, **public**, changeable, `target: null` = retirer, voir « Vote du jour » ; Maire : `vote {target}` un candidat, secret, un seul vote, définitif) · `chat {channel,text}` · `quick {channel,id}`.
Un joueur peut aussi passer son tour (`skip`, rôle actif de l'étape) : après 2 s l'étape se clôt avec « se rendort », sans jamais devancer `minAt`. Les rôles absents de la composition ou morts (révélés) n'ont pas de tour. Hôte : `skip` · `end`. Minuteur : `s<seq>`. Tout événement invalide renvoie le même état (rien ne change).
Journal (clés `ww.log.*`) : `night{n}` `dawn{n}` `noDeath` `death{player,cause,role?}` (cause : `wolves|poison|vote|hunter|grief`) `lovers{a,b}` `chattySeer{role}` `hunterDies{player}` `hunterShoots{player}` `mayorDies{player}` `mayorElection` `mayor{player}` `noMayor` `day{n}` `vote{voter,target,reason|reasonKey}` `voteChange{voter,target,from,reason|reasonKey}` `voteWithdraw{voter,target}` `voteResult{player,votes,role?}` `voteTie` `voteNone` `end{camp}`. Narration (`ww.say.*`) : `deal` `night` `wake.<étape>` `dawn` `day` `mayor` `vote` `hunter` `mayorSuccessor` `end.<camp>`. Info privées : `ww.info.seer{player,role}` `ww.info.aura{player,aura}` `ww.info.lover{player}` `ww.info.cupid{a,b}`.

## Extension du contrat
`WwMe.wolfTargets?: Record<string,string>` (cible de chaque loup, marques de cible du chat) ; `WwPublic.votes`, `VOTE_REASONS`, `REASON_MAX`.

## Bots
`apps/server/src/bots.ts` : prêt, cibles, potions, pouvoirs, vote, candidature au Maire, messages rapides des loups, passer son tour. `bots.test.ts` joue 8 bots jusqu'à `done` sur 5 graines. Bots de test (`dev.bots`, jusqu'à 24) : `n` exact. Les absents ne retardent plus les phases.

## Reste à faire
- **Lot B** : Loup Noir (infection), Mentaliste, Nécromancien, Fossoyeur, Dictateur, Pyromancien, Héritier / Pillard, Chaperon Loup.
- **Lot C** : Loup Bavard / Lettré (voir la règle ci-dessous ; l'hôte valide des mots donnés à plusieurs joueurs (événement hôte `confirmWord {playerId, ok}`)), Loup Blanc, Mercenaire, Nain Tracassin, Rat Malade.
- `WwSeat.away` (joueur hors ligne) : le moteur ne connaît pas la présence, à renseigner côté serveur/vue.
- Écrans télé/téléphone, assistant de composition et lobby sont faits (`apps/web/src/pages/WerewolfView.tsx`, `ww/`, `ds/ww-*.css`) ; voix : `docs/voix-narrateur.md` (11 `sleep-*` et 38 `short-*` à générer). Fin de partie pas encore sur `FinalRanking` ; `visual:check --only ww` : 24 échecs préexistants (pseudos très longs à 768×1024, « Simple Villageois » à 1366×650 avec 20 joueurs).

## **Loup Bavard / Lettré (règles décidées avec l'utilisateur)** : jouables à partir de **8 joueurs** et s'il existe au moins **2 joueurs éligibles comme leurres** (la composition refuse sinon). Le Bavard et **2 à 3 leurres** ont chaque jour un mot (Lettré : une lettre interdite) sur un écran identique ; **les leurres sont tirés une seule fois, au début de la partie, parmi les joueurs ayant un pouvoir de nuit utilisable (ni le Chasseur ni les loups) et restent les mêmes tous les jours** ; un leurre mort est remplacé par un autre joueur éligible, minimum 2 leurres tant que possible. **L'hôte valide tous les mots** (liste pseudo + mot, « Placé » / « Pas placé » ; Lettré : « a dit la lettre ») **sans savoir qui est le loup**. Sanction : le vrai Bavard/Lettré meurt s'il échoue ; un leurre qui échoue a **son pouvoir bloqué la nuit suivante** (avertissement privé sur son téléphone, rien sur la télé, étapes de nuit inchangées). Réglage hôte « pénalité des leurres : pouvoir bloqué | aucune ». Plus de confirmation par un autre loup.
