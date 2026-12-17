import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../engine.js',import.meta.url),'utf8');
const api=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const run=api=>{let x=api.state(12,0,35,4,1,"REI",100);x.enemy.hp=10000000;x.enemy.shield=0;x.overflow=600;api.next(x);let out=[x.damage===12000,x.marks===600,x.overflow===0];let y=api.state(12,0,35,4,1,"REI",100);y.enemy.hp=10000000;y.overflow=100001;let before=JSON.stringify(y);try{api.next(y);out.push(false)}catch(e){out.push(e.message==="Settlement work limit",JSON.stringify(y)===before)}let z=api.state(12,0,35,4,1,"REI",100);z.eventDepth=8;try{api.signal(z,"hit");out.push(false)}catch(e){out.push(e.message==="Event recursion limit",z.eventDepth===8)}let w=api.state(12,0,35,4,1,"REI",100);w.eventDepth=1;w.chainEvents=500;try{api.signal(w,"hit");out.push(false)}catch(e){out.push(e.message==="Event chain limit")}return out};
assert.ok(run(api).every(Boolean));
