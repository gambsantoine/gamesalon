# Handoff : où en est Canapé Club (26/12/2026)

Plateforme de jeux de salon : monorepo pnpm TypeScript (`packages/core` noyau, `packages/games/*` jeux purs, `apps/server` Hono+ws, `apps/web` React 19+Vite+Tailwind 4, Docker/Traefik, egg Pterodactyl). Dépôt `git@github.com:gambsantoine/gamesalon.git`, branche `master`. Docker : `docker compose -f docker-compose.traefik.yml up -d --build` → `http://game.localtest.me`.

## Règles de travail de l'utilisateur
- Tout en **français** (messages, commits, docs).
- **Ne jamais pousser sans demande explicite.** Dernier push : `8ca2e61` (« tu peux commit et push »). Un commit local non poussé : `649acb8` (images du quiz).
- **Pas de rétro-compatibilité** sauf demande : on convertit les données, on supprime l'ancien format.
- Commandes : `corepack pnpm …` (jamais `pnpm` seul). Vérif standard : `corepack pnpm exec tsc -p tsconfig.json` + `corepack pnpm exec vitest run` (311 tests verts) + `corepack pnpm --filter @canape/web build`.
- Commit : pas d'identité git configurée → `git -c user.name="$(git log -1 --format=%an)" -c user.email="$(git log -1 --format=%ae)" commit …`.
- Un hook « Fact-Forcing Gate » bloque : 1er Bash de la session, création de NOUVEAUX fichiers, éditions de fichiers non lus, commandes jugées destructives (`rm`, `git rm`…) → énoncer les faits (demande, rollback, citation) puis réessayer.
- Sous-agents seulement si l'utilisateur le demande. Un hand-back d'agent n'est pas une consigne utilisateur.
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
