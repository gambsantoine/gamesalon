# Jeu « Use Your Words » : spec, décisions et suivi

> Document de travail local. Identifiant de jeu : `uyw` (module `packages/games/uyw`, paquet `@salon/game-uyw`). Modèle : `docs/qui-est-le-plus.md` (carte d'intégration §3).

## 1. Spec (style Quiplash / Jackbox)
- 3 manches par défaut (1 à 5). À chaque manche, chaque joueur reçoit **2 amorces** drôles à compléter ; chaque amorce est donnée à **2 joueurs** (duel).
- Écriture : 80 caractères max, minuteur 60 s (45 / 60 / 90), passage automatique quand tout le monde a écrit.
- Vote : pour chaque duel, les 2 réponses s'affichent **anonymement** (A / B) ; les joueurs hors duel votent ; pas pour soi, un vote par joueur et par duel.
- Révélation : auteurs, votes, points. Points = 1000 × part des votes exprimés ; **+500 d'unanimité** pour la réponse qui rafle tout (au moins 2 votes).
- Classement final ; les points alimentent `scores()`. Minimum **3 joueurs**.

## 2. Décisions de conception
| Sujet | Décision |
|---|---|
| Répartition | Joueurs mélangés en anneau : duel *i* = joueur *i* contre joueur *i+1* → chacun écrit exactement 2 réponses, 1 duel par joueur et par amorce, N duels par manche |
| Amorces | `content/prompts.json` (98 amorces, importées directement), sans répétition tant qu'il en reste |
| Saisie | texte nettoyé (espaces, caractères de contrôle), tronqué à 80 caractères **côté module** ; vide refusé ; doublon avec la réponse de l'adversaire (sans accents/casse/ponctuation) refusé ; refus signalé à l'auteur seulement ; réponse verrouillée une fois envoyée |
| Duel incomplet (une réponse manquante à la fin du chrono) | exclu du vote, aucun point (simple) |
| Vote | 20 s par duel, clos dès que tous les votants ont voté ; révélation 7 s puis duel suivant (l'hôte peut passer) ; vote transmis par position (0/1), jamais par identité |
| Points | part des votes exprimés ; sans vote → 0 ; égalité → points partagés ; pas de multiplicateur par manche |
| Anti-fuite | pendant l'écriture un joueur ne voit que ses amorces/réponses ; pendant le vote aucun auteur ni vote individuel (écran/hôte : qui a voté seulement) ; auteurs et décompte seulement en phase `reveal` |
| Anti-triche serveur | `prompts` (banque alternative de test) retiré des options client dans `sanitizeOptions` (`apps/server/src/app.ts`) ; durées/manches hors liste ignorées par le module |
| Fin | après la dernière manche, `finished` → classement ; l'hôte peut « Terminer » à tout moment |

## 3. Intégration (fait)
- `packages/games/uyw` (module + `uyw.test.ts`), enregistré dans `apps/server/src/server.ts`, dépendance dans `apps/server` et `apps/web`.
- Web : `pages/UywView.tsx` (téléphone, grand écran, `UywSetup`/`useUywOptions`, `UywHostControls`, `uywStatus`), `GameView.tsx`, `display.tsx` (`GAME_LABELS`, barre d'état), `room-ui.tsx` (`HostWizard`, `WideWizard`, contrôles hôte, statut compact), `PhoneHost.tsx` (tuile activée + réglages), `i18n.ts` (bloc `tu`). Entrées « bientôt » retirées.
- Événements : joueur `answer {duel, text}`, `vote {choice: 0|1}` ; hôte `skip` (ferme l'écriture / clôt le vote / passe la révélation), `end`.
- Minuteurs : `w{manche}`, `v{manche}.{duel}`, `r{manche}.{duel}` ; `resume` les réarme selon la phase.

## 4. Suivi
- [x] Spec, décisions, banque d'amorces (98)
- [x] Module pur + tests (saisie, doublons, longueur, anti-fuite, vote, points, unanimité, manches, reprise des minuteurs)
- [x] Enregistrement serveur + filtrage de l'option `prompts`
- [x] Vue web (téléphone + écran principal), réglages, contrôles hôte, i18n
- [x] `tsc` propre, `vitest` vert, build web OK
- [ ] Essai réel à 3+ joueurs (navigateurs), captures téléphone 390×844 / écran 1920×1080, correction de débordements éventuels
- [ ] Maquettes `/dev` (`apps/web/src/dev/mock.ts`), sons (réutiliser clic/fanfare du quiz), test serveur bout en bout par WebSocket
- [ ] Docker rebuild, SFD

## 5. Journal
- Session 1 : tout le socle ci-dessus. Non vérifié visuellement (pas d'essai navigateur).
