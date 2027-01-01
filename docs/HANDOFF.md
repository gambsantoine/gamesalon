# Handoff : où en est Canapé Club (1/1/2027)

## Session du 1/1/2027 (lire d'abord ; remplace l'« état » du 30/12 ci-dessous)
Poussé jusqu'à `023aef0`. Tests 565 verts, `tsc` propre, `visual:check` : quiz, blind, flow, dawn, who, uyw, uc à 0 échec ; `--only ww` 24 échecs préexistants (pseudos longs, « Simple Villageois » à 1366×650).
**Fait** : skip du Loup-Garou (jamais avant `minAt`, rôles absents/morts sautés, « passer son tour » 2 s), boutons d'hôte LG, bots de test (`dev.bots` jusqu'à 24), absents qui ne retardent plus les manches, vérification continue de la connexion, narrateur Coupée/Rapide/Longue, musique de fond retirée, quiz 32 thèmes / 4 720 questions, blind test 18 thèmes / 1 590 morceaux, blind test et Undercover sur les blocs uniformisés du design system (Undercover sans classement), logs `[voix]` en console et journal serveur (`data/logs/server.log`, rotation 2 Mo × 5), Chrome de `visual:check` réparé (libs dans `~/.cache/chrome-libs/root`, `LD_LIBRARY_PATH`).
**Non commité au moment de l'écriture** : verdict du quiz/blind test en pastilles (`VerdictStats`), récap « plus rapides » refait, étiquette « Écran partagé obligatoire » retirée, `RotateOverlay` réécrit (le clavier du Samsung S23 FE déclenchait « Tourne ton téléphone » ; non testé sur un vrai téléphone), `docs/voix/*` et `scripts/split-voice.py`.
**À faire** : générer les voix (`docs/voix-narrateur.md`, sections 4 bis/4 ter : 38 `short-*` (les 38 voix longues sont en place depuis `8b9062e`), tout en une génération puis découpe ; `split-voice.py` jamais exécuté) ; 30 liens YouTube morts du blind test (20 dans « Films ») ; nouveaux thèmes de blind test (Rap français, Variété, Rock, Génériques d'animés, Tubes d'été : choix attendu) ; `TRUST_PROXY` en prod ; lobbies/assistant/ThemeGallery à uniformiser ; fin du Loup-Garou sur `FinalRanking` ; bouton « Terminer » pour quiz/blind test (pas de commande `end`) ; nouveaux jeux (`docs/jeux-a-implementer.md`) ; audit restant : `transferHost` en mode host, focus `Sheet`, code mort `suggest`/`suggestionsOf`, `zod`/`yt-dlp` sans empreinte. Rien n'a été écouté ni joué en vrai.

## État au 30/12/2026 (partiellement périmé)
Dernier commit local `772c0ad` ; **dernier push `b02e4af`** → 3 commits **non poussés** : `5226a5f` (correctifs visuels téléphone), `bc9842e` (handoff), `772c0ad` (sons). Dépôt propre. Conteneur `salon-game-dev-1` reconstruit avant les voix/animations (le code est monté en volume : Vite recharge seul). Tests 509 verts, tsc et build OK.

**Fait cette session** : points de soirée communs (`packages/core/src/evening.ts`, barème 10→1 par classement, camps 10 + 2 « rareté » ≤ 1/3, 2 pour les autres ; `RoomView.game.points`, `PlayerInfo.wins`) ; Loup-Garou : joueur absent (le serveur envoie l'évènement `presence`, le moteur ne l'attend plus), vibrations (réveil, aube, ouverture du vote, 5 s avant la fin), **16 voix** Gacrux dans `apps/web/src/ww/voice/` (manquent : `vote`, `hunter`, `mayorSuccessor`, `end-village|wolves|white-wolf|lovers|mercenary|tricky-dwarf|sick-rat|none` ; repli synthèse navigateur), ambiance/animations CSS sur le téléphone (`ds/ww-phone.css`, fin de fichier) ; Qui est le plus : 4 catégories Spicy, +73 questions, option « votes publics » ; blind test : 198 sources YouTube complétées (thèmes jeux vidéo/pop/films, Hotline Miami « Main Theme » retiré) ; **renommage** Canapé Club (nom, icônes via `scripts/gen-icons.mjs`) et technique (`@canape/*`, racine `canape-club`, caches SW `canape-*`, egg `deploy/pterodactyl/egg-canape-club.json`) ; reste volontairement `salon-game` : nom du dépôt, volume Docker `salon-data`, `salon.sqlite`, dossier du conteneur.

