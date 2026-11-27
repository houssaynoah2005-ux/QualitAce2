# QualitAce V30 — Résultat des tests de référence

Commande exécutée depuis la copie de travail :

```bash
npm test
```

Résultat : **5 suites historiques réussies sur 5**.

1. `tests/test-dashdoc-parser.js` — extraction Dashdoc depuis une fixture HTML.
2. `tests/test-dashdoc-wiring.js` — chaîne IPC, retours structurés et branchements interface.
3. `tests/test-dashdoc-write.js` — écriture des données du tableur.
4. `tests/test-palette-shortcuts.js` — raccourcis et gestion des palettes.
5. `tests/test-truck-engine.js` — moteur Tetris palettes, règles, scores et simulations.

Les tests ont été exécutés avec Node.js directement ; les dépendances Electron ne sont pas nécessaires à cette commande de test.

Ces résultats constituent une référence de non-régression, pas une certification complète de l'application en production.
