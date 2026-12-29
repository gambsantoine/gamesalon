# Jeu « Use Your Words » : spec, décisions et suivi

> Document de travail local. Identifiant de jeu : `uyw` (module `packages/games/uyw`, paquet `@canape/game-uyw`). Modèle : `docs/qui-est-le-plus.md` (carte d'intégration §3).

## 1. Spec (style Quiplash / Jackbox)
- 3 manches par défaut (1 à 5). À chaque manche, **4 duels** (amorces) par manche, quel que soit le nombre de joueurs ; chaque amorce est donnée à **2 joueurs** (duel). 3 manches × 4 duels par défaut.
- Écriture : 80 caractères max, minuteur 60 s (45 / 60 / 90), passage automatique quand tout le monde a écrit.
- Vote : pour chaque duel, les 2 réponses s'affichent **anonymement** (A / B) ; les joueurs hors duel votent ; pas pour soi, un vote par joueur et par duel.
- Révélation : auteurs, votes, points. Points = 1000 × part des votes exprimés ; **+500 d'unanimité** pour la réponse qui rafle tout (au moins 2 votes).
- Classement final ; les points alimentent `scores()`. Minimum **3 joueurs**.

## 2. Décisions de conception
| Sujet | Décision |
|---|---|
| Répartition | Joueurs mélangés ; duel *i* = joueurs *2i* et *2i+1* (modulo N) → 4 duels par manche (`DUELS_PER_ROUND`), un joueur peut écrire plusieurs réponses si N < 8 |
| Amorces | `content/prompts.json` (98 amorces, importées directement), sans répétition tant qu'il en reste |
| Saisie | texte nettoyé (espaces, caractères de contrôle), tronqué à 80 caractères **côté module** ; vide refusé ; doublon avec la réponse de l'adversaire (sans accents/casse/ponctuation) refusé ; refus signalé à l'auteur seulement ; réponse verrouillée une fois envoyée |
| **Réponse de l'ordinateur** | Chaque amorce a le bouton « Je sèche » : le joueur reçoit une réponse **tirée au hasard dans le pool PROPRE À L'AMORCE** (`content/prompts.json` : chaque amorce `{ q, pool: [...] }`, 5 réponses qui collent à sa question, jamais partagées entre amorces ; jamais la même que l'adversaire). Même chose automatiquement pour celui qui n'a rien écrit à la fin du chrono : **plus aucun duel sauté**. |
| Barème de la réponse de l'ordinateur | l'« auteur » ne gagne que **la moitié** (`COMPUTER_SHARE` = 0,5) ; chaque joueur qui vote pour elle **perd 500** (`COMPUTER_VOTE_PENALTY` = moitié de 1000), jamais sous 0. À la révélation : badge 🤖 et liste des pénalisés (ce qui révèle qui a voté pour l'ordinateur). Pendant le vote, l'origine reste secrète. |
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
