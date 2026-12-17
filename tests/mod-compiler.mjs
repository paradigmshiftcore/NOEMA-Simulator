import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../engine.js',import.meta.url),'utf8');
const {compile,state,play,next}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const db=JSON.parse(await readFile(new URL('../data.json',import.meta.url),'utf8'));
const cores=db.mods.filter(m=>m.kind==='recipe'&&m.frame==='REI'),aux=db.mods.filter(m=>m.kind==='aux'),val=m=>({...m,value:m.ranges[0][0]});
let accepted=0,rejected=0;
for(const m of cores){const c=db.cards.find(c=>c.id===m.card);for(let i=0;i<aux.length;i++)for(let j=i+1;j<aux.length;j++){try{compile(c,[val(m),val(aux[i]),val(aux[j])]);accepted++}catch{rejected++}}}
assert.equal(accepted+rejected,cores.length*aux.length*(aux.length-1)/2);
const m=cores.find(m=>m.id==='status-virus'),c=db.cards.find(c=>c.id===m.card),v=val(aux.find(m=>m.id==='aux-virus-stack')),rate=val(aux.find(m=>m.id==='aux-virus-rate'));
assert.throws(()=>compile(c,[val(m),v,v]));assert.throws(()=>compile(c,[val(m),val(m)]));assert.throws(()=>compile(c,[null,v,null]));assert.throws(()=>compile(c,[val(m),val(aux.find(m=>m.id==='aux-duration'))]));
const s=state(12,12,35,4,1,'REI',100);s.enemy.shield=0;play(s,compile(c,[val(m),v,rate]));next(s);assert.equal(s.damage,1140);assert.equal(s.enemy.status.virus,0);
console.log({accepted,rejected});
