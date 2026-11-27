const assert = require('assert'), T = require('../app/truck-game.js');
const run = (g, ms, step = 16) => { for (let t = 0; t < ms; t += step) g.tick(step); };

// --- rotation : 4 rotations = identité, rectangles échangent largeur/hauteur
const eur = T.normalize(T.KINDS.find(k => k.id === 'eur').cells);
assert.deepStrictEqual(T.dims(eur), { w: 3, h: 2 });
assert.deepStrictEqual(T.dims(T.rotateCells(eur, 1)), { w: 2, h: 3 });
for (const k of T.KINDS) { let c = T.normalize(k.cells); for (let i = 0; i < 4; i++) c = T.rotateCells(c, 1); assert.deepStrictEqual(c, T.normalize(k.cells), k.id + ' : 4 rotations'); assert.strictEqual(c.length, k.cells.length); }
const L = T.normalize(T.KINDS.find(k => k.id === 'ell').cells);
assert.deepStrictEqual(T.rotateCells(T.rotateCells(L, 1), -1), L, 'ccw annule cw');

// --- collisions
const grid = T.emptyGrid(10, 4); grid[1][5] = { id: 1 };
assert.strictEqual(T.canPlace(grid, [[0, 0]], 5, 1, 10, 4), false);
assert.strictEqual(T.canPlace(grid, [[0, 0]], 4, 1, 10, 4), true);
assert.strictEqual(T.canPlace(grid, [[0, 0]], 10, 1, 10, 4), false, 'mur côté cabine');
assert.strictEqual(T.canPlace(grid, [[0, 0]], 3, 4, 10, 4), false, 'mur bas');
assert.strictEqual(T.canPlace(grid, [[0, 0], [1, 0]], -1, 0, 10, 4), true, 'zone quai x<0 libre');

// --- colonnes complètes et effondrement vers la DROITE (cabine)
const g2 = T.emptyGrid(5, 2); g2[0][1] = { id: 1 }; g2[1][1] = { id: 1 }; g2[0][0] = { id: 2 }; g2[1][4] = { id: 3 };
assert.deepStrictEqual(T.findFullColumns(g2), [1]);
const c2 = T.collapseColumns(g2, [1]);
assert.strictEqual(c2[0].length, 5);
assert.ok(c2[0][1] && c2[0][1].id === 2, 'la case de gauche a glissé vers la droite');
assert.ok(c2[1][4] && c2[1][4].id === 3, 'la case collée à la cabine ne bouge pas');
assert.strictEqual(c2[0][0], null);

// --- points
assert.strictEqual(T.clearPoints(1, 1), 100); assert.strictEqual(T.clearPoints(2, 1), 300); assert.strictEqual(T.clearPoints(4, 3), 2400); assert.strictEqual(T.clearPoints(5, 1), 1100);

// --- sac équitable et déterminisme
const a = T.createGame({ seed: 42 }), b = T.createGame({ seed: 42 }); a.start(); b.start();
assert.deepStrictEqual(a.state.queue, b.state.queue); assert.strictEqual(a.state.cur.kind, b.state.cur.kind);
const bagTotal = T.KINDS.reduce((n, k) => n + k.bag, 0); assert.strictEqual(bagTotal, 11);
const gg = T.createGame({ seed: 7 }); gg.start(); const kinds = new Set([gg.state.cur.kind, ...gg.state.queue]); assert.ok(kinds.size >= 2);

// --- le colis entre par la gauche et avance vers la droite
const g = T.createGame({ seed: 1 }); g.start();
const x0 = g.state.cur.x; assert.ok(x0 < 0, 'apparaît côté quai');
run(g, 1000); assert.ok(g.state.cur.x > x0, 'gravité vers la droite');

// --- changement de voie : bornes
const gm = T.createGame({ seed: 3 }); gm.start();
for (let i = 0; i < 10; i++) gm.move(-1); const top = gm.state.cur.y; assert.strictEqual(top, 0);
for (let i = 0; i < 20; i++) gm.move(1); assert.strictEqual(gm.state.cur.y + T.dims(gm.state.cur.cells).h, 6);

// --- envoi direct : se cale contre la cabine, +2 pts / case, puis colis suivant
const gh = T.createGame({ seed: 5 }); gh.start(); const first = gh.state.cur, w = T.dims(first.cells).w, startX = first.x;
gh.hardDrop();
assert.strictEqual(gh.state.pallets, 1);
const placedCols = []; gh.state.grid.forEach(r => r.forEach((c, x) => { if (c) placedCols.push(x); }));
assert.strictEqual(Math.max(...placedCols), T.COLS - 1, 'collé contre la cabine');
assert.strictEqual(gh.state.score, 2 * (T.COLS - w - startX));
assert.ok(gh.state.cur && gh.state.cur.id !== first.id, 'nouveau colis');

// --- verrouillage automatique après le délai
const gl = T.createGame({ seed: 9 }); gl.start(); run(gl, 60000); assert.ok(gl.state.pallets >= 1, 'le colis se pose tout seul');

