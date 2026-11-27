const fs=require('fs'),path=require('path'),assert=require('assert');
const html=fs.readFileSync(path.join(__dirname,'../app/index.html'),'utf8');
const start=html.indexOf('function qaV21Palette(){'),end=html.indexOf('\nfunction qaV21OpenMail',start),palette=html.slice(start,end);
assert(start>=0&&end>start);assert.match(palette,/Raccourcis transporteurs/);assert.match(palette,/Fiche Annuaire/);assert.match(palette,/Fiche détail Transporteurs/);assert.match(palette,/partnerShortcuts/);assert.match(palette,/items\.push\(\{name,kind:kind\.value\}\)/);assert.match(palette,/openPartner\(q\.name\)/);assert.match(palette,/S\.ct\.sel=q\.name/);assert.match(palette,/del\.textContent='×'/);assert.match(palette,/values\.splice\(ix,1\)/);assert.doesNotMatch(palette,/Object\.keys\(CT\(\)\|\|\)\.forEach\(n=>all\.push/);
assert.match(html,/\['actions','pinnedContacts','quickContacts','partnerShortcuts'\]\.forEach/);
assert.match(html,/const favReset=/);assert.match(html,/qa_v22_favs/);
console.log('OK: palette sans contacts ajoutés par défaut, ajout sur choix explicite, persistance session et suppression croix.');
