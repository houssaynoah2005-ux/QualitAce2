(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.QA30Pilotage=api;})(globalThis,()=>{
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function quality(rows){const seen=new Set(),out=[];for(const r of rows){const flags=[];if(!r.n)flags.push('Numéro absent');else if(seen.has(r.n))flags.push('Numéro répété');if(r.n)seen.add(r.n);if(!r.p)flags.push('Partenaire absent');if(!r.de)flags.push('Date absente');if(r.de&&r.dl&&r.dl<r.de)flags.push('Dates inversées');if(!r.ve||!r.vl)flags.push('Ville manquante');if(flags.length)out.push({n:r.n||'—',p:r.p||'—',flags});}return out;}
function search(items,q){const words=norm(q).trim().split(/\s+/).filter(Boolean);return items.filter(x=>words.every(w=>norm(x.label+' '+(x.detail||'')).includes(w))).slice(0,100);}
return {quality,search};});
