# QualitAce V30 — Architecture cible

## Décisions validées

- Interface claire par défaut.
- Refonte radicale de l'expérience utilisateur.
- Personnalisation graphique avancée : couleurs, tailles, arrondis, densité et disposition.
- Windows comme plateforme cible de la première livraison.
- Comptes et profils partagés via le mécanisme de données partagé existant, renforcé pour les conflits.
- Conservation de toutes les fonctions métier et de toutes les données V29.

## Principes non négociables

1. Ne pas remplacer la V29 en place : développer dans une branche V30 distincte.
2. Garder Electron et le cloisonnement des processus.
3. Conserver `contextIsolation: true`, `nodeIntegration: false` et le sandbox.
4. Ne pas exposer Node.js au renderer.
5. Préserver les identifiants et formats de données historiques.
6. Introduire des migrations versionnées, réversibles et testées sur copie.
7. Toute nouvelle écriture sensible doit être validée dans le processus principal.
8. Ne jamais écraser silencieusement une version plus récente d'un fichier partagé.
9. Conserver un mode de compatibilité jusqu'à validation des modules migrés.

## Couches proposées

- `core/` : navigation, état, événements, permissions, validation, journalisation.
- `components/` : barre latérale, barre supérieure, tableaux, fenêtres, graphiques, notifications.
- `modules/` : domaines métier isolés.
- `services/` : stockage, synchronisation, import, sauvegarde, audit, recherche.
- `styles/` : variables visuelles, thèmes, composants, mise en page.
- `tests/` : tests unitaires, intégration, migration et non-régression.

## Modules métier à préserver / intégrer

- Dashboard et pilotage
- Fournisseurs et clients
- Annuaire et contacts
- Analyses
- Tarifs et lignes
- Imports et traitement Dashdoc
- Tableur
- Dashdoc et Google Maps
- Géocodage
- Mini-jeu géographique
- Tetris palettes
- Comptes, rôles et paramètres

## Nouveaux modules validés

- Centre de notifications
- Audit / historique des modifications
- Sauvegardes et restauration
- Assistant d'importation
- Dashboards configurables
- Recherche universelle
- Contrôle qualité des données
- Profils et personnalisation avancée

## Structure préparatoire

Les nouveaux répertoires sont créés sous `app/v30/`. Le code V29 reste à sa place et demeure le point de comparaison jusqu'à ce que chaque module V30 soit testé et accepté.
