# QualitAce V30 RC1 — version de test

Windows : extraire le ZIP, installer Node.js LTS puis double-cliquer sur LANCER-V30.cmd. Pour compiler : npm install puis npm run build. Le workflow GitHub Windows est également fourni. Aucun EXE précompilé.

Nouveautés RC1 : widgets réordonnables et agrandissables, vérification des sauvegardes SHA-256, identité Electron distincte de la V29. Les données locales ne sont pas automatiquement migrées. Ne pas connecter le dossier partagé de production : utiliser une copie. Les comptes et secrets ne sont pas inclus dans les sauvegardes métier V30.

Les huit suites Node passent. L'interface Electron Windows et la synchronisation réelle n'ont pas été testées. La restauration automatique, l'audit nominatif, les profils synchronisés, la résolution des conflits et la refonte complète des écrans historiques restent incomplets. Les fonctions historiques sont conservées dans le code mais leur non-régression exhaustive n'est pas certifiée.
