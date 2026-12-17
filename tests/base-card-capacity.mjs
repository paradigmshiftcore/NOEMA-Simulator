import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../engine.js',import.meta.url),'utf8');
const api=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const d=JSON.parse(await readFile(new URL('../data.json',import.meta.url),'utf8'));
const run=(api,d)=>{let cards=d.cards.filter(c=>c.frame==="REI").map(c=>api.compile(c,[])),c=cards[0],m=d.mods.find(m=>m.kind==="recipe"&&m.card===c.id),p=api.compile(c,[{...m,value:1}]);let reject=f=>{try{f();return false}catch{return true}};return [api.validateLoadout(cards).used===6,api.cardCapacity(p)===1+m.capacityGB,api.validateLoadout(Array(32).fill(c)).remaining===0,reject(()=>api.validateLoadout(Array(33).fill(c))),reject(()=>api.validateLoadout([])),reject(()=>api.validateLoadout([{...c,baseCapacityGB:0}])),api.validateLoadout([{...c,baseCapacityGB:3}]).used===3,reject(()=>api.initDeck(api.state(12,0,35,4,1,"REI",100),Array(33).fill(c))),api.validateLoadout([p,p]).used===2*(1+m.capacityGB),reject(()=>api.validateLoadout([{...p,compiledMods:[{...p.compiledMods[0],uid:"x"}]},{...p,compiledMods:[{...p.compiledMods[0],uid:"x"}]}]))]};
assert.ok(run(api,d).every(Boolean));
