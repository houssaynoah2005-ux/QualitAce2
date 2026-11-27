(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.QA30Appearance=api;})(globalThis,function(){
 const defaults=Object.freeze({accent:'',radius:12,scale:1.05,density:'normal',rail:236,theme:'light'});
 const clamp=(v,min,max,d)=>typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):d;
 function normalize(v){v=v&&typeof v==='object'?v:{};return {accent:typeof v.accent==='string'&&/^#[0-9a-f]{6}$/i.test(v.accent)?v.accent:'',radius:clamp(v.radius,0,24,12),scale:clamp(v.scale,.85,1.5,1.05),density:['compact','normal','comfortable'].includes(v.density)?v.density:'normal',rail:clamp(v.rail,190,340,236),theme:['light','dark','legacy'].includes(v.theme)?v.theme:'light'};}
 function key(login){return 'qa30.appearance.'+encodeURIComponent(String(login||'local').trim().toLowerCase());}
 function read(storage,login){try{return normalize(JSON.parse(storage.getItem(key(login))));}catch(_){return normalize(null);}}
 function write(storage,login,value){const v=normalize(value);storage.setItem(key(login),JSON.stringify(v));return v;}
 return {defaults,normalize,key,read,write};
});