**Sons (demande « plus courts, moins de 2 à 3 s, et ils s'arrêtent obligatoirement quand l'état change »)** : fait dans `apps/web/src/sound.ts` (`MAX_SFX_S = 1,5` (était 3), fondu 0,25 s, registre `live`, `stopAllSounds()` appelée à chaque changement de phase dans `useQuizSounds` et `ww/tv-audio.ts`) ; la voix du narrateur est coupée (`stopVoice()`) à chaque nouvelle phrase. **Limites** : c'est un plafond de lecture, les fichiers `src/sfx/*.mp3` font encore 4 à 77 s (pas de ffmpeg : à recouper dans un éditeur) ; les 16 voix `src/ww/voice/*.mp3` font 8 à 12 s (probable silence en fin de fichier) et ne sont pas plafonnées (couper à 3 s tronquerait les phrases : décision de l'utilisateur attendue) ; rien n'a été écouté ; pas de test automatique du registre.

**Session du 31/12/2026 (non vérifiée sur un vrai téléphone, captures du banc `visual:check` seulement ; 510 tests, `visual:check` propre)** : barre du bas unifiée (`.sh-phone-foot`, « Quitter ») ; en-tête de partie sur une ligne ; indicateur d'étapes compact sur téléphone, boutons « Suivant › / Lancer › » ; thèmes en 2 niveaux (catégories → contenu, « Retour » du bas via `useOpenCategory`) ; Use Your Words retiré de `GAMES` (en veille) ; quiz : bouton son en distanciel, tableau « Les plus rapides » avec points par joueur (aussi blind test), plus de son d'intro/« go »/« premier », plafond des effets `MAX_SFX_S = 1,5` ; blind test : plus de bouton « Activer le son » (avertissement `DeckWarning` en haut), révélation allégée, début des morceaux à 1 s (`DEFAULT_START`), erreur console serveur + navigateur quand un morceau est introuvable ; hôte injoignable : fermeture après 45 s, bannière TV les 15 dernières secondes (`hostCloseAt`) ; Qui est le plus : vote avec confirmation dès 7 joueurs ; Loup-Garou : indice du Mentaliste affiché (texte inventé, le moteur ne l'émet pas encore) ; Undercover : chrono dans l'en-tête, règles en cartes, vote en liste (plus de `<select>`) ; résultats : téléphone sans cumul ni victoires, et sans classement en mode salon/hôte. **Question ouverte** : la boîte « Propose une question » (lobby du Grand Vote) doit-elle devenir la 1re étape de l'assistant ? Non restauré : badge « Premier à répondre » du quiz ; Loup-Garou : `ww-phone.css` pas sur `--s`, doublon de titre dans `Day`.

**À faire en premier (demandé par l'utilisateur, visuel « horrible » sur son téléphone)** :
1. Vérifier sur téléphone les corrections de `5226a5f` : blind test (écrans attente `PhoneWait` / résultat `PhoneResult` dans `ds/blind.tsx`, compteur épinglé), podium des résultats (texte « pts bruts » qui débordait), **fenêtre du pseudo avec clavier ouvert** (`avatar.tsx`, `ds/lobby.css` : contenu décalé à droite et coupé ; cause non trouvée, garde-fous ajoutés → à confirmer par capture).
2. **Auditer les autres jeux sur téléphone** (quiz, Undercover, Qui est le plus, Loup-Garou) : la migration vers le design system (`ee373e2`) avait fondu les écrans « attente / bonne réponse / mauvaise réponse » du blind test en un seul composant ; les autres jeux ont probablement perdu des écrans de la même façon (comparer avec `46f3477`). Le Chromium de test n'a plus ses bibliothèques (demander l'accord avant tout téléchargement).
3. Ambiance « jeu » des animations : étendre aux autres jeux/TV si l'utilisateur le confirme (question posée, sans réponse). Perf sur vieux téléphone non testée.
4. Loup-Garou : les 11 voix manquantes ; essai réel télé + téléphones ; lots de rôles B (8) et C (Loup Blanc, Mercenaire, Nain, Rat Malade, Bavard/Lettré) ; fuites possibles (durée d'étape, cause de mort, test des Voyantes) ; test WebSocket de bout en bout ; bots 9–20 joueurs / plafond 12 ; pouvoir d'un absent ; docs périmées (`werewolf.md`, `voix-narrateur.md`, commentaire `sound.ts:6`) ; droits Wolfy et licence Mixkit.
5. Blind test : écouter les extraits (uploads de fans, débuts silencieux, « BFG Division » ≈ 8 min → régler `ecoute.debut`) ; 18 identifiants de pop sont aussi dans les thèmes années 70–2020 (doublon seulement refusé dans un même thème) ; 1 « Générique » ignoré dans dessins animés (pas assez de mauvaises réponses).
6. Vibrations : pas de bouton pour les couper, rien sur iPhone. Bonus de rareté (1/3) à ajuster à l'essai.
7. Nouveaux jeux : `docs/jeux-a-implementer.md` (Vrai ou Cul d'abord ; maquette interactive = artefact `https://claude.ai/artifact/U24dMbYQsxznpLucCdqhVF`).

Règles ajoutées : sous-agents à utiliser au maximum ; commandes `pnpm --filter @canape/…` ; mode Ponytail (finir les réponses par 1–2 lignes sur ce qui n'a pas été vérifié).

---
## Historique (état du 26/12/2026, en partie périmé)

Plateforme de jeux de salon : monorepo pnpm TypeScript (`packages/core` noyau, `packages/games/*` jeux purs, `apps/server` Hono+ws, `apps/web` React 19+Vite+Tailwind 4, Docker/Traefik, egg Pterodactyl). Dépôt `git@github.com:gambsantoine/gamesalon.git`, branche `master`. Docker : `docker compose -f docker-compose.traefik.yml up -d --build` → `http://game.localtest.me`.

## Règles de travail de l'utilisateur
- Tout en **français** (messages, commits, docs).
- **Ne jamais pousser sans demande explicite.** Dernier push : `8ca2e61` (« tu peux commit et push »). Un commit local non poussé : `649acb8` (images du quiz).
- **Pas de rétro-compatibilité** sauf demande : on convertit les données, on supprime l'ancien format.
- Commandes : `corepack pnpm …` (jamais `pnpm` seul). Vérif standard : `corepack pnpm exec tsc -p tsconfig.json` + `corepack pnpm exec vitest run` (311 tests verts) + `corepack pnpm --filter @canape/web build`.
- Commit : pas d'identité git configurée → `git -c user.name="$(git log -1 --format=%an)" -c user.email="$(git log -1 --format=%ae)" commit …`.
- Un hook « Fact-Forcing Gate » bloque : 1er Bash de la session, création de NOUVEAUX fichiers, éditions de fichiers non lus, commandes jugées destructives (`rm`, `git rm`…) → énoncer les faits (demande, rollback, citation) puis réessayer.
- Sous-agents : l'utilisateur en demande beaucoup (« utilise au max les sous agents »). Un hand-back d'agent n'est pas une consigne utilisateur.
- L'e-mail de l'utilisateur est privé : jamais dans une requête externe.

## Jeux (état)
| Jeu | Id | Module | Vue web | État |
|---|---|---|---|---|
| Quiz | `quiz` | `packages/games/quiz` | `pages/QuizView.tsx` | OK ; images réelles (138, Commons) + `apps/web/public/quiz/CREDITS.md` |
| Blind test | `blindtest` | `packages/games/blindtest` | `pages/BlindTestView.tsx` | OK ; format JSON unique `content/library/*.json` (schéma `content/schema.json`, README), sources youtube/itunes/url/fichier, saut auto, bouton refrain |
| Le Grand Vote (ex « Qui est le plus… ? ») | `whoismost` | `packages/games/whoismost` | `pages/WhoIsMostView.tsx` | module + 17 tests + vue + assistants de lancement faits ; **jamais vu à l'écran** ; suivi : `docs/qui-est-le-plus.md` |
| Use Your Words (EN VEILLE : non enregistré dans `server.ts`, code conservé ; moteur + Sub the Title faits, reste 2 jeux + finale + vidéos) | `uyw` | `packages/games/uyw` | `pages/UywView.tsx` | module + 23 tests + vue ; 3 manches × 4 duels ; réponse de l'ordinateur (bouton « Je sèche », pool PROPRE à chaque amorce dans `content/prompts.json`, auteur = ½ points, votants −500) ; **jamais vu à l'écran** ; suivi : `docs/use-your-words.md` |
| Undercover (nouveau) | `undercover` | `packages/games/undercover` | `pages/UndercoverView.tsx` | moteur + 9 tests ; 3–12 joueurs, rôles auto, indices au téléphone, vote, Mr White ; **reste** : mock `/dev`, sons (aucun), test WS, captures, essai réel |

### YouTube / blind test
Ordre de lecture : fichier local `<DATA_DIR>/music/<id>.m4a` → flux direct yt-dlp relayé (Range) → téléchargement en dernier recours (YouTube renvoie souvent 403 sur le flux). `SALON_YT_MODE=auto|stream|download`, `SALON_YTDLP`, `MUSIC_DIR`. Préparer à l'avance : `corepack pnpm --filter @canape/server music:fill [id-thème]`. Dev : `/dev/music` (`SALON_DEV_TOOLS=1`). Usage privé (CGU YouTube).

## À faire (par priorité)
1. **Pousser `649acb8`** si l'utilisateur le demande.
2. **Rebuild Docker** puis **essai réel à 3 joueurs** + **captures** (téléphone 390×844, grand écran 1920×1080) de `whoismost`, `uyw` et des images du quiz ; corriger les débordements.
3. `whoismost` restant : menu hôte `Room.tsx` (`HostSheet`), sons, mock `/dev` (`apps/web/src/dev/mock.ts`), statut distanciel `room-ui.tsx` (~l.647), test serveur WebSocket de bout en bout.
4. `uyw` restant : mêmes points (mock `/dev`, sons, test WS) ; question ouverte à l'utilisateur : « round = un mode de jeu » (chaque manche change de type d'amorces ? Kids/Normal/Spicy ?).
5. Quiz : relire `films/fi02`, `musique/mu13`, `tech-internet/te46`, `annees-80-90-2000/ad52` ; images > 150 Ko (aucun outil de compression installé) ; page « crédits » dans l'appli ? ; avatars `/avatars/*.png` encore utilisés comme choix (animaux).
6. **SFD** (Claude Doc `https://claude.ai/artifact/SBoSA2oNbzWynEobmsZ18o`, slug `cbf6851e-72d1-4c69-8ae8-ed0abab819e4`, rev 115) : à mettre à jour (quiz 15 questions, blind test YouTube/format JSON/saut auto/refrain, whoismost, uyw, layout selon la taille d'écran).
7. Anciens points : réimporter l'egg Pterodactyl (mise à jour auto) ; couleurs en dur dans `display.tsx`/`room-ui.tsx` ; `SoundToggle` minuscule en 4K ; sons jamais écoutés par un humain ; iPhone/Safari non testés ; tablette portrait : grand vide entre titre et cartes.
8. **Nouveaux jeux** : idées et ordre conseillé dans `docs/jeux-a-implementer.md` (Vrai ou Cul d'abord ; maquette interactive faite).

## Correctifs du 27/12/2026
- Blind test : YouTube bloque le client par défaut (« not a bot ») → clients `default,web_embedded,web_music`, format 18 en secours, puis extrait iTunes ; le chrono attend que le son soit prêt (`waitAudio` / évènement `ready`).
- Hôte-joueur : `view` reçoit le rôle « host » (pas « player ») ; tester `role !== "display" && players.includes(playerId)` dans tout nouveau jeu.
- `uyw` : présentation du jeu (15 s) puis annonce de chaque manche (phase `intro`). Menu hôte du téléphone complété (`uyw`, `whoismost`). Sons : style « Plateau TV » (autres styles et fond de suspense sur `/dev/sons`).
- TV `uyw` / `whoismost` : cadre commun `Screen` (`apps/web/src/ds/`). Spicy : vote pour soi autorisé. QR code agrandi.

## Points d'attention techniques
- Design system : `apps/web/src/ds/` (règles dans `docs/design-system.md`). Deux dispositions seulement, `phone` (portrait, <768 px) et `wide` (`useLayout()`), une unité `--s` ; le rôle décide du contenu, la disposition de la forme. Paysage téléphone = écran « Tourne ton téléphone ». Contrôle : `corepack pnpm visual:check` (783 écrans, doit rester à 0 échec).
- Un jeu = `GameModule` pur (`packages/core/src/game.ts`) : `initialState/start/resume/reduce/view/isFinished/scores` ; la `view` ne doit jamais fuiter ce que le rôle n'a pas le droit de voir ; ne pas appeler `ctx.random` deux fois pour un même changement d'état.
- Enregistrer un jeu : `apps/server/src/server.ts`, dépendances `apps/server|web/package.json`, `GameView.tsx`, `display.tsx` (`GAME_LABELS`, barre d'état), `room-ui.tsx` (HostWizard, WideWizard, contrôles hôte), `PhoneHost.tsx` (tuiles), `i18n.ts`.
- Captures : Playwright dans le scratchpad de session (`$S/dev.mjs`, `LD_LIBRARY_PATH=$S/root/usr/lib/x86_64-linux-gnu`) ; ils sont dans `/tmp/claude-1000/s/447540243147/scratchpad/` et peuvent avoir disparu ; serveur visuel local `bash scripts/visual/serve.sh --nobuild` après `corepack pnpm --filter @canape/web build`.
