# Jeux à implémenter (idées en réserve)

Idées de petits jeux pour Canapé Club (parties de 3 à 8 minutes, 3 à 12 joueurs, sans matériel, téléphone comme manette). Proposées par un audit du 30/12/2026 ; effort estimé d'après le code existant (non vérifié par un prototype). Le score de soirée est commun : un jeu renvoie des points bruts (classement) ou expose `winners()` (camps), le noyau convertit (voir `packages/core/src/evening.ts`).

Coût d'ajout d'un jeu : un module `packages/games/<id>/` (état pur, contenu JSON, test), une entrée dans `GAMES` (`apps/web/src/ds/form.tsx`), une vue `apps/web/src/pages/<Id>View.tsx` (télé + téléphone), l'enregistrement côté serveur, un bot dans `apps/server/src/bots.ts`.

## En cours / prochain

| Jeu | Type | Effort | État |
|---|---|---|---|
| **Vrai ou Cul** | classement | S | maquette interactive faite (artefact « Vrai ou Cul : maquette interactive »), pas de code |

**Vrai ou Cul** : question oui/non gênante, vote secret, on marque en votant comme la majorité (ou la minorité, selon le tour). Télé : barres OUI/NON ; case « votes publics » comme dans Qui est le plus…. ~150 questions (Enfants / Normal / Piquant). Presque un clone du vote de `whoismost`. Risque : égalités à 3 joueurs (prévoir 4 minimum ou un départage).

## Autres idées (à faire plus tard)

**Faux Ami** (bluff, classement, M) : on invente la fausse fin la plus crédible d'un fait incroyable (« En Finlande, il est illégal de… »). Fausses fins mélangées avec la vraie, chacun vote pour la vraie. +2 par joueur piégé, +3 si on trouve la vraie. ~150 faits. Réutilise saisie et vote d'Use Your Words ; interdire de voter pour sa propre fin ; filtrer les fins trop proches de la vérité.

**Menteur Menteur** (déduction, camps, M) : une question perso (« Ta pire honte ? »), tout le monde répond en secret, sauf un menteur qui improvise. La télé lit les réponses anonymes, on vote pour le démasquer. Gagnants : le menteur s'il n'est pas démasqué, sinon les honnêtes. ~100 questions. Réutilise Undercover (rôles secrets, vote, révélation). Risque : réponses faciles à deviner entre amis.

**Top Chrono** (réflexe, classement, S) : s'arrêter pile à un chrono caché (7,00 s). 5 manches, le plus proche gagne. Aucun contenu à écrire. Risque : latence réseau différente selon les téléphones (tolérance ± 100 ms, égalités).

**Face-à-Face** (duel, classement, S) : deux joueurs tirés au sort répondent à une provocation (« Qui est le plus radin ? ») en 5 s, le groupe vote pour la meilleure réponse ; format tournoi. ~100 provocations. Réutilise la saisie courte et le vote d'Use Your Words. Risque : joueur absent remplacé par le suivant.

**Dos au Mur** (mots interdits, classement, M) : faire deviner un mot sans dire 3 mots tabous, 60 s par joueur ; le téléphone du descripteur montre le mot, la télé ne le montre jamais ; le groupe juge la triche. ~300 mots.

**Le Procès** (rôles, camps, M) : un accusé tiré au sort doit justifier un « crime » absurde ; un complice secret le défend ; débat oral de 60 s puis vote coupable / innocent. ~80 accusations. Réutilise SecretCard et le vote d'Undercover. Fonctionne mal à 3–4 joueurs.

**Le Dessin Raté** (création, classement, L) : dessiner un mot au doigt, les autres devinent. Non recommandé : demande un canvas tactile et le transport de traits, absents de l'architecture actuelle.

## Ordre conseillé

1. Vrai ou Cul (valide le chemin « ajouter un jeu » de bout en bout).
2. Faux Ami (le plus fort en fous rires).
3. Menteur Menteur (second jeu de camps, rentabilise le barème camps).
Alternative sans contenu à écrire : Top Chrono.
