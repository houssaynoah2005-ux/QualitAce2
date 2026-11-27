const { contextBridge, ipcRenderer } = require('electron');

// Expose window.fileStorage à la page (app/index.html), avec la même forme
// que localStorage (getItem/setItem/removeItem, appels synchrones) mais
// branché sur de vrais fichiers via main.js. Le fichier HTML de l'outil
// utilise automatiquement ce canal s'il est présent, sans aucune autre
// configuration nécessaire.
contextBridge.exposeInMainWorld('fileStorage', {
  getItem: (key) => ipcRenderer.sendSync('storage-get', key),
  setItem: (key, value) => ipcRenderer.sendSync('storage-set', key, value),
  removeItem: (key) => ipcRenderer.sendSync('storage-remove', key)
});

// Connexion Dashdoc (appels réseau faits par main.js) et coffre chiffré pour la clé API.
contextBridge.exposeInMainWorld('dashdoc', {
  request: (url, token) => ipcRenderer.invoke('dashdoc-request', url, token),
  getSecret: (key) => ipcRenderer.invoke('secret-get', key),
  setSecret: (key, value) => ipcRenderer.invoke('secret-set', key, value)
});

// Registres officiels d'entreprises et ouverture d'une recherche dans le navigateur.
contextBridge.exposeInMainWorld('qaNet', {
  get: (url, headers) => ipcRenderer.invoke('web-request', url, headers || {}),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  sendBulkMail: (payload) => ipcRenderer.invoke('send-bulk-mail', payload)
});

// Partage des données entre les postes (dossier OneDrive / SharePoint).
contextBridge.exposeInMainWorld('qaShared', {
  info: () => ipcRenderer.sendSync('shared-info'),
  choose: () => ipcRenderer.invoke('shared-choose'),
  probe: (dir) => ipcRenderer.invoke('shared-probe', dir),
  enable: (dir, copy) => ipcRenderer.invoke('shared-enable', dir, !!copy),
  disable: () => ipcRenderer.invoke('shared-disable'),
  conflicts: () => ipcRenderer.invoke('shared-conflicts'),
  writable: () => ipcRenderer.invoke('shared-writable'),
  testFile: (dir) => ipcRenderer.invoke('shared-testfile', dir || null),
  testDelete: (dir) => ipcRenderer.invoke('shared-testdelete', dir || null)
});


// Géocodage mondial : le renderer ne contacte jamais Nominatim directement.
contextBridge.exposeInMainWorld('qaGeo', {
  geocode: (place) => ipcRenderer.invoke('geocode-place', place),
  stats: () => ipcRenderer.invoke('geocode-stats')
});

// Contrôle de la vue Dashdoc : masquer sans détruire, ou fermer réellement.
ipcRenderer.on('integration-state', (_event, state) => window.dispatchEvent(new CustomEvent('qa-integration-state', { detail: state })));
contextBridge.exposeInMainWorld('qaDashdocView', {
  toggle: (url) => ipcRenderer.invoke('dashdoc-toggle', url || ''),
  mapsToggle: (url) => ipcRenderer.invoke('maps-toggle', url || ''),
  close: () => ipcRenderer.invoke('dashdoc-close'),
  resize: (delta) => ipcRenderer.invoke('dashdoc-resize', delta),
  reduce: () => ipcRenderer.invoke('dashdoc-reduce'),
  hideDashdoc: () => ipcRenderer.invoke('dashdoc-hide'),
  state: () => ipcRenderer.invoke('integration-state-get'),
  restore: (state) => ipcRenderer.invoke('integration-state-restore', state || {}),
  readDashdoc: () => ipcRenderer.invoke('dashdoc-read-dom')
});


contextBridge.exposeInMainWorld('qaAnnuaire', {
  exportXlsx: (payload) => ipcRenderer.invoke('annuaire-export-xlsx', payload)
});


contextBridge.exposeInMainWorld('qa30Safety', { snapshot: () => ipcRenderer.invoke('qa30-snapshot'), status: () => ipcRenderer.invoke('qa30-status'), verify: id => ipcRenderer.invoke('qa30-verify', id) });
