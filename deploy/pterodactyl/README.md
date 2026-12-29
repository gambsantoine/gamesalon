# Egg Pterodactyl — Canapé Club

`egg-canape-club.json` fait tourner Canapé Club (site, API et WebSockets) dans **un seul processus Node**, sur l'IP et le port de l'allocation du serveur (`SERVER_PORT`).

## Installer
1. Panneau admin → **Nests** → **Import Egg** → choisir `egg-canape-club.json`.
2. Créer un serveur avec cet egg et une allocation `IP:port`.
3. `Dépôt Git` pointe par défaut sur `https://github.com/gambsantoine/gamesalon.git` (branche `master`) : rien à renseigner. Pour un fork privé, change l'adresse. Tu peux aussi envoyer les fichiers du projet dans `/home/container` avant l'installation.
4. Lancer. Le serveur est prêt quand la console affiche `canape-club server on :<port>`.

## Notes
- Aucun proxy n'est nécessaire : le site est servi directement sur `http://IP:port`. Pour un nom de domaine en HTTPS, place un proxy devant (Traefik, Nginx) et mets `TRUST_PROXY` à `1`.
- Les WebSockets passent par le même port (`/ws`). Un proxy doit donc les laisser passer.
- Si l'hôte est injoignable plus de 30 s, la room est fermée.
- Les données (rooms, appareils) sont dans `/home/container/data` : sauvegarde ce dossier.
- **Mise à jour automatique** : avec la variable `AUTO_UPDATE` = `1` (défaut), chaque démarrage fait un `git pull`. S'il y a du nouveau code, les dépendances sont réinstallées et le site recompilé (1 à 2 min), sinon le démarrage est immédiat. Si la mise à jour échoue (réseau, fichiers modifiés à la main), le serveur démarre quand même avec la version actuelle ; les messages `[update]` sont dans la console. Mets `AUTO_UPDATE` à `0` pour figer la version. La mise à jour est aussi faite par le serveur lui-même (`apps/server/src/selfupdate.ts`) : sous Pterodactyl elle est active par défaut, même avec l'ancien egg et sans réimport ; il suffit d'une première réinstallation pour récupérer ce code.
- Une réinstallation (Settings → Reinstall Server) met aussi le code à jour sans toucher aux données.
- Après une modification de l'egg lui-même (variables, commande de démarrage), il faut le **réimporter** dans l'admin du panel.
- Nécessite Node ≥ 22 (SQLite intégré) : l'image `yolks:nodejs_22` convient.
- Le blind test appelle l'API iTunes depuis le serveur : l'accès sortant vers internet doit être autorisé.
