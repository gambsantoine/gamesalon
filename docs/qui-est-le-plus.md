# Jeu « Le Grand Vote » (ex « Qui est le plus… ? ») : spec, plan d'intégration et suivi

> Document de travail local. **Mettre à jour la section « Suivi » à chaque étape** : la reprise doit pouvoir se faire depuis ce seul fichier.
> Identifiant de jeu : `whoismost` (module `packages/games/whoismost`, paquet `@canape/game-whoismost`).

## 1. Principe (spec fournie)

Une question est posée au groupe ; chaque joueur vote **anonymement** pour la personne qui y correspond le mieux. Trois modes de questions : **Kids** (enfants), **Normal** (humour, amitié, crushs), **Spicy** (adulte, provocant, 18+).

### Déroulement
Choix du mode → affichage d'une question → chaque joueur vote → clôture (tous ont voté **ou** temps écoulé) → calcul des votes par joueur → **Top 3** → révélation → « Continuer ? » (oui : question suivante, non : fin de partie).

### Règles essentielles
- Vote anonyme ; **un seul vote** par joueur et par question ; jamais pour soi-même en Kids et Normal ; **en Spicy on peut voter pour tout le monde, soi compris**.
- Aucun joueur ne voit les votes individuels (même après) : on n'affiche que le nombre de votes reçus.
- Résultats : **Top 3 uniquement** (rang, joueur, nombre de votes) ; ex æquo = même rang ; les autres joueurs ne sont pas affichés ; révélation simultanée pour tous.
- Option « passer la question » (activable) ; une question validée = tous ont voté ou temps imparti écoulé.
- Moteur de questions : tirage aléatoire dans le mode choisi, **pas de répétition** dans une partie tant qu'il reste des inédites ; la partie dure jusqu'à ce que les joueurs arrêtent.

## 2. Décisions de conception (à valider si l'utilisateur veut autre chose)

