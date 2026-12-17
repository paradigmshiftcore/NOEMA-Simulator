import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../engine.js',import.meta.url),'utf8');
const {state,applyStatus,settleStatus,compile,play,next}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const db=JSON.parse(await readFile(new URL('../data.json',import.meta.url),'utf8'));
const make=()=>{let s=state(12,12,35,4,1,'REI',100);s.enemy.shield=0;return s};
const card=(id,aux=[])=>{let mods=[id,...aux].map(id=>db.mods.find(x=>x.id===id)).map(m=>({...m,value:m.ranges[0][0]}));return compile(db.cards.find(c=>c.id===mods[0].card),mods)};
let s=make();play(s,card('status-virus',['aux-virus-stack','aux-virus-rate']));next(s);assert.equal(s.damage,1140);assert.equal(s.enemy.status.virus||0,0);
let t=make();t.source='a';applyStatus(t,'virus',4,15);t.attack=200;t.source='b';applyStatus(t,'virus',4,20);settleStatus(t,'virus');assert.equal(t.damage,220);assert.equal(t.enemy.status.virus||0,0);
let u=make();play(u,card('v2-41'));u.attack=200;next(u);assert.equal(u.shield,480);
console.log('PASS: virus decay, independent sources, delayed shield snapshot');

let v=make();applyStatus(v,'virus',36,20,{skipDecay:1});next(v);assert.equal(v.enemy.status.virus,36);next(v);assert.equal(v.enemy.status.virus||0,0);assert.equal(v.damage,1440);
