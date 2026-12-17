import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../engine.js',import.meta.url),'utf8');
const api=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const d=JSON.parse(await readFile(new URL('../data.json',import.meta.url),'utf8'));
const run=(api,d)=>{let c=d.cards.find(c=>c.id==="REI2"),out=[];for(let id of [null,"v2-35","double-recall"]){let m=d.mods.find(m=>m.id===id),p=api.compile(c,m?[{...m,value:1}]:[]),s=api.state(12,12,35,4,1,"REI",100);s.enemy.hp=10000000;s.marks=24;let rows=[];for(let i=0;i<8;i++){let before=s.marks;try{api.play(s,p);let overflow=s.overflow;api.next(s);rows.push({turn:i+1,before,overflow,after:s.marks,pending:s.overflow})}catch(e){rows.push({turn:i+1,error:e.message,before});break}}out.push({id,rows})}return out};
const results=run(api,d);console.log(JSON.stringify(results,null,2));assert.equal(results[0].rows[0].after,24);assert.equal(results[1].rows[0].after,32);assert.equal(results[2].rows[0].pending,24);