// --- livraison d'une colonne : on remplit 6 cartons 1x... via grille préparée
const gc = T.createGame({ seed: 11 }); gc.start();
for (let y = 0; y < 6; y++) gc.state.grid[y][T.COLS - 1] = { id: 900 + y, kind: 'carton', color: '#fff' };
for (let y = 0; y < 6; y++) gc.state.grid[y][T.COLS - 2] = null;
// pose un colis quelconque pour déclencher la détection
gc.state.cur.cells = [[0, 0]]; gc.state.cur.y = 0; gc.hardDrop();
assert.strictEqual(gc.state.status, 'clearing');
run(gc, 600);
assert.strictEqual(gc.state.status, 'playing'); assert.strictEqual(gc.state.columns, 1);
assert.ok(gc.state.score >= 100, 'points de livraison'); assert.strictEqual(gc.state.pallets, 1);

// --- remorque vide = bonus
const gp = T.createGame({ seed: 12 }); gp.start();
for (let y = 0; y < 5; y++) gp.state.grid[y][T.COLS - 1] = { id: 800 + y, kind: 'x', color: '#fff' };
gp.state.cur.cells = [[0, 0]]; gp.state.cur.y = 5; gp.hardDrop(); run(gp, 600);
assert.strictEqual(gp.state.perfect, 1); assert.ok(gp.state.score >= 1600);

// --- camion plein : un colis qui dépasse des portes = fin de partie
const gf = T.createGame({ seed: 13 }); gf.start();
for (let y = 0; y < 6; y++) gf.state.grid[y][0] = { id: 700 + y, kind: 'x', color: '#fff' };
run(gf, 5000);
assert.strictEqual(gf.state.status, 'over'); assert.strictEqual(gf.state.result, 'full');
const sm = gf.summary(); assert.strictEqual(sm.result, 'full'); assert.ok(sm.grade);

// --- réserve : une seule fois par colis
const gH = T.createGame({ seed: 14 }); gH.start(); const k0 = gH.state.cur.kind;
assert.strictEqual(gH.hold(), true); assert.strictEqual(gH.state.held, k0); assert.strictEqual(gH.hold(), false, 'pas de double réserve');
gH.hardDrop(); assert.strictEqual(gH.hold(), true, 'réserve de nouveau possible'); assert.strictEqual(gH.state.cur.kind, k0, 'on récupère la réserve');

// --- pause : rien ne bouge
const gP = T.createGame({ seed: 15 }); gP.start(); gP.pause(); const px = gP.state.cur.x; run(gP, 2000); assert.strictEqual(gP.state.cur.x, px); assert.strictEqual(gP.state.elapsed, 0);
gP.resume(); run(gP, 2000); assert.ok(gP.state.cur.x > px);

// --- modes : tournée gagnée, chrono terminé
const gt = T.createGame({ seed: 16, mode: 'tournee' }); gt.start(); gt.state.columns = 24;
for (let y = 0; y < 6; y++) gt.state.grid[y][T.COLS - 1] = { id: 600 + y, kind: 'x', color: '#fff' };
gt.state.cur.cells = [[0, 0]]; gt.state.cur.y = 0; gt.state.grid[0][T.COLS - 1] = null; gt.hardDrop(); run(gt, 600);
assert.strictEqual(gt.state.result, 'won'); assert.ok(gt.state.bonus > 0);
const gc2 = T.createGame({ seed: 17, mode: 'chrono' }); gc2.start(); gc2.state.elapsed = 178000; run(gc2, 3000, 50);
assert.strictEqual(gc2.state.status, 'over'); assert.strictEqual(gc2.state.result, 'time');

// --- niveaux : la vitesse augmente
assert.ok(T.gravityInterval(5) < T.gravityInterval(1)); assert.ok(T.gravityInterval(99) >= 60);

// --- grades
assert.strictEqual(T.gradeFor(0).rank, 1); assert.strictEqual(T.gradeFor(99999).rank, T.gradeFor(0).max);

// --- scores par utilisateur (stockage injecté)
const store = (() => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; })();
const r1 = T.addScore(store, 'alice', 'classic', { score: 500, date: 1 }); assert.ok(r1.best);
const r2 = T.addScore(store, 'alice', 'classic', { score: 900, date: 2 }); assert.ok(r2.best && r2.rank === 1);
const r3 = T.addScore(store, 'alice', 'classic', { score: 100, date: 3 }); assert.strictEqual(r3.rank, 3);
assert.deepStrictEqual(T.loadScores(store, 'alice', 'classic').map(e => e.score), [900, 500, 100]);
assert.deepStrictEqual(T.loadScores(store, 'bob', 'classic'), [], 'pas de partage entre sessions');

