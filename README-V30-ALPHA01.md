# QualitAce V30 Alpha 01
Première intégration du socle graphique : thème clair, sombre ou historique, couleur, taille, arrondis, largeur du menu, densité. Préférences locales par identifiant, aperçu et annulation. Bouton Recherche relié à la palette V29. Aucun changement de stockage métier ni des comptes. Les préférences ne sont pas encore synchronisées entre postes. Le mode historique conserve la palette V29 mais les réglages de dimensions V30 restent actifs.

## Test sur une copie
Installer Node.js, ouvrir ce dossier, exécuter `npm install`, `npm test`, `node tests/test-v30-appearance.js`, puis `npm start`. Pour compiler Windows : `npm run build`. Ne pas connecter le dossier partagé de production pendant les essais. L'identité Electron historique est conservée : utiliser un compte Windows de test ou un environnement isolé pour éviter de réutiliser les données locales existantes.

## Vérifications
Cinq suites V29 et un test unitaire V30 réussis. Pas de validation visuelle Electron ni de compilation Windows effectuée. Les huit nouveaux modules ne sont pas encore implémentés. Le seul fichier historique modifié est app/index.html (trois références aux nouveaux fichiers). Les autres fichiers historiques sont identiques au manifeste.
