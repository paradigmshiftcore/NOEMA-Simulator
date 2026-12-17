import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../engine.js',import.meta.url),'utf8');
const api=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const d=JSON.parse(await readFile(new URL('../data.json',import.meta.url),'utf8'));
const make=(res=0)=>{let x=api.state(12,res,35,4,1,"REI",100);x.enemy.shield=0;return x};
const card=id=>api.compile(d.cards.find(c=>c.id==="REI0"),id?[{...d.mods.find(m=>m.id===id),value:1}]:[]);
const tests=[["base",()=>{let x=make();api.play(x,card());return x.res===4&&x.energy===3&&x.heat===45}],
["v2-24",()=>{let x=make();api.play(x,card("v2-24"));return x.res===7}],
["v2-25",()=>{let x=make(4);api.play(x,card("v2-25"));return x.res===12&&x.overflow===4&&x.heat===65}],
["v2-26",()=>[0,1].every(n=>{let x=make(n);api.play(x,card("v2-26"));return x.res===(n?5:10)})],
["v2-27",()=>{let x=make();api.play(x,card("v2-27"));if(x.res!==4)return false;api.next(x);return x.res===10}],
["gen-virus",()=>{let x=make();api.play(x,card("gen-virus"));if(x.res!==4||x.enemy.status.virus!==4)return false;api.next(x);return x.damage===60&&x.enemy.status.virus===0}],
["gen-shield",()=>{let x=make();api.play(x,card("gen-shield"));return x.res===4&&x.enemy.status.shield===4}],
["block-feedback",()=>{let x=make();api.play(x,card("block-feedback"));x.shield=100;api.next(x);return x.res===9}],
["copy-gen",()=>{let x=make();api.initDeck(x,[card("copy-gen")]);api.playHand(x,x.cards.hand[0].instanceId);if(x.res!==4||x.cards.hand.length!==1||!x.cards.hand[0].temporary)return false;api.playHand(x,x.cards.hand[0].instanceId);return x.res===8&&x.cards.hand.length===0}],
["exhaust-gen",()=>{let x=make();api.initDeck(x,[card("exhaust-gen")]);api.playHand(x,x.cards.hand[0].instanceId);return x.res===12&&x.overflow===6&&x.cards.exhaust.length===1}],
["discard-gen",()=>{let x=make();api.initDeck(x,[card("discard-gen")]);api.discardHand(x,x.cards.hand[0].instanceId);return x.res===4&&x.energy===4&&x.cards.discard.length===1}],
["twin-gen",()=>{let x=make();api.play(x,card("twin-gen"));api.signal(x,"allyAttack");api.signal(x,"allyAttack");return x.res===9}],
["beacon-gen",()=>{let x=make();api.play(x,card("beacon-gen"));return x.res===4&&x.enemy.status.team===4}],
["entity-gen",()=>{let x=make();api.play(x,card("entity-gen"));if(x.res!==4||x.energy!==2)return false;api.next(x);return x.res===7&&x.entities.length===1}]];
for(const [id,fn] of tests)assert.ok(fn(),id);
console.log('PASS '+tests.length+' generation cases');