// --- une vraie partie auto-jouée (envois directs) se termine bien
const gAuto = T.createGame({ seed: 99 }); gAuto.start(); let guard = 0;
while (gAuto.state.status !== 'over' && guard++ < 5000) { const lane = guard % 5; gAuto.state.cur && (gAuto.state.cur.y = Math.min(gAuto.state.cur.y, 6 - T.dims(gAuto.state.cur.cells).h)); gAuto.hardDrop(); gAuto.tick(400); }
assert.strictEqual(gAuto.state.status, 'over', 'la partie se termine'); assert.ok(gAuto.state.pallets > 5);
console.log('OK moteur Tetris palettes : rotation, collisions, gravité vers la droite, livraison de colonnes, combo, remorque vide, camion plein, réserve, pause, 3 modes, scores par session, partie complète.');

// --- quai bloqué : 2 s pour changer de voie, puis camion plein
{
  const gd = T.createGame({ seed: 21 }); gd.start();
  for (let y = 0; y < 6; y++) gd.state.grid[y][0] = { id: 500 + y, kind: 'x', color: '#fff' };
  run(gd, 1500); assert.strictEqual(gd.state.status, 'playing', 'encore 2 s de grâce dans le quai');
  run(gd, 1000); assert.strictEqual(gd.state.status, 'over'); assert.strictEqual(gd.state.result, 'full');
}

// --- IA : joue avec les MÊMES commandes que le joueur (voie, rotation, envoi direct) pour prouver que le jeu est gagnable
// Heuristique classique du Tetris : hauteur de remplissage, trous, irrégularité, colonnes livrées.
function evalGrid(g2, lines) {
  const hs = []; let holes = 0;
  for (let y = 0; y < 6; y++) { let first = T.COLS; for (let x = 0; x < T.COLS; x++) if (g2[y][x]) { first = x; break; }
    hs.push(T.COLS - first); for (let x = first; x < T.COLS; x++) if (!g2[y][x]) holes++; }
  const agg = hs.reduce((a, b) => a + b, 0); let bump = 0; for (let i = 0; i < 5; i++) bump += Math.abs(hs[i] - hs[i + 1]);
  return -0.51 * agg / 6 + 0.76 * lines * 6 - 0.36 * holes - 0.09 * bump - (Math.max(...hs) > 28 ? 50 : 0);
}
function aiPlay(seed, mode, maxPieces) {
  const game = T.createGame({ seed, mode }), s = game.state; game.start(); let pieces = 0;
  while (s.status !== 'over' && pieces++ < maxPieces) {
    if (s.status === 'clearing') { run(game, 500); continue; }
    let best = null, cells = s.cur.cells;
    for (let r = 0; r < 4; r++) {
      const d = T.dims(cells);
      for (let y = 0; y + d.h <= 6; y++) {
        let x = -d.w; if (!T.canPlace(s.grid, cells, x, y, T.COLS, 6)) continue;
        while (T.canPlace(s.grid, cells, x + 1, y, T.COLS, 6)) x++;
        if (x < 0) continue;
        const g2 = s.grid.map(row => row.slice()); cells.forEach(([cx, cy]) => { g2[y + cy][x + cx] = { id: 1 }; });
        const full = T.findFullColumns(g2), g3 = full.length ? T.collapseColumns(g2, full) : g2, sc = evalGrid(g3, full.length);
        if (!best || sc > best.sc) best = { sc, r, y };
      }
      cells = T.rotateCells(cells, 1);
    }
    if (!best) { game.hardDrop(); continue; }
    for (let i = 0; i < best.r; i++) game.rotate(1);
    let guard = 0; while (s.cur && s.cur.y !== best.y && guard++ < 10) game.move(best.y < s.cur.y ? -1 : 1);
    game.hardDrop(); if (s.status === 'clearing') run(game, 500);
  }
  return game;
}
{
  const games = [1, 2, 3, 4, 5, 6, 7, 8].map(seed => aiPlay(seed, 'tournee', 600));
  const won = games.filter(g => g.state.result === 'won').length;
  console.log('  IA tournée 10 m :', games.map(g => g.state.columns + 'col/' + g.state.pallets + 'pal/' + g.state.result).join(' '));
  assert.ok(won >= 6, 'le jeu est gagnable : ' + won + '/8 tournées réussies par l’IA');
  const g = games.find(x => x.state.result === 'won'); assert.ok(g.state.score > 3000 && g.state.bonus > 0 && g.state.elapsed > 0);
  const cl = aiPlay(7, 'classic', 150); assert.ok(cl.state.columns > 20, 'en classique, l’IA livre beaucoup de colonnes');
  assert.ok(cl.state.level >= 3, 'le niveau monte avec les colonnes livrées');
  console.log('  IA classique : ' + cl.state.columns + ' colonnes, ' + cl.state.pallets + ' palettes, score ' + cl.state.score + ', niveau ' + cl.state.level + ', combo max ×' + cl.state.bestCombo);
}
console.log('OK IA : le jeu est gagnable avec les commandes du joueur ; points, niveaux, combo et délai de grâce du quai validés.');
