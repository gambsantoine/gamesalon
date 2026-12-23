# Egg Pterodactyl — Salon Game

`egg-salon-game.json` fait tourner Salon Game (site, API et WebSockets) dans **un seul processus Node**, sur l'IP et le port de l'allocation du serveur (`SERVER_PORT`).

## Installer
1. Panneau admin → **Nests** → **Import Egg** → choisir `egg-salon-game.json`.
2. Créer un serveur avec cet egg et une allocation `IP:port`.
3. `Dépôt Git` pointe par défaut sur `https://github.com/gambsantoine/gamesalon.git` (branche `master`) : rien à renseigner. Pour un fork privé, change l'adresse et ajoute un `Jeton d'accès Git`. Tu peux aussi envoyer les fichiers du projet dans `/home/container` avant l'installation.
4. Lancer. Le serveur est prêt quand la console affiche `salon-game server on :<port>`.

## Notes
- Aucun proxy n'est nécessaire : le site est servi directement sur `http://IP:port`. Pour un nom de domaine en HTTPS, place un proxy devant (Traefik, Nginx) et mets `TRUST_PROXY` à `1`.
- Les WebSockets passent par le même port (`/ws`). Un proxy doit donc les laisser passer.
- Les données (rooms, appareils) sont dans `/home/container/data` : sauvegarde ce dossier.
- Une réinstallation met le code à jour (`git pull`) sans toucher aux données.
- Nécessite Node ≥ 22 (SQLite intégré) : l'image `yolks:nodejs_22` convient.
- Le blind test appelle l'API iTunes depuis le serveur : l'accès sortant vers internet doit être autorisé.
