import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../engine.js',import.meta.url),'utf8');
const {state,play,next}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const make=()=>{const s=state(12,12,35,4,1,'REI',100);s.enemy.shield=0;return s};
const run=(s,effects)=>play(s,{frame:'REI',cost:1,heat:5,effects});
{const s=make();run(s,[{op:'damage',n:35,scale:'resource',status:'virus',stacks:2},{op:'consume',n:0}]);assert.equal(s.damage,420);assert.equal(s.enemy.status.virus,24);next(s);assert.equal(s.damage,780);assert.equal(s.enemy.status.virus,12)}
{const s=make();run(s,[{op:'resource',n:4},{op:'overflowBoost',n:20,status:'virus',stacks:2}]);next(s);assert.equal(s.damage,280);assert.equal(s.enemy.status.virus,4);assert.equal(s.marks,4);assert.equal(s.res,12)}
{const s=make(),before=structuredClone(s);assert.throws(()=>run(s,[{op:'resource',n:4},{op:'bad',n:1}]));assert.deepEqual(s,before)}
{const s=make();s.enemy.shield=100;run(s,[{op:'status',status:'shield',n:4},{op:'damage',n:100}]);assert.equal(s.enemy.shield,0);assert.equal(s.hpDamage,16)}
console.log('4 combat regressions passed');
