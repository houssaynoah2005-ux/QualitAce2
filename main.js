const { app, BrowserWindow, WebContentsView, ipcMain, net, safeStorage, shell, Menu, dialog, clipboard } = require('electron');
app.setName("QualitAce V30 RC");
const os = require('os');
const path = require('path');
const fs = require('fs');
const qa30Safety = require('./app/v30/services/safety');
const qa30Local = path.join(app.getPath('userData'), 'qa30-safety');
const qa30Backups = path.join(qa30Local, 'backups');
const { execFile } = require('child_process');

// Dossier où sont stockées les données (historique, dépôt, répertoire, thème).
// Sous Windows : C:\Users\<toi>\AppData\Roaming\QualitAce\qualitace-data
const dataDir = path.join(app.getPath('userData'), 'qualitace-data');
let mainWindow = null;
let dashdocView = null;
let dashdocVisible = false;
let mapsView = null;
let mapsVisible = false;
let dashdocAttached = false;
let mapsAttached = false;
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Dossier partagé (OneDrive / SharePoint) : quand il est choisi dans l'appli, toutes les
// données QualitAce y sont lues et écrites au lieu du dossier local de ce PC.
// Le choix est propre à chaque PC (fichier qualitace-config.json, jamais partagé).
// La clé API Dashdoc (secrets.json) reste toujours sur le PC.
const configFile = path.join(app.getPath('userData'), 'qualitace-config.json');
function readCfg() { try { return JSON.parse(fs.readFileSync(configFile, 'utf-8')); } catch (e) { return {}; } }
let sharedDir = readCfg().sharedDir || null;
function rootDir() { return sharedDir || dataDir; }

function keyToFilePath(key) {
  // Un fichier .json par clé de stockage (une clé par collection : historique,
  // dépôt et répertoire, séparés fournisseur/client, plus le thème).
  const safe = String(key).replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(rootDir(), safe + '.json');
}

// Ces trois canaux reproduisent exactement l'API synchrone de localStorage
// (getItem / setItem / removeItem), mais lisent et écrivent de vrais fichiers
// sur le disque : plus aucune limite de taille liée au navigateur.
ipcMain.on('storage-get', (event, key) => {
  try {
    if (!trusted(event)) { event.returnValue = null; return; }
    const filePath = keyToFilePath(key);
    if (fs.existsSync(filePath)) {
      event.returnValue = fs.readFileSync(filePath, 'utf-8');
    } else {
      event.returnValue = null;
    }
  } catch (e) {
    event.returnValue = null;
  }
});

// Écriture sûre : on écrit d'abord un fichier temporaire, puis on remplace l'ancien.
// Une coupure pendant l'écriture ne peut donc pas laisser un fichier à moitié écrit.
function writeAtomic(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data, 'utf-8');
  fs.renameSync(tmp, file);
}
// Seule la page de l'application (fichier local) a le droit d'appeler ces fonctions.

