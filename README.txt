Fichiers modifiés pour le mini navigateur Dashdoc intégré.
Remplace index.html, main.js, preload.js dans ton projet QualitAce.

--- v29 : Tetris palettes refait de zéro ---
Nouveau fichier : app/truck-game.js (remplace app/tetris-core.js, supprimé).
index.html : ancien jeu retiré, bouton « Mini-jeux > Tetris palettes » branché sur le nouveau.

Règles : on charge la remorque depuis le quai (portes, à GAUCHE) vers la cabine (à DROITE).
Chaque colis glisse vers la droite ; on choisit sa voie, on le pivote, on l'envoie.
Une colonne complète (toute la largeur remplie) est livrée : points + place libérée.
Si un colis dépasse encore des portes quand il se pose : « Camion plein », fin de partie.

Touches : ↑ ↓ voie · → avancer vite · ← ou E pivoter · A pivoter à l'envers · Espace envoi direct
          C réserve · P ou Échap pause.
Modes : Classique (sans fin) · Tournée de 10 m (25 colonnes) · Contre la montre (3 min).
Points : 100 / 300 / 500 / 800 × niveau selon le nombre de colonnes livrées d'un coup,
combos, bonus « remorque vide », +1 par case en avance rapide, +2 par case en envoi direct,
bonus de rapidité en Tournée. 6 grades. Meilleurs scores gardés par session (pas partagés).
Tests : npm test (moteur, règles, IA qui gagne la Tournée avec les mêmes commandes qu'un joueur).
