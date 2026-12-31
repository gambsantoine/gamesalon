# Voix du narrateur de Loup-Garou (à produire avec Gemini)

La télé lit chaque phrase du narrateur **une fois** quand elle apparaît. Si un fichier audio existe, il est joué ; sinon la synthèse vocale du navigateur prend le relais (voix plus robotique). Il y a **27 phrases**, toutes publiques (aucun secret, aucun pseudo de joueur : les noms ne peuvent pas être pré-enregistrés).

## 1. Où mettre les fichiers
- Dossier : `apps/web/src/ww/voice/`
- Nom : exactement celui de la colonne « Fichier » (ex. `wake-seer.mp3`). Formats acceptés : `.mp3`, `.ogg`, `.wav` (le nom sans extension doit correspondre).
- Rien d'autre à faire : le site embarque tout fichier présent au prochain démarrage (`pnpm dev` recharge tout seul). Une phrase sans fichier reste lue par la synthèse du navigateur.
- Les fichiers n'ont pas besoin d'être complets : tu peux en ajouter petit à petit.

## 2. Réglages Gemini (Google AI Studio → « Generate speech » / TTS)
- Modèle : le modèle TTS Gemini le plus récent (Flash pour tester, Pro pour la version finale).
- Mode : **un seul locuteur**. Langue : français.
- **Même voix et même consigne de style pour les 27 phrases** (cohérence), phrase par phrase (un fichier par phrase).
- Voix suggérées (essaie 2 ou 3 sur la phrase n° 2) : *Charon* (grave, informatif), *Algenib* (rauque), *Gacrux* (mûre), *Orus* (ferme). Prends la plus grave et la plus posée.

### Consigne de style à coller AVANT chaque phrase
```
Tu es le narrateur d'un conte sombre au coin du feu, dans un village hanté par des loups-garous.
Voix grave, lente et posée, légèrement rauque, mystérieuse et captivante. Articule bien.
Fais de courtes pauses aux virgules et aux points de suspension. Pas de rire, pas de bruit de bouche.
Phrases de nuit (« la nuit tombe », « se réveille ») : murmurées, inquiétantes, plus lentes.
Phrases de jour (« le jour se lève », « le village débat », « vote ») : plus claires et plus énergiques.
Phrases de victoire : solennelles, avec un peu plus de relief.
Dis exactement le texte suivant, sans rien ajouter :
```
Puis colle le texte de la colonne « Texte à faire dire » (il peut être un peu plus riche que le texte affiché).

## 3. Traitement après génération (Audacity, gratuit)
1. Ouvre le WAV de Gemini (24 kHz, mono).
2. Coupe le silence au début et à la fin (garde ≈ 0,2 s à la fin).
3. Effet **Filtre passe-haut** 80 Hz (enlève le grondement), puis **Égaliseur** : léger +2 dB vers 150 Hz (plus de grave) et −2 dB vers 6 kHz.
4. Effet **Réverbération** légère : taille de la pièce ≈ 30 %, délai 10 ms, durée de réverbération ≈ 1,2 s, mixage humide ≈ 12 % (la voix « résonne » sans devenir floue). Pour les phrases de nuit, tu peux monter à ≈ 18 %.
5. **Normaliser** (ou Loudness Normalization) à **−16 LUFS** (ou crête à −1 dB) pour que toutes les phrases aient le même volume.
6. Exporte en **MP3 mono 96–128 kbps** (≈ 20–40 Ko par phrase) avec le nom exact du tableau.
Applique la **même chaîne d'effets à tous les fichiers** (Audacity : « Outils → Chaînes de macros »).