| Sujet | Décision | Pourquoi |
|---|---|---|
| Joueurs minimum | **3** (avec 2, « pas pour soi » force le vote) ; sous 3 le jeu refuse de démarrer côté UI (message) | règle « pas pour soi » |
| Chrono de vote | 20 s par défaut (réglage hôte : 10 / 20 / 30 / sans limite) | « temps imparti » de la spec |
| Résultats | affichés 8 s puis, si l'hôte n'a pas décidé, **question suivante automatique** ; l'hôte a « Terminer la partie » à tout moment | « jusqu'à ce que les joueurs arrêtent » |
| « Continuer ? » | l'hôte arrête via « Terminer » (menu hôte existant) ; pas de vote collectif | cohérent avec Quiz / Blind test |
| Scores généraux | **aucun point** (jeu d'ambiance) ; `scores()` renvoie `{}` | la spec ne parle pas de points |
| Égalités | rang « olympique » : 1, 1, 3 ; on affiche tous les ex æquo **jusqu'au rang 3 inclus** (peut dépasser 3 lignes) | « ex æquo peuvent occuper le même rang » |
| Zéro vote | si personne n'a voté : message « Personne n'a voté », pas de Top 3 | cas limite |
| Vote d'un joueur déconnecté | ses votes déjà donnés comptent ; il peut être voté | simple |
| Kids / Spicy | Spicy marqué 18+ avec avertissement avant lancement ; pas de verrouillage par âge | responsabilité de l'hôte |
| Questions | JSON dans `content/questions/<mode>.json` : `{ "mode": "kids", "questions": ["Qui est le plus drôle ?", …] }`, ≥ 60 par mode, générées en `questions.generated.ts` | même principe que blindtest/quiz |

## 3. Carte d'intégration dans le code existant (trouvée par lecture)

Interface `GameModule` (`packages/core/src/game.ts`) : `initialState(config, players, ctx)`, `start?`, `resume?`, `reduce(state, event, ctx) → {state, effects}`, `view(state, role, playerId)`, `isFinished`, `scores?`. Événements : `{from: "host"|"player"|"timer", playerId?, name, data?}`. Effets : `timer`/`cancelTimer`/`sound`/`record`. Le module est **pur** : rien de réseau.

À créer / modifier :

1. **Nouveau paquet** `packages/games/whoismost/` (copier `packages/games/blindtest/package.json`, exports `.` et `./meta`), + `src/index.ts`, `src/types.ts`, `src/meta.ts`, `src/questions.ts`, tests.
2. `pnpm-workspace.yaml` : vérifier que `packages/games/*` est déjà couvert ; `corepack pnpm install` pour lier le paquet.
3. `apps/server/package.json` + `apps/web/package.json` : dépendance `"@canape/game-whoismost": "workspace:*"`.
4. `apps/server/src/server.ts` ligne ~14 : ajouter le module à `games: [...]` (cast `as unknown as GameModule`).
5. `apps/server/src/app.ts` : rien d'obligatoire (les options `host.start` passent telles quelles ; seul `blindtest` est filtré à la ligne ~449). Vérifier que le schéma de `host.start` accepte l'id `whoismost` (chercher la liste blanche des jeux dans `packages/core/src/rooms.ts` / `protocol.ts`).
6. `apps/web/src/pages/GameView.tsx` : ajouter `if (view.game?.id === "whoismost") return <WhoIsMostView … />`.
7. `apps/web/src/pages/WhoIsMostView.tsx` (nouveau) : vue téléphone (grille d'avatars à voter, bouton « Passer »), vue grand écran (question, compteur de votants, Top 3 podium), `whoIsMostStatus`, `WhoIsMostHostControls`, `WhoIsMostSetup`/`useWhoIsMostOptions` (mode Kids/Normal/Spicy, chrono, passer on/off). Modèle : `BlindTestView.tsx` (types de vue, `useCountdown`/`Timer`, `BlindHostControls`, `BlindSetup`).
8. Assistants de lancement : `apps/web/src/room-ui.tsx` (`HostWizard` l.257, `WideWizard` l.380, listes de jeux l.289 et l.427) et `apps/web/src/pages/PhoneHost.tsx` (tuiles de jeux l.236, `launch` l.258). Ajouter la tuile « Qui est le plus… ? » (couleur à choisir : orange `#FF9F1C` sur texte `#0F0B24`) et l'étape « Mode ».
9. `apps/web/src/display.tsx` : `gameLabel` (nom du jeu) et éventuels helpers grand écran.
10. `apps/web/src/pages/Room.tsx` : `HostSheet` (menu hôte « Passer le minuteur / Passer les résultats ») — ajouter le cas `whoismost` (l.120-170, l.209-240).
11. `apps/web/src/sound.ts` : sons (réutiliser ceux du quiz : vote = clic, résultats = fanfare courte).
12. `apps/web/src/i18n.ts` : textes `tw.*` (modèle : bloc `tb`).
13. `apps/web/src/dev/mock.ts` (+ `mock.test.ts`) : maquettes `/dev` pour l'écran de vote et le Top 3.
14. SFD (Claude Doc `cbf6851e-…`, rev 115) : section du nouveau jeu (à faire en dernier).

## 4. Modèle de données (module pur)

```ts
type Mode = "kids" | "normal" | "spicy";
interface WhoConfig { mode?: Mode; voteSeconds?: number /* 0 = sans limite */; allowSkip?: boolean; selfQuestions?: string[] /* tests */ }
interface WhoState {
  phase: "vote" | "results" | "done";
  mode: Mode; voteSeconds: number; allowSkip: boolean;
  players: string[];                    // ids ; vote possible vers eux
  index: number;                        // numéro de la question (0…)
  question: string;
  used: string[];                       // questions déjà posées (anti-répétition)
  votes: Record<string, string>;        // votant → candidat (serveur seulement)
  skips: string[];                      // joueurs ayant demandé à passer
  startedAt: number; endsAt: number;
  top: { rank: number; playerId: string; votes: number }[];   // rempli à la révélation
  voters: number;                       // nb de votants (pour « 5/7 »)
  finished: boolean;
}
```

Minuteurs : `v{n}` fin du vote, `r{n}` fin des résultats (→ question suivante). Événements joueur : `vote {target}`, `skip` ; hôte : `skip` (clôt le vote), `next`, `end`, `skipquestion`.

Vue par rôle : **jamais** `votes` ni l'identité des votants ; le joueur voit seulement `iVoted`. Le Top 3 n'apparaît qu'en phase `results`.

## 5. Plan d'exécution (ordre)

1. Questions + générateur + tests de contenu.
2. Module pur `whoismost` + tests (vote, anti-soi, un vote, clôture, égalités, anti-répétition, vue anonyme, reprise).
3. Enregistrement serveur + tests serveur (`apps/server/src/*.test.ts` : une partie jouée bout en bout via WebSocket).
4. Vue web + assistants de lancement + menu hôte + sons + i18n.
5. Mock `/dev`, captures d'écran (téléphone 390×844, grand écran 1920×1080), correction des débordements.
6. Docker rebuild, essai réel à 3 joueurs, SFD.

## 6. Suivi (cocher au fur et à mesure)

- [x] Spec lue, décisions de conception posées, carte d'intégration écrite (ce document)
- [x] 1. Questions Kids / Normal / Spicy (JSON `content/questions/*.json`, importées directement : pas de générateur) + test de contenu (dans `whoismost.test.ts`)
- [x] 2. Module pur `@canape/game-whoismost` + 17 tests (verts)
- [x] 3. Enregistrement serveur (`server.ts`, dépendances ; pas de liste blanche des jeux : `rooms.ts` accepte tout id enregistré)
- [~] 4. Vue web : `pages/WhoIsMostView.tsx` écrit (téléphone, grand écran, `WhoSetup`, `WhoHostControls`, `whoStatus`), textes `tw` dans `i18n.ts` ; `GameView.tsx`, libellé du jeu, barre d'état et contrôles hôte (`room-ui.tsx` l.584/610) BRANCHÉS ; RESTE sons
- [ ] 5. (NON FAIT : sans cela le jeu n'est pas lançable depuis l'UI) Assistants de lancement (`room-ui.tsx`, `PhoneHost.tsx`, `display.tsx`, `Room.tsx`)
- [ ] 6. Mock `/dev` + captures téléphone / grand écran regardées
- [ ] 7. Docker rebuild + essai réel
- [ ] 8. SFD mis à jour

### Journal
- Session 1 : spec + carte d'intégration, questions (52 kids / 61 normal / 61 spicy), module pur + tests, enregistrement serveur, vue web écrite (tsc propre).
  - Choix : questions importées en JSON directement (`resolveJsonModule`), pas de générateur.
  - Piège évité : `openQuestion` consomme `ctx.random` ; ne jamais l'appeler deux fois pour un même changement d'état (helper `replace`).
  - Reste (ordre) : assistants de lancement (`room-ui.tsx` `HostWizard` l.257 et `WideWizard` l.380 : ajouter la tuile du jeu + étape « Mode » avec `WhoSetup`/`useWhoOptions`, envoyer `options` dans `host.start`), statut distanciel `room-ui.tsx` l.647, `PhoneHost.tsx` (tuiles l.236, lancement l.258), `Room.tsx` (`HostSheet`), mock `/dev`, captures, Docker.
