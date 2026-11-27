# QualitAce V30 — Inventaire de référence V29

## Périmètre observé dans l'archive fournie

- Application Windows basée sur Electron.
- Interface principale dans `app/index.html`.
- Processus principal dans `main.js`.
- Préchargement sécurisé dans `preload.js`.
- Moteur Tetris palettes indépendant dans `app/truck-game.js`.
- Tests automatisés dans `tests/`.
- Stockage JSON par clé, dans le répertoire local ou le répertoire partagé configuré.
- Partage OneDrive / SharePoint par dossier.
- Comptes et rôles (`admin` / `reader`) conservés dans le stockage de l'application.
- Clé API Dashdoc conservée localement dans `secrets.json`, avec `safeStorage` lorsqu'il est disponible.
- Intégrations Dashdoc, Google Maps, géocodage et export XLSX de l'annuaire.

## Fichiers d'exécution à préserver pendant la phase de préparation

- `main.js`
- `preload.js`
- `app/index.html`
- `app/truck-game.js`
- `package.json`
- `tests/*`
- `build/*`

Aucun de ces fichiers n'a été déplacé ou remplacé lors de la préparation V30.

## Tests de référence

La commande `npm test` a été exécutée dans la copie de travail le 26 novembre 2026.
Résultat : les cinq suites historiques ont réussi.

Voir `V30-BASELINE-TESTS.md`.

## Points de vigilance identifiés dans le code

1. Le stockage du renderer utilise des appels IPC synchrones (`sendSync`) pour reproduire l'API `localStorage`. Une migration vers une API asynchrone devra être progressive et compatible.
2. Le dossier partagé est choisi par poste ; le chemin est stocké dans la configuration locale.
3. Les données applicatives sont redirigées vers le dossier partagé lorsque celui-ci est activé.
4. Les copies de conflits OneDrive sont déjà repérées selon un motif de nom de fichier, mais cela ne constitue pas à lui seul une résolution de conflits.
5. Les comptes et rôles sont stockés dans les données de l'application ; leur partage doit être conservé et leur concurrence sécurisée.
6. La clé Dashdoc est conservée dans le stockage local du poste, indépendamment du dossier partagé.
7. Le processus principal vérifie l'origine `file://` pour plusieurs canaux IPC. Les contrôles devront être renforcés par validation stricte des paramètres et des opérations autorisées.

## Limites de l'audit initial

Les tests automatisés couvrent les scénarios explicitement présents dans le dépôt. Ils ne valident pas à eux seuls :
- une synchronisation réelle sur plusieurs postes OneDrive / SharePoint ;
- les accès à un compte Dashdoc de production ;
- les comportements Windows sur différentes configurations ;
- toutes les interactions manuelles de l'interface ;
- la restauration d'un jeu de données métier réel.

Ces validations devront être effectuées avec une copie anonymisée des données avant mise en production.
