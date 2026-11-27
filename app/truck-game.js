/* ==========================================================================
   QualitAce — « Tetris palettes » (v29, refait de zéro)

   Principe : on charge une remorque de 13,6 m depuis le quai (portes à GAUCHE)
   vers la cabine (à DROITE). Chaque colis entre par les portes et glisse vers
   la droite ; on choisit sa voie (haut / bas), on le pivote, puis il se pose
   contre la cabine ou contre les colis déjà chargés. Une colonne complète
   (toute la largeur de la remorque remplie) est « livrée » : elle disparaît,
   rapporte des points et libère de la place. Si un colis dépasse encore des
   portes au moment où il se pose, le camion est plein : fin de partie.

   Ce fichier contient :
     1. un moteur PUR (aucun accès au DOM, déterministe, testé sous Node) ;
     2. l'interface (canvas + menus) lancée par QA_TRUCK_GAME.open().
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QA_TRUCK_GAME = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});

  /* ------------------------------------------------------------------ */
  /* 1. MOTEUR                                                           */
  /* ------------------------------------------------------------------ */
  const COLS = 34;            // longueur : 34 × 0,4 m = 13,6 m
  const ROWS = 6;             // largeur  :  6 × 0,4 m = 2,4 m
  const CELL_M = 0.4;         // 1 case = 0,4 m
  const LOCK_MS = 500;        // délai avant verrouillage quand le colis est calé
  const DOCK_LOCK_MS = 2000;  // délai plus long tant que le colis est encore sur le quai (le temps de changer de voie)
  const MAX_LOCK_RESETS = 15; // nombre max de prolongations du délai
  const SOFT_MS = 32;         // vitesse d'avance rapide (→)
  const CLEAR_MS = 380;       // durée de l'animation de livraison

  const rect = (w, h) => { const a = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a.push([x, y]); return a; };

  // bag = nombre d'exemplaires dans le « sac » (plus il est grand, plus la forme est fréquente)
  const KINDS = [
    { id: 'eur',    name: 'Europalette',     sub: '1,2 × 0,8 m',    color: '#d9a95f', cells: rect(3, 2), bag: 3 },
    { id: 'carre',  name: 'Palette carrée',  sub: '1,2 × 1,2 m',    color: '#5fa2d9', cells: rect(3, 3), bag: 1 },
    { id: 'demi',   name: 'Demi-palette',    sub: '0,8 × 0,8 m',    color: '#7cc27a', cells: rect(2, 2), bag: 2 },
    { id: 'long',   name: 'Colis longs',     sub: '1,6 × 0,4 m',    color: '#e36b6b', cells: rect(4, 1), bag: 1 },
    { id: 'carton', name: 'Carton',          sub: '0,8 × 0,4 m',    color: '#f2a65a', cells: rect(2, 1), bag: 1 },
    { id: 'ell',    name: 'Caisse en L',     sub: 'forme spéciale', color: '#a894d6', cells: [[0, 0], [0, 1], [0, 2], [1, 2]], bag: 1 },
    { id: 'tee',    name: 'Caisse en T',     sub: 'forme spéciale', color: '#58b3b8', cells: [[0, 0], [1, 0], [2, 0], [1, 1]], bag: 1 },
    { id: 'zed',    name: 'Bac décalé',      sub: 'forme spéciale', color: '#f0cf55', cells: [[1, 0], [2, 0], [0, 1], [1, 1]], bag: 1 }
  ];
  const KIND_BY_ID = {}; KINDS.forEach(k => { KIND_BY_ID[k.id] = k; });

  const MODES = {
    classic: { label: 'Classique',        desc: 'Chargez sans fin : la partie s’arrête quand le quai est plein.', target: 0,  time: 0 },
    tournee: { label: 'Tournée de 10 m',  desc: 'Livrez 25 colonnes (10 m linéaires) pour réussir la tournée.',   target: 25, time: 0 },
    chrono:  { label: 'Contre la montre', desc: 'Faites le meilleur score en 3 minutes.',                         target: 0,  time: 180000 }
  };

  const GRADES = [
    [0,     'Apprenti manutentionnaire'],
    [1500,  'Cariste'],
    [4000,  'Chauffeur'],
    [8000,  'Chef de quai'],
    [14000, 'Responsable d’exploitation'],
    [22000, 'Maître du chargement']
  ];
  const gradeFor = score => { let g = GRADES[0]; for (const x of GRADES) if (score >= x[0]) g = x; return { name: g[1], rank: GRADES.indexOf(g) + 1, max: GRADES.length }; };

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function normalize(cells) {
    let mx = Infinity, my = Infinity;
    cells.forEach(c => { if (c[0] < mx) mx = c[0]; if (c[1] < my) my = c[1]; });
    return cells.map(c => [c[0] - mx, c[1] - my]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  function dims(cells) { let w = 0, h = 0; cells.forEach(c => { if (c[0] + 1 > w) w = c[0] + 1; if (c[1] + 1 > h) h = c[1] + 1; }); return { w, h }; }
  // dir > 0 : sens horaire ; dir < 0 : sens anti-horaire
  function rotateCells(cells, dir) {
    const d = dims(cells);
    return normalize(cells.map(([x, y]) => dir > 0 ? [d.h - 1 - y, x] : [y, d.w - 1 - x]));
  }
  const emptyGrid = (cols, rows) => Array.from({ length: rows }, () => Array(cols).fill(null));

  // x < 0 = le colis est encore dans la zone du quai (hors remorque) : autorisé.
  function canPlace(grid, cells, x, y, cols, rows) {
    for (let i = 0; i < cells.length; i++) {
      const gx = x + cells[i][0], gy = y + cells[i][1];
      if (gy < 0 || gy >= rows || gx >= cols) return false;
      if (gx >= 0 && grid[gy][gx]) return false;
    }
    return true;
  }
  function findFullColumns(grid) {
    const rows = grid.length, cols = rows ? grid[0].length : 0, out = [];
    for (let x = 0; x < cols; x++) { let full = true; for (let y = 0; y < rows; y++) if (!grid[y][x]) { full = false; break; } if (full) out.push(x); }
    return out;
  }
  // Les colonnes livrées disparaissent ; tout ce qui est à GAUCHE (côté quai) glisse vers la droite.
  function collapseColumns(grid, full) {
    const set = new Set(full);
    return grid.map(row => {
      const kept = row.filter((_, x) => !set.has(x));
      return Array(row.length - kept.length).fill(null).concat(kept);
    });
  }
  const CLEAR_TABLE = [0, 100, 300, 500, 800];
  const clearPoints = (n, level) => n <= 0 ? 0 : (n < CLEAR_TABLE.length ? CLEAR_TABLE[n] : 800 + 300 * (n - 4)) * level;
  const gravityInterval = level => Math.max(60, 420 - (level - 1) * 38);

  function createGame(o) {
    o = o || {};
    const cols = o.cols || COLS, rows = o.rows || ROWS;
    const rng = o.rng || mulberry32(o.seed == null ? (Date.now() & 0x7fffffff) : o.seed);
    const mode = MODES[o.mode] ? o.mode : 'classic', cfg = MODES[mode];
    const startLevel = Math.max(1, Math.min(10, (o.startLevel | 0) || 1));

    const s = {
      cols, rows, mode, grid: emptyGrid(cols, rows), cur: null, queue: [], bag: [], held: null, canHold: true,
      score: 0, level: startLevel, startLevel, columns: 0, pallets: 0, combo: 0, bestCombo: 0, perfect: 0,
      status: 'ready', result: null, elapsed: 0, timeLeft: cfg.time || 0, target: cfg.target,
      gravityAcc: 0, lockAcc: 0, lockResets: 0, soft: false, anim: null, nextId: 0, bonus: 0, events: []
    };

    function nextKind() {
      if (!s.bag.length) {
        KINDS.forEach(k => { for (let i = 0; i < k.bag; i++) s.bag.push(k.id); });
        for (let i = s.bag.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = s.bag[i]; s.bag[i] = s.bag[j]; s.bag[j] = t; }
      }
      return s.bag.pop();
    }
    function fillQueue() { while (s.queue.length < 3) s.queue.push(nextKind()); }
    function spawnKind(id) {
      const k = KIND_BY_ID[id], cells = normalize(k.cells), d = dims(cells);
      s.cur = { kind: id, color: k.color, cells, id: ++s.nextId, x: -d.w, y: Math.floor((rows - d.h) / 2) };
      s.gravityAcc = 0; s.lockAcc = 0; s.lockResets = 0;
      s.events.push({ type: 'spawn', kind: id });
      if (!canPlace(s.grid, s.cur.cells, s.cur.x, s.cur.y, cols, rows)) end('full');
    }
    function spawn() { fillQueue(); spawnKind(s.queue.shift()); fillQueue(); s.canHold = true; }

    const fits = (cells, x, y) => canPlace(s.grid, cells, x, y, cols, rows);
    const grounded = () => !!s.cur && !fits(s.cur.cells, s.cur.x + 1, s.cur.y);
    function resetLock() { if (grounded() && s.lockResets < MAX_LOCK_RESETS) { s.lockAcc = 0; s.lockResets++; } }

    function end(result) {
      if (s.status === 'over') return;
      s.status = 'over'; s.result = result; s.cur = null; s.anim = null; s.soft = false;
      if (result === 'won') { s.bonus = Math.max(0, 3000 - Math.floor(s.elapsed / 1000) * 10); s.score += s.bonus; }
      s.events.push({ type: 'end', result });
    }
    function lock() {
      const c = s.cur; if (!c || s.status !== 'playing') return;
      for (const [cx, cy] of c.cells) if (c.x + cx < 0) { end('full'); return; } // dépasse des portes
      for (const [cx, cy] of c.cells) s.grid[c.y + cy][c.x + cx] = { id: c.id, kind: c.kind, color: c.color };
      s.pallets++; s.events.push({ type: 'lock', kind: c.kind }); s.cur = null; s.soft = false;
      const full = findFullColumns(s.grid);
      if (full.length) { s.status = 'clearing'; s.anim = { cols: full, t: 0, dur: CLEAR_MS }; s.events.push({ type: 'clearStart', cols: full.slice() }); }
      else { s.combo = 0; spawn(); }
    }
    function finishClear() {
      const full = s.anim.cols, n = full.length;
      s.grid = collapseColumns(s.grid, full);
      s.columns += n; s.combo++; if (s.combo > s.bestCombo) s.bestCombo = s.combo;
      let pts = clearPoints(n, s.level);
      if (s.combo > 1) pts += 50 * (s.combo - 1) * s.level;
      const empty = s.grid.every(r => r.every(v => !v));
      if (empty) { pts += 1500 * s.level; s.perfect++; }
      s.score += pts;
      const lvl = Math.min(15, s.startLevel + Math.floor(s.columns / 8));
      if (lvl > s.level) { s.level = lvl; s.events.push({ type: 'level', level: lvl }); }
      s.events.push({ type: 'clear', n, points: pts, combo: s.combo, perfect: empty, mpl: n * CELL_M });
      s.anim = null; s.status = 'playing';
      if (s.target && s.columns >= s.target) { end('won'); return; }
      spawn();
    }

    const api = {
      state: s,
      start() { if (s.status !== 'ready') return; s.status = 'playing'; spawn(); },
      tick(dt) {
        if (s.status === 'clearing') { s.elapsed += dt; s.anim.t += dt; if (s.anim.t >= s.anim.dur) finishClear(); return; }
        if (s.status !== 'playing' || !s.cur) return;
        s.elapsed += dt;
        if (cfg.time) { s.timeLeft = Math.max(0, cfg.time - s.elapsed); if (s.timeLeft <= 0) { end('time'); return; } }
        const c = s.cur;
        if (!fits(c.cells, c.x + 1, c.y)) { s.gravityAcc = 0; s.lockAcc += dt; if (s.lockAcc >= (c.x < 0 ? DOCK_LOCK_MS : LOCK_MS)) lock(); return; }
        s.lockAcc = 0; s.gravityAcc += dt;
        const iv = s.soft ? SOFT_MS : gravityInterval(s.level);
        while (s.gravityAcc >= iv && s.cur && fits(c.cells, c.x + 1, c.y)) { c.x++; s.gravityAcc -= iv; if (s.soft) s.score += 1; }
      },
      move(dy) {
        const c = s.cur; if (s.status !== 'playing' || !c) return false;
        if (!fits(c.cells, c.x, c.y + dy)) return false;
        c.y += dy; resetLock(); return true;
      },
      rotate(dir) {
        const c = s.cur; if (s.status !== 'playing' || !c) return false;
        const before = dims(c.cells), cells = rotateCells(c.cells, dir >= 0 ? 1 : -1), after = dims(cells);
        const bx = c.x + Math.floor((before.w - after.w) / 2), by = c.y + Math.floor((before.h - after.h) / 2);
        const kicks = [[0, 0], [0, -1], [0, 1], [0, -2], [0, 2], [-1, 0], [-1, -1], [-1, 1], [1, 0], [-2, 0]];
        for (const [kx, ky] of kicks) {
          if (fits(cells, bx + kx, by + ky)) { c.cells = cells; c.x = bx + kx; c.y = by + ky; resetLock(); s.events.push({ type: 'rotate' }); return true; }
        }
        return false;
      },
      setSoft(on) { s.soft = !!on && s.status === 'playing'; },
      ghostX() { const c = s.cur; if (!c) return 0; let x = c.x; while (fits(c.cells, x + 1, c.y)) x++; return x; },
      hardDrop() {
        const c = s.cur; if (s.status !== 'playing' || !c) return false;
        const gx = api.ghostX(); s.score += 2 * (gx - c.x) * 1; c.x = gx; lock(); return true;
      },
      hold() {
        const c = s.cur; if (s.status !== 'playing' || !c || !s.canHold) return false;
        const prev = s.held; s.held = c.kind;
        if (prev) { spawnKind(prev); fillQueue(); } else spawn();
        s.canHold = false; s.events.push({ type: 'hold' }); return true;
      },
      pause() { if (s.status === 'playing') { s.status = 'paused'; s.soft = false; return true; } return false; },
      resume() { if (s.status === 'paused') { s.status = 'playing'; return true; } return false; },
      giveUp() { if (s.status === 'playing' || s.status === 'paused' || s.status === 'clearing') { if (s.status !== 'playing') s.status = 'playing'; end('quit'); return true; } return false; },
      freeColumns() { let m = cols; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (s.grid[y][x]) { if (x < m) m = x; break; } return m; },
      fill() { let n = 0; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (s.grid[y][x]) n++; return n / (cols * rows); },
      drainEvents() { const e = s.events; s.events = []; return e; },
      summary() {
        const g = gradeFor(s.score);
        return { mode, score: s.score, level: s.level, columns: s.columns, mpl: +(s.columns * CELL_M).toFixed(1), pallets: s.pallets,
          bestCombo: s.bestCombo, perfect: s.perfect, seconds: Math.round(s.elapsed / 1000), result: s.result, bonus: s.bonus, grade: g.name, rank: g.rank };
      }
    };
    return api;
  }

  /* ------------------------------------------------------------------ */
  /* Scores / préférences (par session utilisateur, jamais partagés)     */
  /* ------------------------------------------------------------------ */
  function readJson(storage, key, def) { try { const v = JSON.parse(storage.getItem(key) || 'null'); return v == null ? def : v; } catch (_) { return def; } }
  function writeJson(storage, key, v) { try { storage.setItem(key, JSON.stringify(v)); } catch (_) {} }
  const scoresKey = uid => 'qa_truck_scores_' + uid;
  const prefsKey = uid => 'qa_truck_prefs_' + uid;
  function loadScores(storage, uid, mode) { const all = readJson(storage, scoresKey(uid), {}); return Array.isArray(all[mode]) ? all[mode] : []; }
  function addScore(storage, uid, mode, entry) {
    const all = readJson(storage, scoresKey(uid), {}), list = (Array.isArray(all[mode]) ? all[mode] : []).slice();
    list.push(entry); list.sort((a, b) => b.score - a.score || a.date - b.date);
    const rank = list.indexOf(entry) + 1, top = list.slice(0, 10);
    all[mode] = top; writeJson(storage, scoresKey(uid), all);
    return { rank: rank <= 10 ? rank : 0, best: rank === 1 && entry.score > 0, list: top };
  }
  function loadPrefs(storage, uid) { return Object.assign({ mode: 'classic', level: 1, sound: false }, readJson(storage, prefsKey(uid), {})); }
  function savePrefs(storage, uid, p) { writeJson(storage, prefsKey(uid), p); }

  /* ------------------------------------------------------------------ */
  /* 2. INTERFACE                                                        */
  /* ------------------------------------------------------------------ */
  const W = 1100, H = 560, CELL = 26, GX = 122, GY = 190, TW = COLS * CELL, TH = ROWS * CELL;
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = ms => { const t = Math.max(0, Math.round(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const fmtM = n => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',') + ' m';

  const CSS = `
.qa-truck-ov{position:fixed;inset:0;z-index:100020;background:rgba(5,10,17,.86);display:grid;place-items:center;padding:12px;font-family:'Segoe UI',system-ui,sans-serif}
.qa-truck-card{width:min(1140px,98vw);max-height:97vh;display:flex;flex-direction:column;background:#0f1822;color:#e8eef4;border:1px solid #2b3b4c;border-radius:16px;box-shadow:0 24px 80px rgba(0,0,0,.55);overflow:hidden}
.qa-truck-head{display:flex;align-items:center;gap:8px;padding:9px 14px;border-bottom:1px solid #223244;background:#0b121a}
.qa-truck-head h2{margin:0;font-size:16px;font-weight:800;letter-spacing:.01em;flex:1}
.qa-truck-head button,.qa-truck-btn{font:inherit;font-size:13px;font-weight:700;border:1px solid #35506b;background:#16263a;color:#e8eef4;padding:6px 12px;border-radius:9px;cursor:pointer}
.qa-truck-head button:hover,.qa-truck-btn:hover{background:#1e3550}
.qa-truck-btn.primary{background:#e8891a;border-color:#e8891a;color:#fff}.qa-truck-btn.primary:hover{background:#f39a2f}
.qa-truck-stage{position:relative;line-height:0;overflow:auto}
.qa-truck-canvas{display:block;width:100%;height:auto;background:#141d27}
.qa-truck-panel{position:absolute;inset:0;display:grid;place-items:center;background:rgba(7,12,19,.94);padding:14px;overflow:auto;line-height:1.35}
.qa-truck-panel[hidden]{display:none}
.qa-truck-box{width:min(760px,96%);display:grid;gap:12px;text-align:center}
.qa-truck-box h3{margin:0;font-size:26px;font-weight:800}
.qa-truck-box p{margin:0;color:#aab9c8;font-size:14px}
.qa-truck-modes{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.qa-truck-mode{font:inherit;text-align:left;padding:11px 13px;border-radius:12px;border:1.5px solid #2f455c;background:#14212f;color:#e8eef4;cursor:pointer}
.qa-truck-mode b{display:block;font-size:14px;margin-bottom:3px}.qa-truck-mode span{font-size:12px;color:#9fb1c3}
.qa-truck-mode[aria-pressed=true]{border-color:#e8891a;background:#2a2012}
.qa-truck-row{display:flex;gap:10px;justify-content:center;align-items:center;flex-wrap:wrap}
.qa-truck-row select{font:inherit;background:#14212f;color:#e8eef4;border:1px solid #35506b;border-radius:8px;padding:6px 8px}
.qa-truck-keys{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:6px 18px;text-align:left;font-size:12.5px;color:#b8c6d4}
.qa-truck-keys kbd{display:inline-block;min-width:20px;text-align:center;font:700 11.5px inherit;background:#1d2e41;border:1px solid #3a5671;border-bottom-width:2px;border-radius:5px;padding:1px 6px;color:#fff}
.qa-truck-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}
.qa-truck-stat{background:#14212f;border:1px solid #2a3f55;border-radius:10px;padding:8px}.qa-truck-stat b{display:block;font-size:20px}.qa-truck-stat span{font-size:11px;color:#93a6b9;text-transform:uppercase;letter-spacing:.05em}
.qa-truck-top{width:100%;border-collapse:collapse;font-size:13px}.qa-truck-top td,.qa-truck-top th{padding:3px 8px;border-bottom:1px solid #223244;text-align:left}.qa-truck-top tr.me td{color:#ffb85c;font-weight:800}
.qa-truck-badge{display:inline-block;background:#e8891a;color:#fff;border-radius:999px;padding:3px 12px;font-weight:800;font-size:13px}
@media (max-width:720px){.qa-truck-modes{grid-template-columns:1fr}}`;

  function open(opts) {
    opts = opts || {};
    if (typeof document === 'undefined') return null;
    if (root.QA_TRUCK_GAME && root.QA_TRUCK_GAME.active) root.QA_TRUCK_GAME.active.close();
    const uid = String(opts.userId || 'browser');
    let storage = opts.storage; if (!storage) { try { storage = root.localStorage; } catch (_) { storage = null; } }
    if (!storage) { const m = {}; storage = { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; }
    const prefs = loadPrefs(storage, uid);
    if (!MODES[prefs.mode]) prefs.mode = 'classic';

    if (!document.getElementById('qaTruckCss')) { const st = document.createElement('style'); st.id = 'qaTruckCss'; st.textContent = CSS; document.head.appendChild(st); }
    const ov = document.createElement('div'); ov.className = 'qa-truck-ov'; ov.id = 'qaTruckGame'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Tetris palettes');
    ov.innerHTML = '<section class="qa-truck-card"><div class="qa-truck-head"><h2>🚛 Tetris palettes — chargement du camion</h2>' +
      '<button type="button" data-a="sound" aria-pressed="false"></button><button type="button" data-a="pause">⏸ Pause</button><button type="button" data-a="close" aria-label="Fermer">✕ Fermer</button></div>' +
      '<div class="qa-truck-stage"><canvas class="qa-truck-canvas" width="' + W + '" height="' + H + '"></canvas><div class="qa-truck-panel" data-panel></div></div></section>';
    document.body.appendChild(ov);

    const canvas = ov.querySelector('canvas'), panel = ov.querySelector('[data-panel]');
    const btnSound = ov.querySelector('[data-a="sound"]'), btnPause = ov.querySelector('[data-a="pause"]');
    const scale = Math.min(2, (root.devicePixelRatio || 1));
    canvas.width = W * scale; canvas.height = H * scale;
    const g = canvas.getContext('2d'); g.scale(scale, scale);

    let game = createGame({ mode: prefs.mode, startLevel: prefs.level, seed: Date.now() & 0x7fffffff });
    let alive = true, raf = 0, last = 0, restoreViews = null, prevClose = root.__QA_GAME_CLOSE__;
    const popups = []; let flash = 0, shake = 0, lastResult = null;

    /* ---- Son (WebAudio, désactivé par défaut) ---- */
    let actx = null;
    function ensureAudio() { if (actx || !prefs.sound) return; try { const AC = root.AudioContext || root.webkitAudioContext; if (AC) actx = new AC(); } catch (_) { actx = null; } }
    function tone(freq, dur, type, vol, delay) {
      if (!prefs.sound || !actx) return;
      try { const t0 = actx.currentTime + (delay || 0), o = actx.createOscillator(), gn = actx.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
        gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(vol || 0.06, t0 + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(gn); gn.connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02); } catch (_) {}
    }
    const sfx = {
      rotate() { tone(520, .05, 'square', .035); }, hold() { tone(380, .08, 'triangle', .05); },
      lock() { tone(110, .12, 'sine', .12); }, clear(n) { for (let i = 0; i < Math.min(4, n + 1); i++) tone(520 + i * 160, .16, 'triangle', .07, i * .07); },
      level() { [440, 554, 659, 880].forEach((f, i) => tone(f, .14, 'square', .04, i * .08)); },
      over() { [330, 262, 196, 131].forEach((f, i) => tone(f, .26, 'sawtooth', .05, i * .2)); },
      win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, .2, 'triangle', .07, i * .1)); }
    };
    function refreshSoundBtn() { btnSound.textContent = prefs.sound ? '🔊 Son' : '🔇 Son'; btnSound.setAttribute('aria-pressed', String(!!prefs.sound)); }
    refreshSoundBtn();

    /* ---- Dessin ---- */
    function drawCells(cells, ox, oy, size, color, o) {
      o = o || {};
      const set = new Set(cells.map(c => c[0] + ',' + c[1]));
      g.save(); if (o.alpha != null) g.globalAlpha = o.alpha;
      for (const [cx, cy] of cells) {
        const x = ox + cx * size, y = oy + cy * size;
        g.fillStyle = color; g.fillRect(x, y, size, size);
        g.fillStyle = 'rgba(255,255,255,.20)'; g.fillRect(x, y, size, size * .36);
        g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, y + size * .78, size, size * .22);
      }
      g.strokeStyle = 'rgba(0,0,0,.20)'; g.lineWidth = 1; g.beginPath();
      for (const [cx, cy] of cells) { const x = ox + cx * size, y = oy + cy * size;
        if (set.has((cx + 1) + ',' + cy)) { g.moveTo(x + size, y); g.lineTo(x + size, y + size); }
        if (set.has(cx + ',' + (cy + 1))) { g.moveTo(x, y + size); g.lineTo(x + size, y + size); } }
      g.stroke();
      g.strokeStyle = o.outline || 'rgba(35,22,8,.9)'; g.lineWidth = o.dash ? 1.6 : 2; if (o.dash) g.setLineDash([4, 3]); g.beginPath();
      for (const [cx, cy] of cells) { const x = ox + cx * size, y = oy + cy * size;
        if (!set.has(cx + ',' + (cy - 1))) { g.moveTo(x, y); g.lineTo(x + size, y); }
        if (!set.has(cx + ',' + (cy + 1))) { g.moveTo(x, y + size); g.lineTo(x + size, y + size); }
        if (!set.has((cx - 1) + ',' + cy)) { g.moveTo(x, y); g.lineTo(x, y + size); }
        if (!set.has((cx + 1) + ',' + cy)) { g.moveTo(x + size, y); g.lineTo(x + size, y + size); } }
      g.stroke(); g.restore();
    }
    function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
    function label(t, x, y, size, color, weight, align) { g.fillStyle = color; g.font = (weight || 600) + ' ' + size + 'px "Segoe UI",system-ui,sans-serif'; g.textAlign = align || 'left'; g.fillText(t, x, y); }
    function hazard(x, y, w, h) {
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#e8b71a'; g.fillRect(x, y, w, h); g.fillStyle = '#1b1b1b';
      for (let i = -h; i < w + h; i += 12) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + 6, y + h); g.lineTo(x + i + 6 + h, y); g.lineTo(x + i + h, y); g.closePath(); g.fill(); } g.restore();
    }
    function statBox(i, title, value, sub) {
      const x = 16 + i * 178, y = 12; g.fillStyle = '#14212f'; rr(x, y, 168, 74, 10); g.fill(); g.strokeStyle = '#2a3f55'; g.lineWidth = 1; g.stroke();
      label(title, x + 12, y + 20, 11, '#8fa3b6', 700); label(value, x + 12, y + 51, 26, '#ffffff', 800); if (sub) label(sub, x + 12, y + 67, 11, '#8fa3b6', 600);
    }

    function draw(ts) {
      const s = game.state;
      g.save(); g.setTransform(scale, 0, 0, scale, 0, 0); g.clearRect(0, 0, W, H);
      if (shake > 0) g.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
      g.fillStyle = '#141d27'; g.fillRect(0, 0, W, H);

      // HUD
      const mode = MODES[s.mode];
      statBox(0, 'SCORE', String(s.score), mode.label);
      statBox(1, 'NIVEAU', String(s.level), 'vitesse ' + Math.round(1000 / gravityInterval(s.level) * 10) / 10 + ' cases/s');
      statBox(2, 'COLONNES LIVRÉES', s.target ? s.columns + ' / ' + s.target : String(s.columns), s.combo > 1 ? 'combo ×' + s.combo : 'colonne = 0,4 m');
      statBox(3, 'MÈTRES LINÉAIRES', fmtM(s.columns * CELL_M).replace(' m', ''), 'livrés (m)');
      statBox(4, 'PALETTES CHARGÉES', String(s.pallets), 'record combo ' + s.bestCombo);
      statBox(5, s.mode === 'chrono' ? 'TEMPS RESTANT' : 'TEMPS', s.mode === 'chrono' ? fmtTime(s.timeLeft) : fmtTime(s.elapsed), s.status === 'paused' ? 'en pause' : '');

      // jauge de remplissage + place restante
      const fill = game.fill(), free = game.freeColumns();
      label('Remplissage', 16, 119, 12, '#9fb1c3', 700);
      g.fillStyle = '#1d2c3c'; rr(104, 108, 300, 14, 7); g.fill();
      g.fillStyle = fill > .75 ? '#e05252' : fill > .5 ? '#e8b71a' : '#4cc38a'; rr(104, 108, Math.max(14, 300 * fill), 14, 7); g.fill();
      label(Math.round(fill * 100) + ' %', 414, 119, 12, '#d7e1ea', 700);
      const danger = free <= 5 && s.status !== 'ready';
      label('Place restante côté quai : ' + fmtM(free * CELL_M), 480, 119, 12.5, danger ? '#ff7b7b' : '#9fb1c3', 700);
      if (danger && Math.floor(ts / 350) % 2 === 0) label('⚠ Le quai se remplit !', 760, 119, 13, '#ff7b7b', 800);

      // camion vu de dessus
      label('REMORQUE 13,6 m  ·  portes / quai à gauche  →  cabine à droite', GX, GY - 38, 12, '#7f93a7', 700);
      g.fillStyle = '#05090d';                                   // roues
      [TW - 190, TW - 140, TW - 90].forEach(dx => { rr(GX + dx, GY - 19, 38, 11, 3); g.fill(); rr(GX + dx, GY + TH + 8, 38, 11, 3); g.fill(); });
      g.fillStyle = '#26323f'; g.fillRect(0, GY - 14, GX - 8, TH + 28);                // quai
      g.fillStyle = '#31404f'; for (let i = 0; i < 6; i++) g.fillRect(8, GY - 6 + i * 29, 22, 3);
      label('QUAI', 14, GY - 24, 11, '#8aa0b4', 800);
      hazard(GX - 16, GY - 8, 12, TH + 16);                                            // seuil des portes
      g.fillStyle = '#7d8b99'; rr(GX - 4, GY - 8, TW + 8, TH + 16, 4); g.fill();      // cadre
      g.fillStyle = '#1f2a35'; g.fillRect(GX, GY, TW, TH);                            // plancher
      g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1; g.beginPath();
      for (let x = 0; x <= COLS; x++) { g.moveTo(GX + x * CELL, GY); g.lineTo(GX + x * CELL, GY + TH); }
      for (let y = 0; y <= ROWS; y++) { g.moveTo(GX, GY + y * CELL); g.lineTo(GX + TW, GY + y * CELL); }
      g.stroke();
      g.fillStyle = '#2f6db0'; rr(GX + TW + 8, GY - 6, 88, TH + 12, 12); g.fill();            // cabine
      g.fillStyle = '#7fb7ea'; rr(GX + TW + 62, GY + 6, 26, TH - 12, 6); g.fill();
      g.fillStyle = '#1e4d80'; g.fillRect(GX + TW + 20, GY - 11, 22, 6); g.fillRect(GX + TW + 20, GY + TH + 5, 22, 6);
      g.fillStyle = '#3b4a59'; g.fillRect(GX + TW, GY - 8, 8, TH + 16);                     // paroi avant
      if (danger) { const gr = g.createLinearGradient(GX, 0, GX + 5 * CELL, 0); gr.addColorStop(0, 'rgba(224,82,82,.35)'); gr.addColorStop(1, 'rgba(224,82,82,0)'); g.fillStyle = gr; g.fillRect(GX, GY, 5 * CELL, TH); }

      // colis posés (groupés par identifiant pour dessiner les contours)
      const groups = new Map();
      for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) { const c = s.grid[y][x]; if (!c) continue; let G = groups.get(c.id); if (!G) { G = { color: c.color, cells: [] }; groups.set(c.id, G); } G.cells.push([x, y]); }
      groups.forEach(G => drawCells(G.cells, GX, GY, CELL, G.color));

      // livraison en cours (flash)
      if (s.anim) { const p = s.anim.t / s.anim.dur; g.save(); g.fillStyle = 'rgba(255,255,255,' + (0.85 * (1 - p) * (0.5 + 0.5 * Math.sin(p * 18))) + ')'; s.anim.cols.forEach(cx => g.fillRect(GX + cx * CELL, GY, CELL, TH)); g.restore(); }

      // colis en cours + fantôme
      if (s.cur) {
        const gx = game.ghostX();
        if (gx !== s.cur.x) drawCells(s.cur.cells, GX + gx * CELL, GY + s.cur.y * CELL, CELL, s.cur.color, { alpha: .26, dash: true, outline: '#ffffff' });
        g.save(); g.shadowColor = s.cur.color; g.shadowBlur = 14;
        drawCells(s.cur.cells, GX + s.cur.x * CELL, GY + s.cur.y * CELL, CELL, s.cur.color); g.restore();
        if (s.cur.x < 0 && s.lockAcc > 0) { const left = Math.max(0, DOCK_LOCK_MS - s.lockAcc); label('⚠ Voie bloquée ! Changez de voie (' + (left / 1000).toFixed(1).replace('.', ',') + ' s)', GX, GY - 56, 14, '#ff7b7b', 800); }
        const kd = KIND_BY_ID[s.cur.kind]; label(kd.name + ' · ' + kd.sub, GX, GY + TH + 40, 12.5, '#c3d0dc', 700);
      }
      label('→ sens du chargement : on remplit de la cabine vers les portes', GX + TW, GY + TH + 40, 12, '#7f93a7', 600, 'right'); g.textAlign = 'left';

      // panneaux du bas : suivant / réserve / commandes
      const py = 392, ph = 150;
      g.fillStyle = '#14212f'; rr(16, py, 392, ph, 12); g.fill(); rr(422, py, 160, ph, 12); g.fill(); rr(596, py, 488, ph, 12); g.fill();
      g.strokeStyle = '#2a3f55'; g.lineWidth = 1; rr(16, py, 392, ph, 12); g.stroke(); rr(422, py, 160, ph, 12); g.stroke(); rr(596, py, 488, ph, 12); g.stroke();
      label('SUIVANT', 30, py + 24, 12, '#8fa3b6', 800); label('RÉSERVE  (C)', 436, py + 24, 12, '#8fa3b6', 800); label('COMMANDES', 610, py + 24, 12, '#8fa3b6', 800);
      s.queue.slice(0, 3).forEach((id, i) => { const k = KIND_BY_ID[id], d = dims(k.cells), sz = 17 - i * 2; drawCells(normalize(k.cells), 36 + i * 120 + (66 - d.w * sz) / 2, py + 48 + (70 - d.h * sz) / 2, sz, k.color, { alpha: i ? .7 : 1 }); label(k.name, 36 + i * 120, py + 136, 11, i ? '#7f93a7' : '#d7e1ea', 700); });
      if (s.held) { const k = KIND_BY_ID[s.held], d = dims(k.cells), sz = 17; drawCells(normalize(k.cells), 436 + (120 - d.w * sz) / 2, py + 54 + (60 - d.h * sz) / 2, sz, k.color, { alpha: s.canHold ? 1 : .4 }); label(k.name, 436, py + 136, 11, '#d7e1ea', 700); }
      else label('vide', 436, py + 90, 13, '#5f7387', 600);
      const keys = [['↑ ↓', 'changer de voie'], ['→', 'avancer vite (+1 pt/case)'], ['← ou E / A', 'pivoter ↻ / ↺'], ['Espace', 'envoi direct (+2 pts/case)'], ['C', 'mettre en réserve'], ['P / Échap', 'pause']];
      keys.forEach((k, i) => { const cx = 610 + (i % 2) * 240, cy = py + 52 + Math.floor(i / 2) * 32; label(k[0], cx, cy, 12.5, '#ffb85c', 800); label(k[1], cx, cy + 14, 11.5, '#aebccb', 600); });

      // textes flottants
      for (const p of popups) { g.save(); g.globalAlpha = Math.max(0, p.life / p.max); label(p.text, p.x, p.y, p.size || 22, p.color || '#ffd36b', 800, 'center'); g.restore(); }
      g.textAlign = 'left';
      if (flash > 0) { g.fillStyle = 'rgba(255,255,255,' + Math.min(.35, flash) + ')'; g.fillRect(0, 0, W, H); }
      g.restore();
    }

    /* ---- Événements du moteur → sons / effets / fin de partie ---- */
    function consume() {
      for (const e of game.drainEvents()) {
        if (e.type === 'rotate') sfx.rotate();
        else if (e.type === 'hold') sfx.hold();
        else if (e.type === 'lock') { sfx.lock(); shake = 3; }
        else if (e.type === 'level') { sfx.level(); popups.push({ text: 'NIVEAU ' + e.level, x: W / 2, y: GY - 60, life: 1400, max: 1400, size: 28, color: '#7fd1ff' }); }
        else if (e.type === 'clear') {
          sfx.clear(e.n); flash = .3;
          const lab = e.n >= 4 ? 'QUADRUPLE !' : e.n === 3 ? 'TRIPLE' : e.n === 2 ? 'DOUBLE' : 'LIVRÉ';
          popups.push({ text: lab + '  +' + e.points, x: GX + TW / 2, y: GY + TH / 2, life: 1200, max: 1200, size: 26 });
          if (e.combo > 1) popups.push({ text: 'Combo ×' + e.combo, x: GX + TW / 2, y: GY + TH / 2 + 32, life: 1200, max: 1200, size: 18, color: '#9be3b0' });
          if (e.perfect) popups.push({ text: 'REMORQUE VIDE ! +1500', x: GX + TW / 2, y: GY + TH / 2 - 36, life: 1800, max: 1800, size: 24, color: '#ff9bd0' });
        } else if (e.type === 'end') { finishGame(e.result); }
      }
    }
    function frame(ts) {
      if (!alive) return;
      raf = root.requestAnimationFrame(frame);
      const dt = Math.min(100, last ? ts - last : 16); last = ts;
      const st = game.state.status;
      if (st === 'playing' || st === 'clearing') game.tick(dt);
      consume();
      for (let i = popups.length - 1; i >= 0; i--) { const p = popups[i]; p.life -= dt; p.y -= dt * .03; if (p.life <= 0) popups.splice(i, 1); }
      if (flash > 0) flash = Math.max(0, flash - dt / 900); if (shake > 0) shake = Math.max(0, shake - dt / 40);
      draw(ts);
    }

    /* ---- Panneaux (menu / pause / fin) ---- */
    const KEYS_HTML = '<div class="qa-truck-keys"><div><kbd>↑</kbd> <kbd>↓</kbd> changer de voie</div><div><kbd>→</kbd> avancer vite</div><div><kbd>←</kbd>/<kbd>E</kbd> pivoter ↻ · <kbd>A</kbd> ↺</div><div><kbd>Espace</kbd> envoi direct</div><div><kbd>C</kbd> réserve</div><div><kbd>P</kbd> / <kbd>Échap</kbd> pause</div></div>';
    function topTable(mode, highlightDate) {
      const list = loadScores(storage, uid, mode);
      if (!list.length) return '<p>Aucun score enregistré pour ce mode : à vous de jouer !</p>';
      return '<table class="qa-truck-top"><tr><th>#</th><th>Score</th><th>Colonnes</th><th>Palettes</th><th>Grade</th></tr>' +
        list.slice(0, 5).map((e, i) => '<tr' + (e.date === highlightDate ? ' class="me"' : '') + '><td>' + (i + 1) + '</td><td>' + e.score + '</td><td>' + e.columns + '</td><td>' + e.pallets + '</td><td>' + esc(e.grade) + '</td></tr>').join('') + '</table>';
    }
    function showMenu() {
      btnPause.disabled = true;
      panel.hidden = false;
      panel.innerHTML = '<div class="qa-truck-box"><h3>Chargez le camion !</h3>' +
        '<p>Les colis entrent par les portes (à gauche) et glissent vers la cabine (à droite). Complétez des colonnes pour les livrer, gagnez des points et gardez de la place : si un colis dépasse des portes, le camion est plein.</p>' +
        '<div class="qa-truck-modes">' + Object.keys(MODES).map(k => '<button type="button" class="qa-truck-mode" data-mode="' + k + '" aria-pressed="' + (prefs.mode === k) + '"><b>' + esc(MODES[k].label) + '</b><span>' + esc(MODES[k].desc) + '</span></button>').join('') + '</div>' +
        '<div class="qa-truck-row"><label>Niveau de départ <select data-level>' + [1, 2, 3, 4, 5, 6, 7, 8].map(n => '<option value="' + n + '"' + (prefs.level === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
        '<button type="button" class="qa-truck-btn primary" data-start>▶ Démarrer (Entrée)</button></div>' + KEYS_HTML +
        '<div data-top><b>Meilleurs scores — ' + esc(MODES[prefs.mode].label) + '</b>' + topTable(prefs.mode) + '</div></div>';
      panel.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { prefs.mode = b.dataset.mode; savePrefs(storage, uid, prefs); showMenu(); }));
      panel.querySelector('[data-level]').addEventListener('change', e => { prefs.level = +e.target.value || 1; savePrefs(storage, uid, prefs); });
      panel.querySelector('[data-start]').addEventListener('click', startGame);
      try { panel.querySelector('[data-start]').focus({ preventScroll: true }); } catch (_) {}
    }
    function showPause() {
      panel.hidden = false;
      panel.innerHTML = '<div class="qa-truck-box"><h3>⏸ Pause</h3><p>Le chronomètre est arrêté.</p><div class="qa-truck-row"><button type="button" class="qa-truck-btn primary" data-resume>Reprendre (P)</button><button type="button" class="qa-truck-btn" data-restart>Recommencer</button><button type="button" class="qa-truck-btn" data-quit>Terminer la partie</button></div>' + KEYS_HTML + '</div>';
      panel.querySelector('[data-resume]').addEventListener('click', togglePause);
      panel.querySelector('[data-restart]').addEventListener('click', startGame);
      panel.querySelector('[data-quit]').addEventListener('click', () => { panel.hidden = true; game.state.status = 'paused'; game.resume(); game.giveUp(); consume(); });
      try { panel.querySelector('[data-resume]').focus({ preventScroll: true }); } catch (_) {}
    }
    function finishGame(result) {
      const sm = game.summary(); lastResult = sm; btnPause.disabled = true;
      const entry = { score: sm.score, columns: sm.columns, pallets: sm.pallets, grade: sm.grade, seconds: sm.seconds, date: Date.now() };
      const rec = sm.score > 0 ? addScore(storage, uid, sm.mode, entry) : { rank: 0, best: false };
      if (result === 'won') sfx.win(); else sfx.over();
      const title = result === 'won' ? '🏁 Tournée réussie !' : result === 'time' ? '⏱ Temps écoulé' : result === 'quit' ? 'Partie terminée' : '🚛 Camion plein !';
      const sub = result === 'won' ? 'Bonus de rapidité : +' + sm.bonus + ' pts.' : result === 'time' ? 'Voici votre score sur 3 minutes.' : result === 'quit' ? 'Vous avez arrêté la tournée.' : 'Un colis dépasse encore des portes : impossible de fermer le camion.';
      setTimeout(() => {
        if (!alive) return;
        panel.hidden = false;
        panel.innerHTML = '<div class="qa-truck-box"><h3>' + title + '</h3><p>' + sub + '</p>' +
          '<div class="qa-truck-stats"><div class="qa-truck-stat"><b>' + sm.score + '</b><span>Score</span></div><div class="qa-truck-stat"><b>' + sm.columns + '</b><span>Colonnes livrées</span></div><div class="qa-truck-stat"><b>' + String(sm.mpl).replace('.', ',') + ' m</b><span>Mètres linéaires</span></div><div class="qa-truck-stat"><b>' + sm.pallets + '</b><span>Palettes chargées</span></div><div class="qa-truck-stat"><b>×' + sm.bestCombo + '</b><span>Meilleur combo</span></div><div class="qa-truck-stat"><b>' + fmtTime(sm.seconds * 1000) + '</b><span>Durée</span></div></div>' +
          '<div><span class="qa-truck-badge">Grade ' + sm.rank + '/' + gradeFor(0).max + ' · ' + esc(sm.grade) + '</span>' + (rec.best ? ' <span class="qa-truck-badge" style="background:#2fa36b">🏆 Nouveau record !</span>' : rec.rank ? ' <span class="qa-truck-badge" style="background:#3b79c4">Top ' + rec.rank + '</span>' : '') + '</div>' +
          '<div><b>Meilleurs scores — ' + esc(MODES[sm.mode].label) + '</b>' + topTable(sm.mode, entry.date) + '</div>' +
          '<div class="qa-truck-row"><button type="button" class="qa-truck-btn primary" data-again>↻ Rejouer (Entrée)</button><button type="button" class="qa-truck-btn" data-menu>Menu</button><button type="button" class="qa-truck-btn" data-close>Fermer</button></div></div>';
        panel.querySelector('[data-again]').addEventListener('click', startGame);
        panel.querySelector('[data-menu]').addEventListener('click', () => { game = createGame({ mode: prefs.mode, startLevel: prefs.level }); showMenu(); });
        panel.querySelector('[data-close]').addEventListener('click', close);
        try { panel.querySelector('[data-again]').focus({ preventScroll: true }); } catch (_) {}
      }, result === 'quit' ? 0 : 700);
    }
    function startGame() {
      ensureAudio(); if (actx && actx.state === 'suspended') actx.resume();
      game = createGame({ mode: prefs.mode, startLevel: prefs.level, seed: (Date.now() ^ (Math.random() * 1e9)) & 0x7fffffff });
      popups.length = 0; lastResult = null; panel.hidden = true; try { if (document.activeElement && ov.contains(document.activeElement)) document.activeElement.blur(); } catch (_) {} btnPause.disabled = false; btnPause.textContent = '⏸ Pause'; last = 0;
      game.start(); consume();
    }
    function togglePause() {
      const st = game.state.status;
      if (st === 'playing') { game.pause(); btnPause.textContent = '▶ Reprendre'; showPause(); }
      else if (st === 'paused') { game.resume(); btnPause.textContent = '⏸ Pause'; panel.hidden = true; last = 0; try { if (document.activeElement && ov.contains(document.activeElement)) document.activeElement.blur(); } catch (_) {} }
    }

    /* ---- Clavier ---- */
    const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Escape']);
    function onKeyDown(e) {
      if (!alive) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;                  // laisse passer les raccourcis de l'application
      const st = game.state.status, k = e.key, lk = k.length === 1 ? k.toLowerCase() : k;
      const tag = e.target && e.target.tagName;
      if (st === 'ready' || st === 'over') {
        if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
        if (k === 'Enter' && tag !== 'BUTTON' && tag !== 'SELECT') { e.preventDefault(); e.stopPropagation(); startGame(); }
        return;
      }
      if (GAME_KEYS.has(k) || ['e', 'a', 'c', 'p'].includes(lk) || k === 'Shift') { e.stopPropagation(); }
      if (st === 'paused') { if (lk === 'p' || k === 'Escape') { e.preventDefault(); togglePause(); } return; }
      if (st !== 'playing') return;
      switch (true) {
        case k === 'ArrowUp': e.preventDefault(); game.move(-1); break;
        case k === 'ArrowDown': e.preventDefault(); game.move(1); break;
        case k === 'ArrowRight': e.preventDefault(); game.setSoft(true); break;
        case k === 'ArrowLeft' && !e.repeat: e.preventDefault(); game.rotate(1); break;
        case lk === 'e' && !e.repeat: e.preventDefault(); game.rotate(1); break;
        case lk === 'a' && !e.repeat: e.preventDefault(); game.rotate(-1); break;
        case k === ' ' && !e.repeat: e.preventDefault(); game.hardDrop(); break;
        case (lk === 'c' || k === 'Shift') && !e.repeat: e.preventDefault(); game.hold(); break;
        case (lk === 'p' || k === 'Escape') && !e.repeat: e.preventDefault(); togglePause(); break;
        default: break;
      }
      consume();
    }
    function onKeyUp(e) { if (e.key === 'ArrowRight') game.setSoft(false); }
    function autoPause() { if (alive && game.state.status === 'playing') togglePause(); }
    const onVis = () => { if (document.hidden) autoPause(); };

    /* ---- Cycle de vie ---- */
    async function close() {
      if (!alive) return; alive = false;
      try { root.cancelAnimationFrame(raf); } catch (_) {}
      root.removeEventListener('keydown', onKeyDown, true); root.removeEventListener('keyup', onKeyUp, true);
      root.removeEventListener('blur', autoPause); document.removeEventListener('visibilitychange', onVis);
      try { if (actx) actx.close(); } catch (_) {}
      ov.remove();
      if (root.QA_TRUCK_GAME && root.QA_TRUCK_GAME.active === handle) root.QA_TRUCK_GAME.active = null;
      if (root.__QA_GAME_CLOSE__ === closeFn) root.__QA_GAME_CLOSE__ = prevClose;
      const saved = restoreViews || root.__QA_GAME_VIEW_STATE__; root.__QA_GAME_VIEW_STATE__ = null;
      try { if (saved && root.qaDashdocView && root.qaDashdocView.restore) await root.qaDashdocView.restore(saved); } catch (_) {}
      if (typeof opts.onClose === 'function') { try { opts.onClose(); } catch (_) {} }
    }
    const closeFn = () => { close(); };
    btnSound.addEventListener('click', () => { prefs.sound = !prefs.sound; savePrefs(storage, uid, prefs); ensureAudio(); if (actx && actx.state === 'suspended') actx.resume(); refreshSoundBtn(); if (prefs.sound) tone(660, .08, 'triangle', .06); });
    btnPause.addEventListener('click', togglePause);
    ov.querySelector('[data-a="close"]').addEventListener('click', close);
    root.addEventListener('keydown', onKeyDown, true); root.addEventListener('keyup', onKeyUp, true);
    root.addEventListener('blur', autoPause); document.addEventListener('visibilitychange', onVis);
    root.__QA_GAME_CLOSE__ = closeFn; root.__QA_GAME_VIEW_STATE__ = root.__QA_GAME_VIEW_STATE__ || null;
    restoreViews = root.__QA_GAME_VIEW_STATE__ || null;
    if (!restoreViews && root.qaDashdocView && root.qaDashdocView.state) { Promise.resolve(root.qaDashdocView.state()).then(v => { if (alive && !restoreViews) restoreViews = v || null; }).catch(() => {}); }

    const handle = { close, get game() { return game; }, startGame, togglePause, get lastResult() { return lastResult; } };
    root.QA_TRUCK_GAME.active = handle;
    showMenu();
    raf = root.requestAnimationFrame(frame);
    return handle;
  }

  const api = { open, createGame, KINDS, MODES, COLS, ROWS, CELL_M, rotateCells, canPlace, findFullColumns, collapseColumns, clearPoints, gravityInterval, gradeFor, mulberry32, loadScores, addScore, loadPrefs, savePrefs, normalize, dims, emptyGrid, active: null };
  return api;
});
