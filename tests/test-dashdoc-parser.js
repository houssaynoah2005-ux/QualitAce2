const fs=require('fs'),path=require('path'),assert=require('assert'),vm=require('vm');
const html=fs.readFileSync(path.join(__dirname,'dashdoc-fixture.html'),'utf8');
const main=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8');
const start=main.indexOf('executeJavaScript(String.raw`');
const end=main.indexOf('`, true)',start);
assert(start>=0&&end>start,'script injecté repéré');
const script=main.slice(start+'executeJavaScript(String.raw`'.length,end);
const cooked=script;
new vm.Script(cooked); // Vérifie également le texte réellement transmis après interpolation du template literal.
const decode=s=>s.replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&');
const cell=x=>({innerText:decode(x),textContent:decode(x)});
const trs=[...html.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)].map(m=>[...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(x=>cell(x[1])));
const headers=trs.shift();
const rowObjs=trs.map(cells=>({querySelectorAll:q=>q==='td,th'?cells:[]}));
const table={querySelectorAll:q=>q==='thead th, thead td'?headers:q==='tbody tr'?rowObjs:q==='tr'?[{querySelectorAll:()=>headers}]:[]};
function run(document){return vm.runInNewContext(script,{document});}
const runCooked=document=>vm.runInNewContext(cooked,{document});
const result=runCooked({documentElement:{},querySelectorAll:q=>q==='table'?[table]:[]});
assert.strictEqual(result.ok,true);
assert.strictEqual(result.error,'');
assert.strictEqual(result.rows.length,4);
const app=fs.readFileSync(path.join(__dirname,'../app/index.html'),'utf8');
const parserStart=app.indexOf('function qaV21ParseDashdoc'),parserEnd=app.indexOf('function qaV21Notes',parserStart);
const parser=new Function(app.slice(parserStart,parserEnd)+'; return qaV21ParseDashdoc;')();
assert.strictEqual(parser(result.rows).length,4); // Compatibilité de l’import avec la réponse IPC rows.
assert.deepStrictEqual(Array.from([result.rows[0].loading,result.rows[0].loadingPostcode,result.rows[0].delivery,result.rows[0].deliveryPostcode,result.rows[0].date]),['Maillot','89100','Hockenheim','68766','28/10/2026']);
assert.deepStrictEqual(Array.from([result.rows[1].loading,result.rows[1].delivery]),['BOULLEVILLE','MEER']);
assert.strictEqual(result.rows[2].vehicle,'Walking floor');assert.strictEqual(result.rows[3].vehicle,'Walking floor');
// Les codes pays sont résolus contre les lieux de la base chargée dans le tableur.
const region=app.slice(app.indexOf('const QA_COUNTRY_COLORS'),app.indexOf('function qaSheetDetailLabel'));
const records={all:[{ve:'Barcelona',cpe:'08174',pe:'ES',vl:'Meer',cpl:'2321',pl:'BE'}]};
const enhanced=new Function('dataset',region+app.slice(parserStart,parserEnd)+';return qaV21ParseDashdoc;')(()=>records);
const extra='<table><tr><th>Enlèvement</th><th>Livraison</th><th>Marchandise</th><th>Palettes</th><th>Balles</th></tr><tr><td>Barcelona, 08174</td><td>2321 Meer</td><td>Cartons</td><td>Tautliner</td><td>tautliner + waste licence</td></tr></table>';
const parsed=enhanced(extra);
assert.strictEqual(parsed[0].loading,'Barcelona');assert.strictEqual(parsed[0].loadingPostcode,'08174');assert.strictEqual(parsed[0].loadingCountry,'ES');
assert.strictEqual(parsed[0].deliveryCountry,'BE');assert.strictEqual(parsed[0].vehicle,'Tautliner + Waste licence');
// La marchandise balles (casse et accents quelconques, singulier/pluriel) impose la licence déchet, avant le choix Tautliner des palettes.
function parseVehicle(goods,palette='Tautliner',balles=''){
 const html='<table><tr><th>Enlèvement</th><th>Livraison</th><th>Marchandise</th><th>Palettes</th><th>Balles</th></tr><tr><td>Barcelona, 08174</td><td>2321 Meer</td><td>'+goods+'</td><td>'+palette+'</td><td>'+balles+'</td></tr></table>';
 return enhanced(html)[0].vehicle;
}
assert.strictEqual(parseVehicle('balles'),'Tautliner + Waste licence');
assert.strictEqual(parseVehicle('Balles'),'Tautliner + Waste licence');
assert.strictEqual(parseVehicle('balle'),'Tautliner + Waste licence');
assert.strictEqual(parseVehicle('bállés'),'Tautliner + Waste licence');
assert.strictEqual(parseVehicle('palettes'),'Tautliner');
assert.strictEqual(parseVehicle('marchandise','Tautliner','balles'),'Tautliner'); // La colonne Balles n'est pas confondue avec Marchandise.
assert.strictEqual(parseVehicle('vrac'),'Walking floor');

const failed=runCooked({documentElement:{},querySelectorAll(){throw new Error('synthetic DOM failure')}});
assert.strictEqual(failed.ok,false);assert.strictEqual(failed.rows.length,0);assert.ok(failed.error);
console.log('OK: script executeJavaScript testé sur fixture HTML (4 lignes, villes, date, vrac) et exception DOM transformée en retour structuré');