## 4. Phrases à produire
| # | Fichier (dans `apps/web/src/ww/voice/`) | Texte à faire dire par Gemini | Texte affiché à l'écran |
|---|---|---|---|
| 1 | `deal.mp3` | Regardez votre carte. Pas un mot, pas un regard : ce soir, tout le monde ment. | Découvrez votre carte, sans la montrer à personne. |
| 2 | `night.mp3` | La nuit tombe sur le village. Fermez les yeux… et priez pour revoir le soleil. | La nuit tombe : le village s'endort. |
| 3 | `wake-heir.mp3` | L'Héritier ouvre les yeux. Il lorgne déjà l'héritage de quelqu'un… qui sera sa victime ? | L'Héritier se réveille et désigne son testateur. |
| 4 | `wake-cupid.mp3` | Cupidon sort son arc. Deux cœurs vont battre à l'unisson… jusqu'à la tombe. | Cupidon se réveille et lie deux amoureux. |
| 5 | `wake-sick-rat.mp3` | Le Rat Malade se réveille, éternue, et sème ses microbes dans le noir. | Le Rat Malade se réveille et contamine. |
| 6 | `wake-tricky-dwarf.mp3` | Le Nain Tracassin se réveille, tout sourire. Il a une devinette, et gare à qui se trompe. | Le Nain Tracassin se réveille et tente une devinette. |
| 7 | `wake-guard.mp3` | Le Garde se réveille et plante son bouclier devant une porte. Ce soir, personne n'entre. | Le Garde se réveille et protège un joueur. |
| 8 | `wake-seer.mp3` | La Voyante se réveille. Sa boule de cristal brille : un seul visage n'aura plus de secret. | La Voyante se réveille et observe un joueur. |
| 9 | `wake-pyromancer.mp3` | Le Pyromancien se réveille et frotte ses allumettes. Une odeur de poudre flotte sur le village. | Le Pyromancien se réveille. |
| 10 | `wake-wolves.mp3` | Les loups-garous se réveillent. Les crocs sortent, les yeux brillent… et le menu est affiché. | Les loups se réveillent et choisissent leur victime. |
| 11 | `wake-witch.mp3` | La Sorcière se réveille et touille son chaudron. Une potion pour sauver… ou une pour achever. | La Sorcière se réveille et décide de ses potions. |
| 12 | `wake-white-wolf.mp3` | Le Loup Blanc se réveille. Pas d'amis, pas de meute : il a faim, et il mange seul. | Le Loup Blanc se réveille. |
| 13 | `wake-necromancer.mp3` | Le Nécromancien se réveille. Les morts ont des choses à dire… et lui seul sait tendre l'oreille. | Le Nécromancien se réveille et écoute les morts. |
| 14 | `dawn.mp3` | Le soleil se lève. Ouvrez les yeux, et comptez vos voisins… il en manque peut-être un. | Le jour se lève sur le village. |
| 15 | `day.mp3` | Le village a la parole. Accusez, défendez-vous, mentez bien : un loup rôde parmi vous. | Le village débat : qui est un loup ? |
| 16 | `mayor.mp3` | Le village choisit son Maire. Un bon chef, ça se mérite… et ça tranche quand ça chauffe. | Le village élit son Maire. |
| 17 | `vote.mp3` | Assez parlé ! Pointez du doigt. Quelqu'un va quitter ce village, et pas par la porte. | Il est temps de voter. |
| 18 | `hunter.mp3` | Le Chasseur s'effondre, mais son fusil n'a pas dit son dernier mot. Il épaule… et il tire. | Le Chasseur tire une dernière fois. |
| 19 | `mayorSuccessor.mp3` | Le Maire tombe. Avant de partir, il doit désigner celui qui portera l'écharpe. | Le Maire désigne son successeur. |
| 20 | `end-village.mp3` | Victoire du village ! Les loups sont démasqués, et cette nuit, on dort enfin tranquille. | Le village a gagné ! |
| 21 | `end-wolves.mp3` | Les loups ont gagné. Le village est silencieux… trop silencieux. Plus personne pour hurler. | Les loups ont gagné ! |
| 22 | `end-white-wolf.mp3` | Le Loup Blanc a tout dévoré, la meute comme le village. Il règne seul sur les ruines. | Le Loup Blanc a gagné, seul ! |
| 23 | `end-lovers.mp3` | Les amoureux ont gagné ! Contre tous les loups, l'amour a eu le dernier mot. | Les amoureux ont gagné ! |
| 24 | `end-mercenary.mp3` | Le Mercenaire a gagné. Contrat rempli, il tend la main et empoche sa prime. | Le Mercenaire a gagné ! |
| 25 | `end-tricky-dwarf.mp3` | Le Nain Tracassin a gagné. Il rigole, il ricane : il n'a laissé personne debout. | Le Nain Tracassin a gagné ! |
| 26 | `end-sick-rat.mp3` | Le Rat Malade a gagné. Tout le village tousse, et c'est lui qui a gagné la partie. | Le Rat Malade a gagné ! |
| 27 | `end-none.mp3` | Personne n'a gagné. Même les loups ont fini par se dévorer entre eux. | Personne n'a gagné. |
| 28 | `sleep-heir.mp3` | L'Héritier se rendort, le sourire en coin. | L'Héritier se rendort. |
| 29 | `sleep-cupid.mp3` | Cupidon range son arc et se rendort. | Cupidon se rendort. |
| 30 | `sleep-sick-rat.mp3` | Le Rat Malade se rendort, toujours en train de renifler. | Le Rat Malade se rendort. |
| 31 | `sleep-tricky-dwarf.mp3` | Le Nain Tracassin se rendort en ricanant. | Le Nain Tracassin se rendort. |
| 32 | `sleep-guard.mp3` | Le Garde baisse son bouclier et se rendort. | Le Garde se rendort. |
| 33 | `sleep-seer.mp3` | La Voyante éteint sa boule de cristal et se rendort. | La Voyante se rendort. |
| 34 | `sleep-pyromancer.mp3` | Le Pyromancien souffle ses allumettes et se rendort. | Le Pyromancien se rendort. |
| 35 | `sleep-wolves.mp3` | Les loups-garous se rendorment, repus… ou pas. | Les loups se rendorment. |
| 36 | `sleep-witch.mp3` | La Sorcière couvre son chaudron et se rendort. | La Sorcière se rendort. |
| 37 | `sleep-white-wolf.mp3` | Le Loup Blanc se rendort, seul dans son coin. | Le Loup Blanc se rendort. |
| 38 | `sleep-necromancer.mp3` | Le Nécromancien se rendort, les morts se taisent. | Le Nécromancien se rendort. |

Les textes de la colonne « Texte à faire dire » peuvent être modifiés librement tant qu'ils ne contiennent **aucun nom de joueur ni information secrète** ; le nom du fichier ne change pas.

## 5. Ensuite (optionnel)
- Variantes : tu peux enregistrer plusieurs prises, mais seul le fichier au nom exact est joué (une variante au hasard viendra plus tard si tu en veux).
- La musique d'ambiance et les effets restent synthétisés par le site (réglage « Musique » de l'assistant) ; la voix baisse automatiquement la musique pendant qu'elle parle.
