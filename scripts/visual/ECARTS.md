# Écarts maquette ↔ rendu réel

Relevé fait en **regardant** chaque paire `sbs/<Scénario>_<L>x<H>.png` (maquette à gauche, rendu à droite), état du code au 23/12/2026 (règle `useWide` : large = ≥768 px de large ET ≥421 px de haut).
Images : `/tmp/claude-1000/s/447540243147/scratchpad/{ref,live,sbs,diff}/`. Gravité : **BLOQUANT** (fonction inutilisable) · **GRAVE** (écran visiblement cassé ou différent) · **MOYEN** · **MINEUR**.
À ignorer (artefacts du banc) : réactions en « tofu » (pas de police emoji dans ce Chromium), avatars (visages placeholders dans les maquettes vs vrais avatars), code de room / QR / question / pseudos (Alice, Bastien… au lieu de Alice, Bob…), 8 joueurs au lieu de 5-6, adresse `127.0.0.1:port` au lieu de `game.localtest.me`.

## 0. Règle d'affichage (taille d'appareil, pas mode de la room)
| Cas | Résultat | Verdict |
|---|---|---|
| Joueur **salon sur ordinateur** (1440×900) : lobby, question, révélation (`SalonPc*`) | affichage grand écran type Host (bandeau code+QR, grille de joueurs, barre du bas, 4 grandes tuiles) | **OK** : bonne règle |
| Hôte-joueur salon sur ordinateur (`SalonPcAdminLobby`) | grand écran + barre du bas avec cadenas / exclure / réactions / power / « Choisir un jeu » | OK |
| **Distanciel sur ordinateur** (`DistPc*`) | grand écran : question puis révélation avec ✓ et votes par option | OK |
| **Distanciel sur téléphone** (`DistPhone*`) : lobby, question | affichage Tel* : question + 4 tuiles + chrono, lisible | OK |
| **Distanciel sur téléphone, après le chrono** (`DistPhoneReveal`) | écran « Raté / 0,0 s / 1er à répondre / **La bonne réponse est sur l'écran principal.** » | **BLOQUANT** : en distanciel il n'y a pas d'écran principal ; ni la question ni la bonne réponse ni les votes ne sont visibles. Même écran pour `TelBonne`/`TelFausse` : le texte « écran principal » n'est valable qu'en salon (la maquette dit « La réponse s'affiche sur l'écran à la fin du chrono », idem faux en distanciel). |
| Distanciel téléphone, fin de partie (`DistPhoneResultats`) | tableau complet (rang, bonnes, partie, total) avec message « l'hôte ramène tout le monde au lobby » | OK (pas de planche Tel de résultats : à concevoir) |