// Export Annuaire hors-ligne : générateur XLSX minimal (sans dépendance native).
// Le classeur est construit en XML puis compressé avec zlib, ce qui reste compatible
// avec l'application packagée et évite d'introduire nodeIntegration dans le renderer.
const zlib = require('zlib');
function xesc(v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;'); }
function excelText(v) {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}
function crc32(buf) { let c=0xffffffff; for (const b of buf) { c ^= b; for(let k=0;k<8;k++) c=(c>>>1)^((c&1)?0xedb88320:0); } return (c^0xffffffff)>>>0; }
function u32(n){ const b=Buffer.alloc(4); b.writeUInt32LE(n>>>0); return b; }
function zipStore(files) {
  const chunks=[], central=[]; let off=0;
  for (const [name, data] of Object.entries(files)) {
    const nb=Buffer.from(name), body=Buffer.from(data), crc=crc32(body);
    const h=Buffer.alloc(30+nb.length); h.writeUInt32LE(0x04034b50,0); h.writeUInt16LE(20,4); h.writeUInt32LE(crc,14); h.writeUInt32LE(body.length,18); h.writeUInt32LE(body.length,22); h.writeUInt16LE(nb.length,26); nb.copy(h,30); chunks.push(Buffer.concat([h,body]));
    const c=Buffer.alloc(46+nb.length); c.writeUInt32LE(0x02014b50,0); c.writeUInt16LE(20,4); c.writeUInt16LE(20,6); c.writeUInt32LE(crc,16); c.writeUInt32LE(body.length,20); c.writeUInt32LE(body.length,24); c.writeUInt16LE(nb.length,28); c.writeUInt32LE(off,42); nb.copy(c,46); central.push(c); off+=h.length+body.length;
  }
  const cd=Buffer.concat(central), end=Buffer.alloc(22); end.writeUInt32LE(0x06054b50,0); end.writeUInt16LE(central.length,8); end.writeUInt16LE(central.length,10); end.writeUInt32LE(cd.length,12); end.writeUInt32LE(off,16); return Buffer.concat([...chunks,cd,end]);
}
function annuaireXlsx(rows, meta) {
  const headers=['Type','Entreprise','Adresse complète','CP','Ville','Pays','Téléphone entreprise','E-mail entreprise','SIRET / TVA','Autres infos','Contact','Fonction','E-mail contact','Téléphone / mobile','Autres infos contact'];
  const escCell=(v,style=0)=>'<c t="inlineStr" s="'+style+'"><is><t xml:space="preserve">'+xesc(excelText(v))+'</t></is></c>';
  const row=(cells,style=0)=>'<row>'+cells.map(v=>escCell(v,style)).join('')+'</row>';
  let xmlRows='<row ht="26" customHeight="1">'+escCell('Annuaire QualitAce — export du '+meta.date+' ('+meta.companies+' entreprise(s), '+meta.contacts+' contact(s))',3)+'</row>';
  xmlRows+='<row>'+escCell('Filtres actifs : '+(meta.filters||'aucun'),4)+'</row>';
  xmlRows+='<row>'+headers.map(h=>escCell(h,1)).join('')+'</row>';
  for(const r of rows){ const c=r.company||{}; xmlRows+=row(['Entreprise',c.name,c.address,c.postcode,c.city,c.country,c.phone,c.email,[c.siret,c.vat].filter(Boolean).join(' / '),c.notes||c.web||'','','','','',''],2); for(const p of (c.people||[])) xmlRows+=row(['Contact','', '', '', '', '', '', '', '', '',[p.first,p.last].filter(Boolean).join(' '),p.role,p.email,p.phone,[p.zone,p.notes].filter(Boolean).join(' / ')],5); }
  const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts><font><sz val="11"/><name val="Aptos"/></font><font><b/><sz val="11"/><name val="Aptos"/></font><font><b/><sz val="14"/><name val="Aptos Display"/></font><font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Aptos Display"/></font></fonts><fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F1"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF2F8"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F4E78"/></patternFill></fill></fills><borders><border/><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border></borders><cellXfs><xf numFmtId="0"/><xf numFmtId="0" applyFont="1" applyFill="1" fillId="1" applyBorder="1" borderId="1"/><xf numFmtId="0" applyFill="1" fillId="2" applyBorder="1" borderId="1"/><xf numFmtId="0" applyFont="1" applyFill="1" fillId="3"/><xf numFmtId="0" applyFill="1" fillId="2" applyBorder="1" borderId="1" applyAlignment="1"><alignment wrapText="1"/></xf><xf numFmtId="0" applyBorder="1" borderId="1" applyAlignment="1"><alignment indent="1" wrapText="1"/></xf></cellXfs></styleSheet>'
  const sheet='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols>'+[14,28,32,12,20,16,22,30,22,28,24,22,30,22,30].map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+xmlRows+'</sheetData><autoFilter ref="A3:O'+(3+rows.reduce((n,r)=>n+1+(r.company.people||[]).length,0))+'"/><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/></worksheet>'
  const wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Annuaire" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const rel='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const root='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  return zipStore({'[Content_Types].xml':ct,'_rels/.rels':root,'xl/workbook.xml':wb,'xl/_rels/workbook.xml.rels':rel,'xl/worksheets/sheet1.xml':sheet,'xl/styles.xml':styles});
}
ipcMain.handle('annuaire-export-xlsx', async (event, payload) => {
  if (!trusted(event)) return {ok:false,error:'Accès refusé'};
  try { if(!payload || !Array.isArray(payload.rows) || !payload.rows.length) return {ok:false,error:'Aucun contact à exporter'}; if(payload.rows.length>10000) return {ok:false,error:'Export trop volumineux'};
    const rows=payload.rows.map(r=>{ if(!r||!r.company||typeof r.company.name!=='string') throw new Error('Données d’entreprise invalides'); const c=JSON.parse(JSON.stringify(r.company)); c.people=Array.isArray(c.people)?c.people.slice(0,100):[]; return {company:c}; });
    const now=new Date(), date=now.toISOString().slice(0,10), meta={date,companies:rows.length,contacts:rows.reduce((n,r)=>n+r.company.people.length,0),filters:String(payload.filters||'').slice(0,500)};
    const result=await dialog.showSaveDialog(mainWindow,{title:'Exporter l’Annuaire en Excel',defaultPath:path.join(app.getPath('documents'),'Annuaire_QualitAce_'+date+'.xlsx'),filters:[{name:'Classeur Excel',extensions:['xlsx']}],properties:['createDirectory','showOverwriteConfirmation']}); if(result.canceled||!result.filePath)return {ok:false,canceled:true};
    fs.writeFileSync(result.filePath,annuaireXlsx(rows,meta)); return {ok:true,path:result.filePath,companies:meta.companies,contacts:meta.contacts};
  } catch(e){ return {ok:false,error:String(e.message||e)}; }
});

function trusted(event) {
  try { const u = (event.senderFrame && event.senderFrame.url) || ''; return u.startsWith('file://'); } catch (e) { return false; }
}

ipcMain.on('storage-set', (event, key, value) => {
  try {
    if (!trusted(event)) { event.returnValue = false; return; }
    writeAtomic(keyToFilePath(key), String(value));
    try { qa30Safety.audit(qa30Local, String(key), "écriture"); } catch (e) { console.error("Audit V30", e.message); }
    event.returnValue = true;
  } catch (e) {
    event.returnValue = false;
  }
});

ipcMain.on('storage-remove', (event, key) => {
  try {
    if (!trusted(event)) { event.returnValue = false; return; }
    const filePath = keyToFilePath(key);
    if (fs.existsSync(filePath)) { fs.unlinkSync(filePath); try { qa30Safety.audit(qa30Local, String(key), "suppression"); } catch (e) { console.error("Audit V30", e.message); } }
    event.returnValue = true;
  } catch (e) {
    event.returnValue = false;
  }
});


// Raccourcis Dashdoc : préférences dédiées, validées dans le processus principal.
const DASHDOC_SHORTCUT_DEFAULTS = {
  toggle: 'Ctrl+Shift+D',
  close: 'Escape'
};
function normalizeDashdocShortcuts(value) {
  const v = value && typeof value === 'object' ? value : {};
  const out = {};
  Object.keys(DASHDOC_SHORTCUT_DEFAULTS).forEach(k => {
    const x = String(v[k] || DASHDOC_SHORTCUT_DEFAULTS[k]).trim();
    out[k] = x || DASHDOC_SHORTCUT_DEFAULTS[k];
  });
  return out;
}
function readDashdocShortcuts() {
  try { return normalizeDashdocShortcuts(JSON.parse(fs.readFileSync(keyToFilePath('dashdoc-shortcuts'), 'utf8'))); }
  catch (_) { return Object.assign({}, DASHDOC_SHORTCUT_DEFAULTS); }
}
function validDashdocShortcuts(value) {
  const v = normalizeDashdocShortcuts(value);
  if (v.toggle.toLowerCase() === v.close.toLowerCase()) return false;
  return v;
}
ipcMain.handle('dashdoc-shortcuts-get', (event) => trusted(event) ? readDashdocShortcuts() : Object.assign({}, DASHDOC_SHORTCUT_DEFAULTS));
ipcMain.handle('dashdoc-shortcuts-set', (event, value) => {
  if (!trusted(event)) return { ok: false, error: 'Refusé' };
  const v = validDashdocShortcuts(value);
  if (!v) return { ok: false, error: 'Chaque raccourci doit être unique.' };
  try { writeAtomic(keyToFilePath('dashdoc-shortcuts'), JSON.stringify(v)); return { ok: true, shortcuts: v }; }
  catch (e) { return { ok: false, error: 'Impossible d’enregistrer les raccourcis.' }; }
});
ipcMain.handle('dashdoc-shortcuts-reset', (event) => {
  if (!trusted(event)) return { ok: false, error: 'Refusé' };
  try { writeAtomic(keyToFilePath('dashdoc-shortcuts'), JSON.stringify(DASHDOC_SHORTCUT_DEFAULTS)); return { ok: true, shortcuts: Object.assign({}, DASHDOC_SHORTCUT_DEFAULTS) }; }
  catch (e) { return { ok: false, error: 'Impossible de réinitialiser les raccourcis.' }; }
});

// ---------------------------------------------------------------------------
// Connexion à l'API Dashdoc. Les appels partent d'ici (processus principal) et
// non de la page : Dashdoc n'accepte pas les appels directs d'une page web.
// net.fetch utilise la configuration réseau et le proxy de Windows.
// Par sécurité, seules les adresses dashdoc.eu / dashdoc.com sont autorisées.
// ---------------------------------------------------------------------------
ipcMain.handle('dashdoc-request', async (event, url, token) => {
  if (!trusted(event)) return { ok: false, status: 0, error: 'Refusé' };
  try {
    const u = new URL(String(url));
    if (u.protocol !== 'https:' || !/(^|\.)dashdoc\.(eu|com)$/.test(u.hostname)) {
      return { ok: false, status: 0, error: 'Adresse non autorisée : ' + u.hostname };
    }
    const r = await net.fetch(u.toString(), {
      method: 'GET',
      headers: { 'Authorization': 'Token ' + String(token || ''), 'Accept': 'application/json' }
    });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    return { ok: r.ok, status: r.status, data, error: r.ok ? null : text.slice(0, 300) };
  } catch (e) {
    return { ok: false, status: 0, error: String((e && e.message) || e) };
  }
});

// Coffre pour la clé API : chiffrée avec le compte Windows (safeStorage / DPAPI),
// enregistrée dans secrets.json à côté des données. Jamais en clair sur le disque
// quand le chiffrement est disponible.
const secretsFile = path.join(dataDir, 'secrets.json');
function readSecrets() {
  try { return JSON.parse(fs.readFileSync(secretsFile, 'utf-8')); } catch (e) { return {}; }
}
ipcMain.handle('secret-get', (event, key) => {
  if (!trusted(event)) return '';
  const s = readSecrets()[key];
  if (!s) return '';
  try {
    if (s.enc && safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(Buffer.from(s.v, 'base64'));
    return s.enc ? '' : Buffer.from(s.v, 'base64').toString('utf-8');
  } catch (e) { return ''; }
});
ipcMain.handle('secret-set', (event, key, value) => {
  if (!trusted(event)) return false;
  try {
    const all = readSecrets();
    if (!value) { delete all[key]; }
    else if (safeStorage.isEncryptionAvailable()) { all[key] = { enc: true, v: safeStorage.encryptString(String(value)).toString('base64') }; }
    else { all[key] = { enc: false, v: Buffer.from(String(value), 'utf-8').toString('base64') }; }
    writeAtomic(secretsFile, JSON.stringify(all));
    return true;
  } catch (e) { return false; }
});

// Registres officiels d'entreprises (classement des clients par domaine) :
// annuaire France (recherche-entreprises.api.gouv.fr) et registre belge (cbeapi.be).
// Seuls ces sites sont autorisés.
const OPEN_HOSTS = [/(^|\.)recherche-entreprises\.api\.gouv\.fr$/, /(^|\.)cbeapi\.be$/, /(^|\.)geocoding-api\.open-meteo\.com$/];
ipcMain.handle('web-request', async (event, url, headers) => {
  if (!trusted(event)) return { ok: false, status: 0, error: 'Refusé' };
  try {
    const u = new URL(String(url));
    if (u.protocol !== 'https:' || !OPEN_HOSTS.some(rx => rx.test(u.hostname))) return { ok: false, status: 0, error: 'Adresse non autorisée : ' + u.hostname };
    const h = { 'Accept': 'application/json' };
    Object.keys(headers || {}).forEach(k => { if (/^(authorization|accept)$/i.test(k)) h[k] = String(headers[k]); });
    const r = await net.fetch(u.toString(), { method: 'GET', headers: h });
    const text = await r.text();
    let data = null; try { data = JSON.parse(text); } catch (e) { data = null; }
    return { ok: r.ok, status: r.status, data, error: r.ok ? null : text.slice(0, 300) };
  } catch (e) { return { ok: false, status: 0, error: String((e && e.message) || e) }; }
});
// Ouvre une recherche dans le navigateur habituel (bouton « Rechercher »). Uniquement des adresses https.
const SEARCH_HOSTS = ['www.google.com', 'duckduckgo.com', 'www.bing.com', 'www.qwant.com', 'www.ecosia.org'];
const EMBED_HOSTS = [/^(www\.)?google\.com$/];
ipcMain.handle('open-external', async (event, url) => {
  if (!trusted(event)) return false;
  try {
    const u = new URL(String(url));
    // E-mail : ouvre la messagerie par défaut (Outlook) avec le destinataire pré-rempli.
    if (u.protocol === 'mailto:') { const recipients = decodeURIComponent(u.pathname).split(/[;,]/).map(x => x.trim()).filter(Boolean); const hasBcc = u.searchParams.has('bcc'); if ((!recipients.length && !hasBcc) || recipients.some(x => !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(x))) return false; await shell.openExternal(u.toString()); return true; }
    if (u.protocol !== 'https:' || SEARCH_HOSTS.indexOf(u.hostname) === -1) return false;
    await shell.openExternal(u.toString()); return true;
  } catch (e) { return false; }
});

// Envoi groupé Outlook sans mailto (qui tronque les longues listes de CCI).
ipcMain.handle('send-bulk-mail', async (event, payload) => {
  if (!trusted(event)) return { ok: false, method: 'none', error: 'Refusé' };
  const p = payload && typeof payload === 'object' ? payload : {};
  const emails = Array.isArray(p.emails) ? p.emails.map(x => String(x).trim()).filter(Boolean) : [];
  const subject = String(p.subject || 'Demande de transport').replace(/[\r\n]/g, ' ').slice(0, 500);
  const body = String(p.body || '').replace(/\r\n/g, '\n').slice(0, 100000);
  const html = String(p.html || '').slice(0, 300000);
  const mode = p.mode === 'html' ? 'html' : 'plain';
  if (!emails.length) return { ok: false, method: 'none', error: 'Aucune adresse' };
  const bcc = emails.join('; ');
  // Windows + Outlook installé : COM crée un brouillon avec tous les destinataires en CCI.
  if (process.platform === 'win32') {
    try {
      const ps = "$ErrorActionPreference='Stop'; $o=New-Object -ComObject Outlook.Application; $m=$o.CreateItem(0); $m.BCC=$args[0]; $m.Subject=$args[1]; $m.Body=$args[2]; $m.Display($false); Write-Output 'com'";
      await new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps, bcc, subject, body], { timeout: 15000, windowsHide: true }, (err) => err ? reject(err) : resolve()));
      return { ok: true, method: 'Outlook COM', count: emails.length };
    } catch (_) { /* fallback .eml ci-dessous */ }
  }
  // Fallback portable : .eml HTML pour conserver les styles dans Outlook.
  try {
    const file = path.join(os.tmpdir(), 'qualitace2-mail-' + Date.now() + '-' + process.pid + '-' + Math.random().toString(36).slice(2, 10) + '.eml');
    const safe = v => v.replace(/[\r\n]/g, ' ');
    const isHtml = mode === 'html' && html;
    const contentType = isHtml ? 'text/html' : 'text/plain';
    const content = isHtml ? html : body;
    const eml = 'Date: ' + new Date().toUTCString() + '\r\n' +
      'X-Unsent: 1\r\nMIME-Version: 1.0\r\nContent-Type: ' + contentType + '; charset="utf-8"\r\n' +
      'Content-Transfer-Encoding: 8bit\r\nTo: \r\n' + 'Bcc: ' + safe(bcc) + '\r\n' +
      'Subject: ' + safe(subject) + '\r\n\r\n' + content.replace(/\r?\n/g, '\r\n') + '\r\n';
    fs.writeFileSync(file, eml, 'utf8');
    const openError = await shell.openPath(file);
    if (!openError) return { ok: true, method: isHtml ? 'fichier .eml HTML' : 'fichier .eml', count: emails.length };
    if (isHtml) { clipboard.write({ html, text: body }); return { ok: true, method: 'clipboard', count: emails.length, warning: openError }; }
    return { ok: false, method: 'mailto', count: emails.length, error: openError };
  } catch (e) {
    if (mode === 'html' && html) { try { clipboard.write({ html, text: body }); return { ok: true, method: 'clipboard', count: emails.length }; } catch (_) {} }
    return { ok: false, method: 'mailto', count: emails.length, error: String(e.message || e) };
  }
});

