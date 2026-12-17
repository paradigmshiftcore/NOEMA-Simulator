import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const engine=await readFile(new URL('../engine.js',import.meta.url),'utf8');
const {state,compile,play,next}=await import('data:text/javascript;base64,'+Buffer.from(engine).toString('base64'));
const db=JSON.parse(await readFile(new URL('../data.json',import.meta.url),'utf8'));
for(const [id,expected,advance] of [['mirror-hit',660,false],['chain-burst',500,false],['terminal-burst',1600,false],['delay-burst',880,true]]){const m=db.mods.find(x=>x.id===id),s=state(12,12,35,4,1,'REI',100);s.enemy.shield=0;s.marks=8;play(s,compile(db.cards.find(c=>c.id===m.card),[{...m,value:1}]));if(advance)next(s);assert.equal(s.damage,expected,id);console.log('PASS',id)}