## 1. TV — 1280×720
**TvAssociation** (écart ≈15 %)
- MOYEN : bloc texte+code remonté de ~35 px et plus gros (titre 76 px, pavés de code ~84×116 contre ~83×115 : ok) ; une ligne « Le code est renouvelé automatiquement toutes les 10 minutes. » en plus (absente de la maquette) ; QR réel plus grand (≈320 px vs ≈290 px) et dense (damier placeholder en maquette). Rond rose et disque violet identiques.
**TvLobby** (≈10 %) : très proche. MINEUR : bandeau code/QR plus grand (≈+10 % en hauteur : 105 px vs 80 px) ; pastille de mode « Salon » au lieu de « Host ». Grille des joueurs : tuiles ~10 px plus basses.
**TvChoixJeu** (≈13 %)
- GRAVE : la fenêtre « Choisis le jeu » est posée **sur le lobby encore visible** (QR, avatars et barre du bas apparaissent derrière, à 20 % d'opacité) ; la maquette a un fond uni sombre.
- GRAVE : tuile **Quiz sans anneau citron ni pastille ✓** (aucun jeu n'apparaît sélectionné alors que c'est la sélection de l'hôte).
- MOYEN : « Use Your Words · bientôt » en 2 lignes et tuile **atténuée/teintée** (opacité 50 %) au lieu du cyan plein de la maquette ; la maquette l'affiche cliquable/active.
**TvChoixQuiz** (≈16 %)
- **GRAVE** : grille de thèmes cassée : **2 tuiles par rangée au lieu de 5**, tuiles **tronquées** (« Tous les thèmes » → « Tous les / thème… », « Cinéma et… », « Géograph/ie »), hauteur de tuile ≈ 62 px au lieu de 84 px, rangées en colonne unique avec 70 % de vide à droite, catégorie « Autres » inexistante dans la maquette. Contenu coupé par le bas (scroll caché).
- GRAVE : pastille ✓ chevauche le texte de la tuile (« Sciences »).
- MOYEN : contenu différent (maquette : Culture générale, Cinéma et séries, Musique, Sport, Mélange / Histoire… / Sciences, Espace, Nature, Corps humain, Technologie ; réel : « Tous les thèmes », « Cinéma et musique », Géographie, Sciences, Animaux, Animés…) : seuls 4-5 thèmes ont une catégorie, les 17 autres tombent dans « Autres ».
**TvChoixBt** (≈15 %) : **GRAVE** : la maquette est une fiche « Blind test » (disque vinyle, 3 stats 30 s / 1er / +100, choix « À la voix / À l'écrit », bouton Sélectionner) ; le réel affiche la même grille de thèmes cassée (3 tuiles tronquées, « internatio/nale »), 70 % de la fenêtre vide. Choix voix/écrit absent.
**TvJeu** (≈7 %) : très bon. MINEUR : **formes (▲◆●■) à la place des lettres A–D** des maquettes ; le titre est 1-2 px plus bas ; pas de compteur de réponses sur la TV.
**TvLecture / TvReveal / TvRecap** (pas de planche dédiée) : révélation = tuiles atténuées + ✓ + compteur dans pastille ronde, cohérent avec Host ; OK.
**TvResultats** (≈10 %)
- MOYEN : colonne « Bonnes » en plus ; 8 lignes au lieu de 5 (lignes ≈ 8 px plus basses : 64 vs 72 px) ; en-têtes de colonne plus petits (11 px) ; pastille « Salon ».
- MINEUR : scores énormes identiques (998) car les bots répondent tous à 0 s (artefact). Podium : bonne mise en page, même couleurs.
**TvBtEcoute** (≈36 %) : **GRAVE** : la maquette (disque vinyle 300 px à gauche, « Trouve l'artiste ou le titre », « Extrait 4/15 », égaliseur multicolore en bas, « Personne n'a encore trouvé » + avatars, chrono carré) est remplacée par un écran de quiz : « Quel est ce morceau ? », égaliseur citron au centre, bouton « Activer le son », 4 tuiles de réponses. Nom de thème absent. Chrono rond au lieu de carré.
**TvBtReveal** (≈36 %) : **GRAVE** : maquette = pochette 300 px, « Trouvé ! », « C'était… », titre géant, artiste · année, classement des trouveurs (+100/+50), barre « Extrait suivant dans 5 s » + bouton « Voir les scores ». Réel = pochette 120 px, titre 36 px, puis **les 4 tuiles de quiz avec votes** ; pas de classement, pas de bouton.

## 2. Host (ordinateur) — 1440×900 (et 1920×1080)
**HostLobby** (≈15 %) : proche. MOYEN : **noms tronqués** (« Basti… ») car 4 colonnes de ~280 px ; la maquette n'a pas de troncature (5 colonnes, tuiles plus étroites, polices plus petites). Bouton supplémentaire « exclure » (icône personne-moins) dans la barre du bas, absent de la maquette. Bandeau code+QR ≈ 15 % plus grand.
**HostChoixJeu** (≈11 %)
- GRAVE : **sélection par défaut = « Démo buzz »** (premier jeu du serveur) au lieu de Quiz ; bouton « Lancer Démo buzz › » au lieu de « Sélectionner Quiz » : un clic suffit à lancer la démo.
- GRAVE : ordre et nombre de tuiles différents (Démo, Quiz, Blind test puis UYW sur une 2ᵉ ligne ; maquette : Quiz, UYW, Blind test sur **une** ligne) ; modale plus large (800 vs 700 px de large dans le sbs) et plus haute ; texte du Blind test différent.
- MOYEN : étapes « 1 Jeu » seule (pas de « 2 Réglages »). UYW « · bientôt » sur 2 lignes.
**HostChoixQuiz** (≈14 %)
- **GRAVE** : même grille cassée que la TV : 2 tuiles par rangée, hauteur 64 px, tuiles tronquées, **seul le thème « Sciences » visible**, le reste est caché dans le scroll ; pas de lien « Voir tout › » ; thème sélectionné « Tous les thèmes » (✓ sur le texte) au lieu de « Cinéma et séries ».
**HostReglages** (≈12 %) : **GRAVE** : **les deux curseurs « Nombre de questions » et « Temps par question (5 à 30 s) » sont absents** (la maquette en a deux avec valeurs 6 / 20 s). Reste le résumé du thème (le chiffre « 1679 questions » est cohérent avec le thème « tous »).
**HostLecture** (≈20 %) : MOYEN : l'encart image n'existe pas (rendu seulement s'il y a une image : OK) ; la barre du bas porte 2 boutons de plus (« Revenir au lobby », exclure, power) que la maquette (un seul : « Afficher les options »). Chrono blanc 5 identique.
**HostQuestion** (≈43 %, surtout contenu aléatoire) : mise en page identique (titre, 4 tuiles, chrono rond). MINEUR : formes au lieu de lettres ; barre du bas chargée (Revenir au lobby, exclure, power en plus). Avec une question vrai/faux : 2 tuiles pleine largeur (OK).
**HostReveal** (≈39 %) : très proche (✓, anneau blanc, compteurs). MINEUR : compteur dans une pastille ronde 36 px au lieu d'une pastille oblongue ; ✓ à droite du nom au lieu d'à côté du texte ; même excès de boutons en barre du bas.
**HostResultats** (≈6 %) : très proche. MOYEN : colonne « Bonnes » ajoutée, 8 lignes (rangées −8 px), bouton « exclure » en trop avant « Clôturer la room ».
**HostCloture** (≈6 %) : très proche (même modale). MINEUR : apostrophe droite `'` au lieu de `’`.
**1920×1080 (tous Host*)** : **MOYEN** : le réel **zoome tout** (≈×1,33 : bandeau, tuiles, modale 835 px vs 700 px dans la maquette Fhd) alors que les planches *Fhd gardent des tailles proches du 1440 (plus de marge noire). Ex. `HostChoixQuiz_1920x1080`, `HostLobby_1920x1080` (5 colonnes de joueurs au lieu de 3 dans la maquette).

## 3. Accueil / Entrée — 1440×900 et 1920×1080
**Main** (≈26 % / 20 % Fhd) : **GRAVE** : titre en **une ligne** « Canapé Club » (≈130 px) au lieu de deux lignes « Salon / Game » ; illustration **trop grande et rognée à droite** (disque violet coupé par le bord ; maquette : disque 450 px entièrement visible, 4 avatars dedans), pastille « K7M2Q » et cercle rose tronqués ; bloc texte décalé à droite (x=200 au lieu de x=64). Bouton « Comment ça marche ↓ » en plus ; note « Cet appareil est reconnu… » absente. En 1920 la mise en page n'est pas la même que la planche Fhd (titre toujours une ligne, illustration encore plus rognée).
**Play** (≈10 % / 7 %) : MOYEN : en-tête (« Canapé Club » + pastille profil) **recentré dans un conteneur** (x≈210 / x≈2330 au lieu des bords x=40 / x=1230) ; bloc principal ≈ 20 px plus haut ; texte d'aide sous le champ code (« Saisis ou colle le code… ») absent de la maquette ; carte lime : bouton plus court ; pied de page légal long (2 lignes) à la place de la note courte. Cartes : mêmes couleurs et arrondis.
**PlayMode** (maquette HostMode, ≈5 % / 3 %) : très proche.

## 4. Téléphone — 402×874 (et 360×780)
**TelLobby** (≈31 % / 25 %) : bon. MOYEN : **8 joueurs ne tiennent pas** (maquette : 6) donc la grille défile derrière la barre d'emojis ; tuile ≈ 164 px de haut vs 150 px ; cadenas à côté du pseudo (en haut) absent ; lien « Quitter la room » repoussé hors écran (en bas du défilement) ; 8 réactions au lieu de 6 dans la barre (pas de défilement horizontal : maquette en a 8 aussi en lobby : OK). Avatar de l'en-tête sans anneau lime.
**TelHote** (≈15 %) : bon. MINEUR : pastille « Connecté » au lieu de « TV connectée » ; « 8 dans la room » ; bouton « Inviter » (à la place de « Invite ») ; phrase d'aide « Touche un joueur pour l'exclure. » en plus ; zone d'actions du bas : bouton « Choisir un jeu » 52 px au lieu de 56 px, barre d'emojis ≈ 14 px plus haute.
**TelChoixJeu** (≈27 %) : bon. MOYEN : UYW atténuée avec « · bientôt » dans le titre (maquette : cyan plein, sans « bientôt ») ; mise en page (4 cartes, bouton Sélectionner) conforme ; pas de bordure supérieure pleine largeur au même endroit (−12 px).
**TelChoixQuiz** (≈46 % / 43 %) : **MOYEN/GRAVE** : **une seule tuile par catégorie** (Cinéma et musique, Géographie, Sciences) alors que la maquette en montre 2-3 par rangée avec défilement horizontal ; thèmes manquants (Culture générale, Histoire, Espace, Mélange…) rejetés dans « Autres » ; sélection par défaut « Mélange » ; une ligne d'aide « Le quiz démarre dès que tu valides. » en plus ; filtres (puces) OK.
**TelJeu** (≈54 % ; question vrai/faux donc non comparable en contenu) : structure fidèle (avatar, pastille Room, chrono « 12 s », barre, « Question n/N », titre, tuiles). MINEUR : **formes (▲◆●■) au lieu des lettres A–D** ; avatar avec anneau lime plus épais ; tuiles : texte 18 px au lieu de 20 px ; pas d'espace sous la barre.
**TelAttente** (≈11 %) : **MOYEN** : contenu différent : réel = « Réponse envoyée / En attente des autres joueurs… 1/8 » **avec chrono et barre en en-tête** ; maquette = sablier 160 px, « Aucune action pour le moment / Attends la prochaine question. », **sans chrono**. Sablier du réel ≈ 100 px (au lieu de 160).
**TelBonne** (≈8 %) : très proche. MINEUR : badge **rose « Premier à répondre »** au lieu du badge lime « First » ; texte d'aide différent (« La bonne réponse est sur l'écran principal. ») ; coche et titre 6 px plus bas.
**TelFausse** (≈5 %) : très proche ; texte d'aide idem (voir §0 pour la gravité en distanciel).
**TelBonneHote** (≈13 %) : affiche l'écran du joueur après réponse ; proche.
**360×780 (S25)** : mêmes constats ; MOYEN : la tuile d'avatar du lobby à 360 px est plus haute (≈160 px vs 142 px) ; en jeu la zone de réponses est plus petite (3,5 tuiles visibles) car l'en-tête et la barre d'emojis prennent 30 px de plus.
**TelBtEcoute** (maquette TelBtVoix 390×844) : **GRAVE** : pas d'écran « À la voix / À l'écrit » (micro, transcription) ; le téléphone affiche 4 choix de quiz.

## 5. Les 15 écarts les plus graves (ordre de gravité)
1. **BLOQUANT** — Distanciel sur téléphone : après le chrono, « La bonne réponse est sur l'écran principal » alors qu'il n'y en a pas ; question, bonne réponse et votes invisibles (`DistPhoneReveal`, `TelBonne/TelFausse`).
2. **GRAVE** — Grille de thèmes cassée sur TV et Host (`TvChoixQuiz`, `HostChoixQuiz`, `TvChoixBt`) : 2 tuiles par rangée, textes tronqués, seule 1 rangée visible, ✓ sur le texte.
3. **GRAVE** — Host/TV : sélection par défaut = « Démo buzz » avec bouton « Lancer Démo buzz › » (risque de lancer la démo) ; ordre et mise en page des tuiles de jeu différents (`HostChoixJeu`, `TvChoixJeu` : pas d'anneau ni ✓ sur Quiz).
4. **GRAVE** — Blind test TV écoute/révélation : écrans de quiz au lieu des planches (vinyle, « Trouve l'artiste ou le titre », classement des trouveurs, « Voir les scores ») (`TvBtEcoute`, `TvBtReveal`).
5. **GRAVE** — Blind test : choix « À la voix / À l'écrit » et fiche « Blind test » (`TvChoixBt`, `HostChoixPlaylist`) absents ; téléphone : pas d'écran de réponse vocale/écrite (`TelBtEcoute`).
6. **GRAVE** — `HostReglages` : les deux curseurs (nombre de questions, temps par question) sont absents.
7. **GRAVE** — Accueil `/` : titre sur une ligne, illustration trop grande et rognée à droite, bloc texte décalé, pas de note « appareil reconnu » (`Main` 1440 et 1920).
8. **GRAVE** — Fenêtres de choix TV posées sur le lobby encore visible (fond semi-transparent) au lieu d'un fond uni (`TvChoixJeu`, `TvChoixQuiz`, `TvChoixBt`).
9. **MOYEN** — 1920×1080 : toute l'interface Host/Accueil est zoomée ≈×1,33 par rapport aux planches *Fhd (modales, bandeau, tuiles).
10. **MOYEN** — Noms de joueurs tronqués (« Ali… », « Basti… ») dans le lobby grand écran dès 8 joueurs (`HostLobby`, `DistPcLobby`, `SalonPcLobby`).
11. **MOYEN** — Téléphone, thèmes du quiz : une seule tuile par catégorie, 17 thèmes dans « Autres », défaut « Mélange » (`TelChoixQuiz`), données de catégories incomplètes.
12. **MOYEN** — Barre du bas Host chargée : « Revenir au lobby », exclure, power en plus du bouton principal sur Lecture/Question/Révélation (`HostLecture/Question/Reveal`).
13. **MOYEN** — `TelAttente` : écran « Réponse envoyée 1/8 » avec chrono, au lieu du sablier sans chrono de la maquette.
14. **MOYEN** — Résultats (TV et Host) : colonne « Bonnes » ajoutée, lignes plus basses (8 lignes dans 450 px), en-têtes plus petits.
15. **MINEUR (mais partout)** — Formes ▲◆●■ à la place des lettres A–D sur toutes les tuiles de réponse (TvJeu, HostQuestion, TelJeu) ; pastille « Premier à répondre » rose au lieu de « First » lime ; `TelLobby` : cadenas du profil et 8e joueur qui défile.

## 6. Revue grands écrans du 25/12/2026 (TV, Host, Play/Link ordinateur) — corrigé / reste
Vu sur capture : TV 1280×720, 1024×768, 1920×1080, 2560×1440, 3840×2160 ; Host 1440×900, 1366×768, 1024×768, 1920×1080 ; Main/Play 1440×900, 1920×1080, 1024×768 ; matrice `/dev/screen` (13 scénarios × normal/long/max × tv 3 tailles + host/distance 1440×900) sans débordement.
**Corrigé** : (a) minuteur de résultat du blind test sur TV : la barre avait une largeur nulle (parent en shrink-to-fit) → largeur propre `min(560u, 100%)` ; (b) bouton « Touchez pour activer le son » : collé en haut (top-1, 44 px), police jusqu’à 2,6 rem en 4K, et le libellé central du blind test (thème / « Extrait n/15 ») descendu pour ne plus être masqué ; (c) tuiles de thèmes : texte avec marge droite et police réduite (plus de mot coupé « Gastronomi/e »), césure auto ; (d) résultats TV/Host : colonnes de chiffres dimensionnées sur le plus long nombre (scores à 5-6 chiffres, plus de « +817109982 » collé), chiffres tabulaires, hauteur de ligne estimée plus juste (la 8ᵉ ligne n’est plus rognée à 1920) ; (e) questions longues : titre réduit par palier de longueur + 4 lignes max, image plafonnée à 20 %, texte des choix réduit par palier (14/24/36/60 car.) ; icône de tuile et pastille de votes plafonnées à la hauteur de la tuile (6 choix en 4K) ; (f) 2 choix = deux grandes tuiles côte à côte, 3 choix = 2 + 1 pleine largeur ; (g) bandeau code+QR ×0,86 à partir de 1600 px (planche Fhd) et pastilles joueurs à pleine échelle de la maquette ; (h) récap des vitesses : estimation de hauteur de ligne corrigée (plus de lignes rognées haut/bas).
**Reste** : pastille de mode = « Salon »/« Host » selon la room (voulu) ; fiche « Démo buzz » masquée sur TvChoixJeu (UYW pleine largeur) ; TvChoixBt n’a pas le choix voix/écrit (aucune saisie vocale côté jeu) ; pastille son (SoundToggle, QuizView) reste petite en 4K ; l’illustration de la planche Main a des avatars différents (réels vs placeholders, voulu) ; note « Cet appareil est reconnu… » absente de Main à 1024×768 (Landing/CSS lp-foot).