// ---------------------------------------------------------------------------
// Géocodage mondial Nominatim : uniquement dans le processus principal.
// Une file séquentielle et un cache JSON persistent limitent strictement la charge.
// ---------------------------------------------------------------------------
const geoCacheFile = path.join(dataDir, 'geocode-cache.json');
let geoCache = {};
try { geoCache = JSON.parse(fs.readFileSync(geoCacheFile, 'utf8')) || {}; } catch (_) {}
let geoQueue = Promise.resolve();
let lastNominatimAt = 0;
function geoKey(v) { return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function saveGeoCache() { try { writeAtomic(geoCacheFile, JSON.stringify(geoCache)); } catch (_) {} }
function queueGeo(key, query) {
  if (geoCache[key]) return Promise.resolve(geoCache[key]);
  geoQueue = geoQueue.then(async () => {
    if (geoCache[key]) return geoCache[key];
    const wait = Math.max(0, 1100 - (Date.now() - lastNominatimAt));
    if (wait) await new Promise(r => setTimeout(r, wait));
    try {
      const u = new URL('https://nominatim.openstreetmap.org/search');
      u.searchParams.set('q', query); u.searchParams.set('format', 'jsonv2'); u.searchParams.set('limit', '1');
      const r = await net.fetch(u.toString(), { headers: { 'Accept': 'application/json', 'User-Agent': 'QualitAce/1.0 (geocoding; contact ACE-TRANS)' } });
      lastNominatimAt = Date.now();
      if (!r.ok) return null;
      const a = await r.json(); const x = Array.isArray(a) ? a[0] : null;
      if (!x || !isFinite(+x.lat) || !isFinite(+x.lon)) return null;
      const value = { lat: +x.lat, lon: +x.lon, label: x.display_name || query };
      geoCache[key] = value; saveGeoCache(); return value;
    } catch (_) { lastNominatimAt = Date.now(); return null; }
  });
  return geoQueue;
}
ipcMain.handle('geocode-place', async (event, place) => {
  if (!trusted(event)) return null;
  const p = place && typeof place === 'object' ? place : {};
  const city = String(p.city || '').trim(), postcode = String(p.postcode || '').trim(), country = String(p.country || '').trim();
  const key = geoKey([city, postcode, country].filter(Boolean).join('|'));
  if (!key) return null;
  if (geoCache[key]) return geoCache[key];
  return queueGeo(key, [city, postcode, country].filter(Boolean).join(', '));
});
ipcMain.handle('geocode-stats', (event) => trusted(event) ? { cached: Object.keys(geoCache).length } : { cached: 0 });

// ---------------------------------------------------------------------------
// Vue Dashdoc conservée en mémoire lors d'une réduction.
// ---------------------------------------------------------------------------
function integrationBounds(kind) {
  const b = mainWindow.getContentBounds();
  const min = 420;
  const width = Math.max(min, b.width - 236);
  return { x: 236, y: 0, width, height: b.height };
}
async function toggleIntegration(event, kind, url) {
  if (!trusted(event) || !mainWindow) return { ok: false };
  const isMaps = kind === 'maps';
  const host = isMaps ? 'www.google.com' : 'app.dashdoc.eu';
  const requested = new URL(String(url || ('https://' + host + '/')));
  const allowed = isMaps ? EMBED_HOSTS.some(rx => rx.test(requested.hostname)) : /(^|\.)dashdoc\.(eu|com)$/.test(requested.hostname);
  if (requested.protocol !== 'https:' || !allowed) return { ok: false, error: 'Adresse intégrée non autorisée' };
  let view = isMaps ? mapsView : dashdocView;
  let visible = isMaps ? mapsVisible : dashdocVisible;
  const other = isMaps ? dashdocView : mapsView;
  if (visible) {
    hideIntegrationView(view);
    if (isMaps) mapsVisible = false; else dashdocVisible = false;
    emitIntegrationState(); return Object.assign({ ok: true, visible: false }, integrationState());
  }
  if (other) { hideIntegrationView(other); if (isMaps) dashdocVisible = false; else mapsVisible = false; }
  if (!view) {
    view = new WebContentsView({ webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
    mainWindow.contentView.addChildView(view);
    if (isMaps) mapsAttached = true; else dashdocAttached = true;
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await view.webContents.loadURL(requested.toString());
    if (isMaps) mapsView = view; else dashdocView = view;
  }
  const attached = isMaps ? mapsAttached : dashdocAttached;
  if (!attached) { mainWindow.contentView.addChildView(view); if (isMaps) mapsAttached = true; else dashdocAttached = true; }
  view.setBounds(integrationBounds(kind));
  if (isMaps) mapsVisible = true; else dashdocVisible = true;
  emitIntegrationState(); return Object.assign({ ok: true, visible: true }, integrationState());
}
function integrationState() { return { dashdoc: !!dashdocVisible, maps: !!mapsVisible }; }
function emitIntegrationState() { if (mainWindow && mainWindow.webContents) mainWindow.webContents.send('integration-state', integrationState()); }
function hideIntegrationView(view) { try { if (!view || !mainWindow) return; const isMaps = view === mapsView; const attached = isMaps ? mapsAttached : dashdocAttached; if (attached) { mainWindow.contentView.removeChildView(view); if (isMaps) mapsAttached = false; else dashdocAttached = false; } } catch (_) { /* Masquage sans journal de contenu ou de données. */ } }
function reduceIntegrations() { hideIntegrationView(dashdocView); hideIntegrationView(mapsView); dashdocVisible = mapsVisible = false; emitIntegrationState(); return Object.assign({ok:true}, integrationState()); }
ipcMain.handle('integration-state-get', (event) => trusted(event) ? integrationState() : {dashdoc:false,maps:false});
ipcMain.handle('integration-state-restore', async (event, state) => {if(!trusted(event))return {ok:false};const old=state&&typeof state==='object'?state:{};if(old.dashdoc&&!dashdocVisible){const r=await toggleIntegration(event,'dashdoc','https://app.dashdoc.eu/');if(!r.ok)return r;}if(old.maps&&!mapsVisible){const r=await toggleIntegration(event,'maps','https://www.google.com/maps/');if(!r.ok)return r;}return Object.assign({ok:true},integrationState())});
ipcMain.handle('dashdoc-toggle', (event, url) => toggleIntegration(event, 'dashdoc', url));
ipcMain.handle('dashdoc-reduce', (event) => trusted(event) ? reduceIntegrations() : {ok:false});
ipcMain.handle('dashdoc-hide', (event) => { if (!trusted(event)) return {ok:false}; hideIntegrationView(dashdocView); dashdocVisible = false; emitIntegrationState(); return {ok:true, dashdoc:false, maps:!!mapsVisible}; });
ipcMain.handle('dashdoc-read-dom', async (event) => {
  if (!trusted(event) || !dashdocView || !dashdocVisible) return { ok:false, error:'Dashdoc non affiché' };
  try {
    const url = dashdocView.webContents.getURL();
    if (!/^https:\/\/(?:[^/]+\.)?dashdoc\.(?:eu|com)(?:\/|$)/i.test(url)) return { ok:false, error:'Origine Dashdoc non autorisée' };
    const result = await dashdocView.webContents.executeJavaScript(String.raw`(() => {
      try {
        const root = document.documentElement;
        if (!root) return { ok:false, error:'Document Dashdoc indisponible', rows:[] };
        const clean = value => String(value || '').replace(/\u00a0/g, ' ').replace(/[\t\r\f ]+/g, ' ').trim();
        const norm = value => clean(value).toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '');
        const result = [];
        const tables = Array.from(document.querySelectorAll('table'));
        for (const table of tables) {
          let head = Array.from(table.querySelectorAll('thead th, thead td')).map(x => clean(x.innerText || x.textContent));
          const trs = Array.from(table.querySelectorAll('tbody tr'));
          if (!head.length) {
            const first = table.querySelector('tr');
            if (first) head = Array.from(first.querySelectorAll('th,td')).map(x => clean(x.innerText || x.textContent));
          }
          const key = head.map(norm), find = name => key.findIndex(x => x.includes(norm(name)));
          const loadIdx = find('enlevement'), deliveryIdx = find('livraison');
          if (loadIdx < 0 || deliveryIdx < 0) continue;
          const dateIdx = find('date denlevement'), goodsIdx = find('marchandise');
          for (const tr of trs) {
            const cells = Array.from(tr.querySelectorAll('td,th')).map(x => String(x.innerText || x.textContent || '').replace(/\u00a0/g, ' ').trim());
            const place = value => {
              const lines = String(value || '').split(/[\n|]+/).map(clean).filter(Boolean);
              const cityLine = lines.find(x => /^\d{4,6}\s+\S/.test(x)) || lines[1] || '';
              const match = cityLine.match(/^(\d{4,6})\s+(.+)$/);
              return { postcode:match ? match[1] : '', city:match ? match[2].trim() : cityLine, site:lines[0] || '' };
            };
            const loading = place(cells[loadIdx] || ''), delivery = place(cells[deliveryIdx] || ''), goods = goodsIdx >= 0 ? clean(cells[goodsIdx]) : '';
            const dateText = dateIdx >= 0 ? cells[dateIdx] || '' : '';
            const dateMatch = dateText.match(/\b\d{2}\/\d{2}\/\d{4}\b/) || String(cells.join(' ')).match(/\b\d{2}\/\d{2}\/\d{4}\b/);
            if (loading.city || delivery.city || dateText || goods) result.push({loading:loading.city,loadingPostcode:loading.postcode,loadingSite:loading.site,delivery:delivery.city,deliveryPostcode:delivery.postcode,deliverySite:delivery.site,date:dateMatch ? dateMatch[0] : '',vehicle:/vrac/i.test(goods) ? 'Walking floor' : '',goods});
          }
          if (result.length) break;
        }
        return { ok:true, error:'', rows:result.slice(0,500) };
      } catch (_) { return { ok:false, error:'La page Dashdoc ne peut pas être lue (structure inaccessible ou modifiée).', rows:[] }; }
    })()`, true);
    if (!result || typeof result !== 'object') return { ok:false, error:'Réponse de lecture Dashdoc invalide', rows:[] };
    return { ok:!!result.ok, error:String(result.error || ''), rows:Array.isArray(result.rows) ? result.rows : [] };
  } catch (_) { return { ok:false, error:'Lecture DOM Dashdoc impossible. Vérifiez que la page est chargée, puis réessayez.', rows:[] }; }
});
ipcMain.handle('maps-toggle', (event, url) => toggleIntegration(event, 'maps', url));
ipcMain.handle('dashdoc-resize', (event, delta) => {
  if (!trusted(event) || !mainWindow) return false;
  const view = dashdocVisible ? dashdocView : mapsVisible ? mapsView : null;
  if (!view) return false;
  const b = mainWindow.getContentBounds(), cur = view.getBounds();
  const width = Math.max(420, Math.min(b.width - 20, cur.width + Math.max(-400, Math.min(400, Number(delta) || 0))));
  view.setBounds({ x: Math.max(0, b.width - width), y: 0, width, height: b.height }); return true;
});
ipcMain.handle('dashdoc-close', (event) => {
  if (!trusted(event) || !mainWindow) return false;
  hideIntegrationView(dashdocView); hideIntegrationView(mapsView);
  dashdocVisible = mapsVisible = false; emitIntegrationState(); return true;
});

// ---------------------------------------------------------------------------
// Partage entre les postes du bureau
// ---------------------------------------------------------------------------
function whoAmI() { let user = ''; try { user = os.userInfo().username; } catch (e) {} return { pc: os.hostname(), user }; }
ipcMain.on('shared-info', (event) => {
  if (!trusted(event)) { event.returnValue = { path: null }; return; }
  event.returnValue = Object.assign({ path: sharedDir, ok: !!(sharedDir && fs.existsSync(sharedDir)) }, whoAmI());
});
ipcMain.handle('shared-choose', async (event) => {
  if (!trusted(event)) return null;
  const win = BrowserWindow.fromWebContents(event.sender);
  const r = await dialog.showOpenDialog(win, { title: 'Choisir le dossier partagé QualitAce', properties: ['openDirectory'] });
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
});
ipcMain.handle('shared-probe', async (event, dir) => {
  if (!trusted(event)) return null;
  try {
    const names = fs.readdirSync(String(dir));
    return { ok: true, hasData: names.some(n => /^qa2_(prefs|lib_[a-z]+)\.json$/.test(n)), hasAuth: names.indexOf('qa2_auth.json') !== -1, count: names.length };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
ipcMain.handle('shared-enable', async (event, dir, copy) => {
  if (!trusted(event)) return { ok: false };
  try {
    dir = String(dir);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return { ok: false, error: 'Dossier introuvable' };
    // Test d'écriture (droits)
    const probe = path.join(dir, '.qa2_test_' + process.pid);
    let writable = true; try { fs.writeFileSync(probe, 'ok'); fs.unlinkSync(probe); } catch (e) { writable = false; }
    let copied = 0;
    if (copy) {
      if (!writable) return { ok: false, error: "Pas le droit d'écrire dans ce dossier" };
      fs.readdirSync(dataDir).filter(n => /^qa2_.*\.json$/.test(n)).forEach(n => {
        const dst = path.join(dir, n);
        if (!fs.existsSync(dst)) { fs.copyFileSync(path.join(dataDir, n), dst); copied++; }
      });
    }
    const cfg = readCfg(); cfg.sharedDir = dir; writeAtomic(configFile, JSON.stringify(cfg));
    sharedDir = dir;
    return { ok: true, copied, writable };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
// Bouton « Tester » : crée un fichier vide nommé « test » dans le dossier QualitAce (partagé ou choisi).
ipcMain.handle('shared-testfile', async (event, dir) => {
  if (!trusted(event)) return { ok: false, error: 'Refusé' };
  try {
    const d = String(dir || sharedDir || '');
    if (!d || !fs.existsSync(d) || !fs.statSync(d).isDirectory()) return { ok: false, error: 'Dossier introuvable' };
    const f = path.join(d, 'test');
    fs.writeFileSync(f, '');
    return { ok: true, path: f };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle('shared-testdelete', async (event, dir) => {
  if (!trusted(event)) return false;
  try { const f = path.join(String(dir || sharedDir || ''), 'test'); if (fs.existsSync(f)) fs.unlinkSync(f); return true; } catch (e) { return false; }
});
ipcMain.handle('shared-disable', async (event) => {
  if (!trusted(event)) return false;
  const cfg = readCfg(); delete cfg.sharedDir; writeAtomic(configFile, JSON.stringify(cfg)); sharedDir = null; return true;
});
// Copies en conflit créées par OneDrive (ex. « qa2_prefs-NOMDUPC.json »)
ipcMain.handle('shared-conflicts', async (event) => {
  if (!trusted(event) || !sharedDir) return [];
  try { return fs.readdirSync(sharedDir).filter(n => /^qa2_[A-Za-z0-9_]+-.+\.json$/.test(n)); } catch (e) { return []; }
});
ipcMain.handle('shared-writable', async (event) => {
  if (!trusted(event) || !sharedDir) return false;
  const probe = path.join(sharedDir, '.qa2_test_' + process.pid);
  try { fs.writeFileSync(probe, 'ok'); fs.unlinkSync(probe); return true; } catch (e) { return false; }
});

function createWindow() {
  if (app.isPackaged) Menu.setApplicationMenu(null); // pas de menu caché (ni raccourcis de débogage) dans l'appli installée
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    icon: path.join(__dirname, 'logo.png'),
    autoHideMenuBar: true, // cache la barre de menu (Fichier/Édition/...) pour une allure d'application
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged, // outils de développement désactivés dans l'appli installée
      webSecurity: true,
      spellcheck: false
    }
  });

  // Aucune nouvelle fenêtre ni navigation hors de l'application : un lien ou un fichier
  // déposé au mauvais endroit ne peut pas remplacer QualitAce par une autre page.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (url !== win.webContents.getURL()) e.preventDefault(); });
  // Aucune permission sensible (caméra, micro, localisation, notifications…).
  win.webContents.session.setPermissionRequestHandler((wc, permission, cb) => cb(false));

  mainWindow = win;
  win.on('resize', () => { const v = dashdocVisible ? dashdocView : mapsVisible ? mapsView : null; if (v) v.setBounds(integrationBounds(dashdocVisible ? 'dashdoc' : 'maps')); });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  // win.webContents.openDevTools(); // décommenter pour déboguer si besoin
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// V30: sauvegardes locales de données métier, sans comptes ni secrets.
function qa30Trusted(event) { return trusted(event) && mainWindow && event.sender === mainWindow.webContents && event.senderFrame === event.sender.mainFrame; }
ipcMain.handle('qa30-snapshot', async event => { if (!qa30Trusted(event)) return {ok:false,error:'Accès refusé'}; try { return {ok:true,manifest:qa30Safety.snapshot(rootDir(),qa30Backups)}; } catch(e) { return {ok:false,error:e.message}; } });
ipcMain.handle('qa30-status', async event => { if (!qa30Trusted(event)) return {ok:false}; try { return {ok:true,backups:qa30Safety.list(qa30Backups),history:qa30Safety.history(qa30Local)}; } catch(e) { return {ok:false,error:e.message}; } });
ipcMain.handle('qa30-verify', async (event,id) => {if(!qa30Trusted(event))return {ok:false,error:'Accès refusé'};try{return {ok:true,...require('./app/v30/services/verify').verify(qa30Backups,id)};}catch(e){return {ok:false,error:e.message};}});
