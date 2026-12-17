import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../engine.js',import.meta.url),'utf8');
const api=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const d=JSON.parse(await readFile(new URL('../data.json',import.meta.url),'utf8'));
const run=(api,d)=>{let out=[];for(let m of d.mods.filter(m=>m.kind==="aux")){let accepted=0,executed=0,errors=[];for(let c of d.cards.filter(c=>c.frame==="REI"))for(let core of [null,...d.mods.filter(x=>x.kind==="recipe"&&x.card===c.id)]){let p;try{p=api.compile(c,[core?{...core,value:1}:null,{...m,value:m.ranges[0][0]}])}catch{continue}accepted++;try{let x=api.state(12,12,35,4,1,"REI",100);x.marks=8;x.overflow=12;api.initDeck(x,[p]);api.playHand(x,x.cards.hand[0].instanceId);api.next(x);executed++}catch(e){errors.push([core?.id||c.id,e.message])}}out.push({id:m.id,accepted,executed,errors})}return out};
for(const r of run(api,d)){assert.ok(r.accepted,r.id);assert.equal(r.executed,r.accepted,JSON.stringify(r));}
