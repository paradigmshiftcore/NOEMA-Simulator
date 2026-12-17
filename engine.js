export const ops=['damage','shield','resource','consume','cool','heat','energy','draw','heal','overflowBoost','markRecall','markBurst','markTransfer','markExtra','status','settleStatus','subscribe','markStatus','conditional','enemyShield','temporaryBlades','copyCard','createCard','exhaustCard','shareShield','allyDraw','markTrigger','releaseOverflow','spawnEntity','overflowCounter','markGroup','markKeep','markSchedule','markRandom','markShieldBurst','statusBurst','resourceRefund','endPlayerTurn','shieldRetain','shieldBreakWatch','allStatus'];
const clone=structuredClone;
export const effects=new Map(), patches=new Map();
export function registerEffect(id,fn){if(effects.has(id))throw Error('Duplicate effect '+id);effects.set(id,fn)}
export function registerPatch(id,fn){if(patches.has(id))throw Error('Duplicate patch '+id);patches.set(id,fn)}
registerPatch('add',(e,m)=>({...e,n:e.n+m.value}));
registerPatch('empty',(e,m)=>({...e,emptyBonus:m.value}));
registerPatch('replace',(e,m)=>({...e,op:m.to,n:e.n*m.value/100}));
registerPatch('multiply',(e,m)=>({...e,n:e.n*(1+m.value/100)}));
registerPatch('retain',(e,m)=>({...e,retain:m.value}));
registerPatch('future',(e,m)=>[e,{op:'delay',n:100,children:[{op:e.op,n:m.value}]}]);
registerPatch('delay',(e,m)=>({op:'delay',n:100+m.value,children:[e]}));
registerPatch('persist',(e,m)=>({op:'persist',n:m.value,children:[e]}));
registerPatch('random',(e,m)=>({op:'random',n:m.value,children:[e]}));
export function compile(card,slots){if(!Array.isArray(slots)||slots.length>2)throw Error('最多两个MOD槽位');let active=slots.filter(Boolean);if(new Set(active.map(m=>m.id)).size!==active.length)throw Error('不可重复装备同名MOD');if(active.filter(m=>m.kind!=='aux').length>1)throw Error('只能装备一个核心MOD');if(active.filter(m=>m.kind==='aux').length>1)throw Error('只能装备一个辅助MOD');if(slots.length===2&&slots[0]?.kind==='aux')throw Error('核心槽不能装备辅助MOD');if(slots[1]&&slots[1].kind!=='aux')throw Error('辅助槽只能装备辅助MOD');let c=clone(card);for(const m of slots.filter(Boolean).sort((a,b)=>Number(a.kind==='aux')-Number(b.kind==='aux'))){if(!Number.isFinite(m.value)||m.value<0)throw Error('Invalid MOD value');if(m.excludeREI&&c.frame==='REI')throw Error('旧版MOD');if(m.card&&m.card!==c.id)throw Error('卡牌不兼容');if(m.kind==='aux'){let before=JSON.stringify([c.effects,c.cost,c.heat,c.exhaustDraw]);applyAux(c,m);if(before===JSON.stringify([c.effects,c.cost,c.heat,c.exhaustDraw]))throw Error('辅助MOD未产生有效变化: '+m.name);continue}if(m.frame&&m.frame!==c.frame)throw Error('机体不兼容');if(m.kind==='recipe'){c.effects=clone(m.effects);c.cost+=m.costDelta||0;c.heat+=m.heatDelta||0;c.description=m.description;c.onDiscard=!!m.onDiscard;continue}if(m.frame&&m.frame!==c.frame)throw Error('机体不兼容');if(m.kind==='append'){c.effects.push({op:m.op,n:m.value});continue}let fn=patches.get(m.kind);if(!fn)throw Error('Unknown patch '+m.kind);let found=false;function walk(es){return es.flatMap(e=>{if(e.children)return {...e,children:walk(e.children)};if(e.op!==m.op)return e;found=true;return fn(e,m)})}c.effects=walk(c.effects);if(!found)throw Error('不兼容: '+m.name)}if(c.frame==='REI')c.description=describeCard(c);c.compiledMods=active.map(m=>({id:m.id,name:m.name,value:m.value,uid:m.uid,capacityGB:modCapacity(m)}));return c}
export function state(cap,res,heat,energy,seed=12345,frame='',attack=100){return {attack,frame,enemy:{hp:20000,shield:3000,status:{},batches:{}},playerHP:2000,enemyAttack:100,enemyAction:'attack',hpDamage:0,shieldDamage:0,overflow:0,overflowDamage:0,overflowPower:20,overflowMode:'',hotMultiplier:2,overflowStatuses:[],overflowDelay:[],marks:0,otherMarks:0,cap,res:Math.max(0,Math.min(cap,res)),heat,energy,damage:0,shield:0,draw:0,heal:0,turn:1,queue:[],entities:[],entitySerial:0,overflowCounters:[],subscriptions:[],cards:{hand:[],deck:[],discard:[],exhaust:[],serial:0,active:null,enabled:false},source:'',eventDepth:0,log:[],events:0,seed:seed>>>0,lock:0,generated:0,consumed:0,paid:0,refunded:0}}
function rng(s){s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;return s.seed/4294967296}
function budget(s){if(++s.events>100000)throw Error('Settlement work limit');if(s.eventDepth>0&&++s.chainEvents>500)throw Error('Event chain limit')}
function emit(s,event,payload={}){budget(s);for(const entity of [...s.entities]){if(event==='resource'&&entity.inject){let n=Math.max(0,Math.min(payload.amount,entity.cap-entity.count));entity.count+=n;payload.amount-=n}if(event===(entity.event||'turnEnd')&&entity.remaining>0&&!entity.running){entity.running=true;try{withOrigin(s,entity.origin,()=>execute(s,entity.children,entity.count,1));if(!entity.permanent)entity.remaining--;}finally{entity.running=false}if(entity.remaining===0)s.log.push('T'+s.turn+' entity expired '+entity.id)}}s.entities=s.entities.filter(e=>e.remaining>0);if(event==='turnEnd'&&s.frame==='REI'){const n=s.overflow,power=s.overflowPower,mode=s.overflowMode,statuses=s.overflowStatuses; s.overflowStatuses=[];s.overflow=0;s.overflowPower=20;s.overflowMode='';const strike=(count,pct,extraMode='',onHit=[])=>{for(let i=0;i<count&&s.enemy.hp>0;i++){let d=enemyDamage(s,pct*s.attack/100);s.overflowDamage+=d;s.marks++;countOverflow(s);for(const st of onHit)applyStatus(s,st.id,st.n,st.rate,st);if(extraMode==='shield')s.shield+=d;if((extraMode==='repeat'&&(i+1)%3===0)||(extraMode==='random'&&rng(s)<.5))s.overflowDamage+=enemyDamage(s,pct*s.attack/100)}};for(const q of s.overflowDelay.filter(q=>q.turn<=s.turn))strike(q.count,q.power,'',q.statuses||[]);s.overflowDelay=s.overflowDelay.filter(q=>q.turn>s.turn);if(mode==='delay')s.overflowDelay.push({turn:s.turn+1,count:n,power:power*2,statuses});else strike(n,power*(mode==='hot'&&s.heat>=70?s.hotMultiplier:1),mode,statuses);if(mode==='recover')s.queue.push({at:s.turn+1,children:[{op:'resource',n:Math.floor(n/3)}],snapshot:0});}}
export const statusDefs={break:{label:'递损'},heat:{label:'热蚀'},shield:{label:'解构'},leech:{label:'汲取'},delay:{label:'潜损',rate:40},virus:{label:'病毒',rate:15},team:{label:'信标'},sing:{label:'奇点'},unstable:{label:'失稳'},slow:{label:'迟滞'}};
export function signal(s,event,payload={}){if(!s.eventDepth)s.chainEvents=0;budget(s);if(s.eventDepth>=8)throw Error('Event recursion limit');s.eventDepth++;try{for(const sub of [...s.subscriptions]){if(sub.event!==event||sub.remaining<=0||sub.until<s.turn||sub.running)continue;if(sub.status&&sub.status!==payload.status)continue;if(sub.condition&&!evaluate(sub.condition,s,payload))continue;sub.remaining--;sub.running=true;try{withOrigin(s,sub.origin,()=>execute(s,sub.children,sub.snapshot,1))}finally{sub.running=false}}}finally{s.eventDepth--}}
function syncStatus(s,id){s.enemy.status[id]=(s.enemy.batches[id]||[]).reduce((n,b)=>n+b.n,0)}
function consumeStatus(s,id,n=Infinity){let list=s.enemy.batches[id]||[];for(const b of list){let k=Math.min(n,b.n);b.n-=k;n-=k} s.enemy.batches[id]=list.filter(b=>b.n>0);syncStatus(s,id)}
export function applyStatus(s,id,n,rate,opts={}){if(s.enemy.hp<=0)return;if(!Object.hasOwn(statusDefs,id)||!Number.isFinite(n)||n<0)throw Error('Invalid status '+id);n=Math.floor(n);if(opts.extraChance&&rng(s)<opts.extraChance/100)n++;if(!n)return;let list=s.enemy.batches[id]??=[];let batch={n,attack:s.attack,rate:(rate??statusDefs[id].rate??0)*(1-(opts.early||0)/100),potency:opts.potency,skipDecay:opts.skipDecay||0,threshold:opts.threshold||12,burst:opts.burst||300,source:s.source,actor:s.actorId||'solo',spread:!!opts.spread};let last=list[list.length-1];if(last&&Object.keys(batch).every(k=>k==='n'||last[k]===batch[k]))last.n+=n;else list.push(batch);syncStatus(s,id);if(opts.early)enemyDamage(s,n*s.attack*(rate??statusDefs[id].rate??0)*opts.early/10000,false);if(id==='sing')while(s.enemy.status[id]>=(opts.threshold||12)&&s.enemy.hp>0){consumeStatus(s,id,opts.threshold||12);damageAll(s,s.attack*(opts.burst||300)/100,false)}signal(s,'statusApplied',{status:id,n});if(opts.broadcast&&s.enemies){let original=s.enemy;for(const target of s.enemies.filter(x=>x!==original&&x.hp>0)){s.enemy=target;applyStatus(s,id,Math.floor(n/2),rate,{...opts,broadcast:false,extraChance:0})}s.enemy=original}}
export function settleStatus(s,id,decay=true){if(!['virus','delay'].includes(id))throw Error('Not a damage status');let list=s.enemy.batches[id]||[];let damage=list.reduce((v,b)=>v+b.n*b.attack*b.rate/100,0);enemyDamage(s,damage,false);if(decay){if(id==='delay')consumeStatus(s,id);else{for(const b of list){if(b.skipDecay>0)b.skipDecay--;else b.n=0} s.enemy.batches[id]=list.filter(b=>b.n>0);syncStatus(s,id)}}}
export function enemyDamage(s,n,hit=true,opts={}){let t=s.enemy,b=t.status;if(n<=0||t.hp<=0)return 0;if(hit){const beacon=(t.batches.team||[]).find(x=>x.n>0&&x.actor!==(s.actorId||'solo'));if(beacon){beacon.n--;syncStatus(s,'team');n*=1+(beacon.potency??30)/100}n*=1+(b.break||0)*.05;consumeStatus(s,'break')}n*=1+(b.heat||0)*.02;n=Math.floor(n+1e-9);let mult=(opts.shieldMultiplier||1)+(t.batches.shield||[]).reduce((v,x)=>v+x.n*(x.potency??5)/100,0),pierce=hit&&b.shield>0?Math.floor(n*(opts.pierce||0)/100):0,absorb=Math.min(t.shield,Math.floor((n-pierce)*mult));t.shield-=absorb;let loss=Math.min(t.hp,Math.max(0,n-Math.ceil(absorb/mult)));t.hp-=loss;s.damage+=n;s.hpDamage+=loss;s.shieldDamage+=absorb;s.log.push('T'+s.turn+' hit '+n+' / HP '+loss+' / shield '+absorb);if(hit&&b.leech>0){let rate=(t.batches.leech||[]).find(x=>x.n>0)?.potency??10;consumeStatus(s,'leech',1);s.heal+=Math.floor(loss*rate/100)}if(hit){s.attackPlayed=true;}if(hit)signal(s,'hit',{damage:n,loss,absorb});if(t.hp===0)onEnemyDeath(s,t);return n}
export function enemyEnd(s){settleStatus(s,'delay');let n=s.enemy.status.heat||0;consumeStatus(s,'heat',n-Math.floor(n/2));signal(s,'enemyTurnEnd')}
for(const op of ['shield','heal'])registerEffect(op,(s,e,n)=>{s[op]+=n});
registerEffect('damage',(s,e,n)=>{enemyDamage(s,n,true,e)});
registerEffect('status',(s,e,n)=>applyStatus(s,e.status,n,e.rate,e));
registerEffect('settleStatus',(s,e)=>settleStatus(s,e.status,e.decay!==false));
registerEffect('subscribe',(s,e,n,snapshot)=>s.subscriptions.push({event:e.event,status:e.status,condition:e.condition,remaining:n,until:s.turn+(e.turns||1)-1,children:clone(e.children),snapshot,origin:captureOrigin(s)}));
registerEffect('markStatus',(s,e,n)=>applyStatus(s,e.status,Math.floor(s.marks/e.n)*(e.stacks||1),e.rate,e));

registerEffect('resource',(s,e,n)=>{let p={amount:n};emit(s,'resource',p);let gain=Math.min(s.cap-s.res,p.amount);s.res+=gain;s.generated+=s.frame==='REI'?n:n-p.amount+gain;if(s.frame==='REI'){s.overflow+=p.amount-gain}});
registerEffect('overflowBoost',(s,e,n)=>{s.overflowPower+=n;if(e.mode)s.overflowMode=e.mode;s.hotMultiplier=e.hotMultiplier||2;if(e.status)s.overflowStatuses.push({id:e.status,n:e.stacks||1,rate:e.rate,skipDecay:e.skipDecay,threshold:e.threshold,burst:e.burst,potency:e.potency,extraChance:e.extraChance,early:e.early,spread:e.spread,broadcast:e.broadcast})});
registerEffect('markRecall',(s,e,n)=>{let count=s.marks;s.marks=0;effects.get('resource')(s,e,Math.floor(count*e.n))});
registerEffect('markBurst',(s,e,n)=>{enemyDamage(s,s.marks*n*s.attack/100);s.marks=0});
registerEffect('markExtra',(s,e,n)=>{let k=s.marks;if(e.mode==='damage')enemyDamage(s,k*n*s.attack/100);if(e.mode==='shield')s.shield+=Math.floor(k*n*s.attack/100);if(e.mode==='resource')effects.get('resource')(s,e,Math.min(e.maxGenerated??Infinity,Math.floor(k/n)));if(e.mode==='energy'&&k>=n)effects.get('energy')(s,e,1)});
registerEffect('markTransfer',(s,e,n)=>{s.otherMarks+=s.marks;s.marks=0});
registerEffect('consume',(s,e,n,snapshot)=>{let used=Math.ceil(Math.min(s.res,n||snapshot)*(1-Math.min(100,e.retain||0)/100));s.res-=used;s.consumed+=used});
registerEffect('cool',(s,e,n)=>{s.heat=Math.max(30,s.heat-n)});
registerEffect('heat',(s,e,n)=>{s.heat=Math.min(100,s.heat+n)});
registerEffect('energy',(s,e,n)=>{let gain=Math.max(0,Math.min(8-s.energy,n,Math.max(0,s.paid-s.refunded)));s.energy+=gain;s.refunded+=gain});
registerEffect('delay',(s,e,n,snapshot)=>{s.queue.push({at:s.turn+1,children:e.children.map(x=>({...x,n:x.n*e.n/100})),snapshot,origin:captureOrigin(s)})});
registerEffect('persist',(s,e,n,snapshot)=>{if(s.entities.length>=8)throw Error('Entity limit');let scaled=e.children.some(x=>x.scale==='resource');spawn(s,{cap:scaled?s.cap:1,inject:scaled,turns:3,children:e.children.map(x=>({...x,n:x.n*e.n/100}))},scaled?snapshot:1)});
registerEffect('random',(s,e,n,snapshot,depth)=>{let scaled=e.children.some(x=>x.scale==='resource'),count=scaled?snapshot:1;for(let i=0;i<count;i++){execute(s,e.children,1,depth+1);if(rng(s)<Math.min(1,e.n/100))execute(s,e.children.map(x=>({...x,noMark:true})),1,depth+1)}});
export function execute(s,es,snapshot=s.res,depth=0){if(depth>8)throw Error('Depth limit');for(const e of es){budget(s);if(!Number.isFinite(e.n)||e.n<0)throw Error('Invalid effect value');let fn=effects.get(e.op);if(!fn)throw Error('Unknown op '+e.op);let n=Math.floor((s.frame==='REI'&&['damage','shield'].includes(e.op)?s.attack/100:1)*(e.n+(s.res===0?(e.emptyBonus||0):0))*(e.scale==='resource'?snapshot:1));if(e.op==='damage'&&e.target==='all'){damageAll(s,n,false,e)}else if(s.frame==='REI'&&e.op==='damage'&&e.scale==='resource'){for(let i=0;i<snapshot;i++){if(s.enemy.hp<=0)break;enemyDamage(s,e.n*s.attack/100,true,e);if(!e.noMark)s.marks++;if(e.status)applyStatus(s,e.status,e.stacks||1,e.rate,e)}}else fn(s,e,n,snapshot,depth);s.log.push('T'+s.turn+' '+e.op+' '+n)}}
function playUnsafe(s,c){if(s.playerHP<=0)throw Error('Player defeated');if(s.turnEnded)throw Error('Turn ended');if(!Number.isFinite(c.cost)||c.cost<0)throw Error('Invalid cost');selectLiving(s);if(s.enemy.hp<=0)throw Error('No living enemy');s.cards.active=clone(c);s.frame=c.frame;if(s.energy<c.cost||s.lock||s.heat>=100)throw Error('电量不足或过热');s.events=0;s.attackPlayed=false;s.source=c.id||c.name||'';s.energy-=c.cost;s.paid+=c.cost;s.heat=Math.max(30,Math.min(100,s.heat+c.heat));execute(s,c.effects);if(s.heat>=100)s.lock=3;signal(s,'cardPlayed');s.cards.active=null}
function nextUnsafe(s){s.turnEnded=false;s.events=0;emit(s,'turnEnd');if(s.enemies){let original=s.enemy;for(const t of s.enemies){if(t.hp<=0)continue;selectEnemy(s,t.id);enemyAct(s);enemyEnd(s)}selectLiving(s)}else{enemyAct(s);enemyEnd(s)}s.turn++;if(!s.retainShield)s.shield=0;s.retainShield=false;s.subscriptions=s.subscriptions.filter(x=>x.until>=s.turn&&x.remaining>0);s.energy=4;s.heat=Math.max(30,s.heat-10);s.lock=Math.max(0,s.lock-1);let due=s.queue.filter(x=>x.at<=s.turn);s.queue=s.queue.filter(x=>x.at>s.turn);for(const x of due)withOrigin(s,x.origin,()=>execute(s,x.children,x.snapshot));emit(s,'turnStart');signal(s,'turnStart');if(s.cards.enabled){for(const c of s.cards.hand.splice(0))if(!c.temporary)s.cards.discard.push(c);drawCards(s,5)}}
export function measure(c,{cap,res,heat=50,energy=4,horizon=3,trials=64,marks=8,attack=100}){let keys=['damage','shield','generated','consumed','draw','heal','refunded','paid','heat','overflowDamage','overflow','marks','otherMarks'],out=Object.fromEntries(keys.map(k=>[k,0]));for(let i=0;i<trials;i++){let s=state(cap,res,heat,energy,Math.imul(i+1,2654435761),c.frame,attack);s.marks=marks;play(s,c);for(let j=0;j<horizon;j++){if(j===horizon-1){emit(s,'turnEnd');enemyAct(s);enemyEnd(s);break}next(s)}for(let k of keys)out[k]+=s[k]/trials}return out}

function atomic(s,fn){const draft=clone(s);fn(draft);Object.assign(s,draft)}
export function play(s,c){atomic(s,d=>playUnsafe(d,c))}
export function next(s){atomic(s,nextUnsafe)}

export function evaluate(x,s,p={}){if(typeof x==='number'||typeof x==='boolean')return x;if(!x||typeof x!=='object')throw Error('Invalid expression');if(x.var){const vars={resource:s.res,heat:s.heat,energy:s.energy,marks:s.marks,blocked:p.blocked??0,damage:p.damage??0};if(!Object.hasOwn(vars,x.var))throw Error('Unknown variable');return vars[x.var]}const a=evaluate(x.a,s,p),b=evaluate(x.b,s,p);switch(x.op){case 'gte':return a>=b;case 'eq':return a===b;case 'add':return a+b;case 'mul':return a*b;case 'and':return Boolean(a&&b);default:throw Error('Unknown expression')}}
registerEffect('conditional',(s,e,n,snapshot,depth)=>{if(evaluate(e.condition,s))execute(s,e.children,snapshot,depth+1)});
registerEffect('temporaryBlades',(s,e,n,snapshot)=>{for(let i=0;i<(e.fromSnapshot?snapshot:n)&&s.enemy.hp>0;i++){enemyDamage(s,s.attack*(e.rate||35)/100);if(!e.noMark)s.marks++}});
export function enemyGainShield(s,n){let gain=Math.floor(n*(1-Math.min(.8,(s.enemy.status.unstable||0)*.05)));s.enemy.shield+=gain;return gain}
registerEffect('enemyShield',(s,e,n)=>enemyGainShield(s,n));
export function enemyAct(s){if(s.enemy.hp<=0)return;settleStatus(s,'virus',true);if(s.enemy.hp<=0)return;if(s.enemyAction==='shield'){enemyGainShield(s,s.enemyAttack);return}let slow=s.enemy.status.slow||0;let damage=Math.floor(s.enemyAttack*(1-Math.min(.6,slow*.03)));consumeStatus(s,'slow');let before=s.shield,blocked=Math.min(before,damage);s.shield-=blocked;s.playerHP=Math.max(0,s.playerHP-(damage-blocked));let broken=before>0&&s.shield===0;signal(s,'enemyAttack',{damage,blocked});if(damage>0&&blocked===damage)signal(s,'fullBlock',{damage,blocked});if(broken)signal(s,'shieldBroken',{damage,blocked});}

function instance(s,c){return {...clone(c),instanceId:'card-'+(++s.cards.serial)}}
export function initDeck(s,cards){validateLoadout(cards,s.equipCapacityGB??INITIAL_EQUIP_CAPACITY_GB);atomic(s,d=>{d.cards={hand:[],deck:[],discard:[],exhaust:[],serial:0,active:null,enabled:true};d.cards.deck=cards.map(c=>instance(d,c));drawCards(d,5)})}
function drawCards(s,n){for(let i=0;i<n;i++){if(!s.cards.deck.length){s.cards.deck=s.cards.discard.splice(0);for(let j=s.cards.deck.length-1;j>0;j--){let k=Math.floor(rng(s)*(j+1));[s.cards.deck[j],s.cards.deck[k]]=[s.cards.deck[k],s.cards.deck[j]]}}if(!s.cards.deck.length)break;s.cards.hand.push(s.cards.deck.shift())}}
registerEffect('draw',(s,e,n)=>{s.draw+=n;if(s.cards.enabled)drawCards(s,n)});
registerEffect('copyCard',(s,e,n)=>{if(!s.cards.active)throw Error('No active card');for(let i=0;i<n;i++){let c=clone(s.cards.active);c.effects=c.effects.filter(x=>x.op!=='copyCard');if(e.copyBoost)for(const x of c.effects)if(['damage','shield','resource'].includes(x.op))x.n=Math.floor(x.n*(1+e.copyBoost/100));c.temporary=true;delete c.description;s.cards.hand.push(instance(s,c))}});
registerEffect('createCard',(s,e,n,snapshot)=>{for(let i=0;i<n;i++){let c=clone(e.card);if(e.snapshotShield)c.effects=[{op:'shield',n:snapshot*40*(e.snapshotShield/100)}];s.cards.hand.push(instance(s,{...c,temporary:true}))}});
registerEffect('exhaustCard',(s)=>{if(s.cards.active)s.cards.active.exhaust=true});
export function playHand(s,id){atomic(s,d=>{let i=d.cards.hand.findIndex(c=>c.instanceId===id);if(i<0)throw Error('Card not in hand');let c=d.cards.hand.splice(i,1)[0];playUnsafe(d,c);if(c.effects.some(e=>e.op==='exhaustCard')){d.cards.exhaust.push(c);if(c.exhaustDraw)drawCards(d,c.exhaustDraw)}else if(!c.temporary)d.cards.discard.push(c)})}
export function discardHand(s,id){atomic(s,d=>{let i=d.cards.hand.findIndex(c=>c.instanceId===id);if(i<0)throw Error('Card not in hand');let c=d.cards.hand.splice(i,1)[0];d.events=0;if(c.onDiscard)execute(d,c.effects);if(!c.temporary)d.cards.discard.push(c);signal(d,'cardDiscarded')})}

export function createTeam(members,enemies){if(!members.length)throw Error('Empty team');const actors=members.map((m,i)=>{const s=state(m.cap,m.res,m.heat??35,4,i+1,m.frame,m.attack??100);s.actorId=m.id||'actor-'+i;s.equipCapacityGB=m.equipCapacityGB??INITIAL_EQUIP_CAPACITY_GB;if(m.cards)initDeck(s,m.cards);return s});if(new Set(actors.map(x=>x.actorId)).size!==actors.length)throw Error('Duplicate actor');const t={actors,enemy:clone(actors[0].enemy),energy:4,turn:1};initEnemies(t,enemies||[{id:'boss',hp:t.enemy.hp,shield:t.enemy.shield}]);for(const a of actors)bindActor(t,a);return t}
function bindActor(t,s){s.enemies=t.enemies;s.enemy=t.enemy;s.targetId=t.enemy.id;s.marks=t.enemy.marks||0;s.energy=t.energy;s.turn=t.turn;s.teamSize=t.actors.length;s.teamOut=[]}
function flushActor(t,s){s.enemy.marks=s.marks;t.enemy=s.enemy;t.targetId=s.enemy.id;t.energy=s.energy;for(const x of s.teamOut||[]){for(const a of t.actors.filter(a=>a!==s&&a.playerHP>0)){if(x.op==='shield')a.shield+=x.n;if(x.op==='draw'){a.draw+=x.n;if(a.cards.enabled)drawCards(a,x.n);break}}}s.teamOut=[]}
registerEffect('shareShield',(s,e,n,snapshot)=>{if(s.teamOut)s.teamOut.push({op:'shield',n:Math.floor(snapshot*40*s.attack/100*n/100)})});
registerEffect('allyDraw',(s,e,n)=>{if(s.teamOut)s.teamOut.push({op:'draw',n:Math.floor(s.marks/n)})});
export function teamPlay(t,id,cardId,targetId){atomic(t,d=>{let s=d.actors.find(a=>a.actorId===id);if(!s||s.playerHP<=0)throw Error('Invalid actor');bindActor(d,s);if(targetId)selectEnemy(s,targetId);let i=s.cards.hand.findIndex(c=>c.instanceId===cardId);if(i<0)throw Error('Card not in hand');let c=s.cards.hand.splice(i,1)[0];playUnsafe(s,c);if(c.effects.some(e=>e.op==='exhaustCard')){s.cards.exhaust.push(c);if(c.exhaustDraw)drawCards(s,c.exhaustDraw)}else if(!c.temporary)s.cards.discard.push(c);flushActor(d,s);if(s.attackPlayed)for(const a of d.actors.filter(a=>a!==s&&a.playerHP>0)){bindActor(d,a);a.events=0;signal(a,'allyAttack',{actor:id});flushActor(d,a)}})}
export function teamNext(t){atomic(t,d=>{for(const a of d.actors){bindActor(d,a);a.events=0;if(a.playerHP>0){selectLiving(a);emit(a,'turnEnd');}flushActor(d,a)}for(const enemy of d.enemies){if(enemy.hp<=0)continue;let target=d.actors.find(a=>a.playerHP>0);if(!target)break;bindActor(d,target);selectEnemy(target,enemy.id);enemyAct(target);enemyEnd(target);flushActor(d,target)}if(d.enemy.hp<=0){let living=d.enemies.find(e=>e.hp>0);if(living){d.enemy=living;d.targetId=living.id}}d.turn++;d.energy=4;for(const a of d.actors)a.turnEnded=false;for(const a of d.actors){if(a.playerHP<=0)continue;bindActor(d,a);a.subscriptions=a.subscriptions.filter(x=>x.until>=d.turn&&x.remaining>0);if(!a.retainShield)a.shield=0;a.retainShield=false;a.heat=Math.max(30,a.heat-10);a.lock=Math.max(0,a.lock-1);let due=a.queue.filter(x=>x.at<=d.turn);a.queue=a.queue.filter(x=>x.at>d.turn);for(const x of due)withOrigin(a,x.origin,()=>execute(a,x.children,x.snapshot));if(a.cards.enabled){for(const c of a.cards.hand.splice(0))if(!c.temporary)a.cards.discard.push(c);drawCards(a,5)}emit(a,'turnStart');signal(a,'turnStart');flushActor(d,a)}})}

registerEffect('markTrigger',(s,e,n)=>{if(s.marks>0){s.marks--;enemyDamage(s,s.attack*n/100)}});
registerEffect('releaseOverflow',(s,e,n)=>{let count=Math.min(n,s.overflow);s.overflow-=count;for(let i=0;i<count&&s.enemy.hp>0;i++){s.overflowDamage+=enemyDamage(s,s.attack*s.overflowPower*2/100);s.marks++;countOverflow(s);for(const st of s.overflowStatuses)applyStatus(s,st.id,st.n,st.rate,st)}});

function spawn(s,e,count){if(!Number.isInteger(count)||count<0)throw Error('Invalid entity count');let cap=e.cap??count,turns=e.turns??3;if(!Number.isInteger(cap)||cap<count||!Number.isInteger(turns)||turns<1||!Array.isArray(e.children))throw Error('Invalid entity definition');if(e.unique&&(!e.key||s.entities.some(x=>x.key===e.key)))throw Error('Unique entity already active');if(s.entities.length>=8)throw Error('Entity limit');let entity={id:(s.actorId||'solo')+':entity-'+(++s.entitySerial),key:e.key||'',owner:s.actorId||'solo',count,cap,inject:!!e.inject,event:e.event||'turnEnd',remaining:turns,permanent:!!e.permanent,origin:captureOrigin(s),children:clone(e.children),running:false};s.entities.push(entity);s.log.push('T'+s.turn+' entity created '+entity.id);return entity}
registerEffect('spawnEntity',(s,e,n,snapshot)=>{let count=e.from==='marks'?s.marks:e.from==='resource'?snapshot:n;spawn(s,e,count);if(e.from==='marks')s.marks=0});
registerEffect('overflowCounter',(s,e,n)=>{if(s.overflowCounters.some(x=>x.key===e.key))throw Error('Unique counter already active');s.overflowCounters.push({key:e.key,count:0,threshold:n,origin:captureOrigin(s),entity:clone(e.entity)})});
function countOverflow(s){for(const c of s.overflowCounters){c.count++;if(c.count>=c.threshold){if(s.entities.length<8){withOrigin(s,c.origin,()=>spawn(s,c.entity,1));c.count-=c.threshold}else c.count=Math.min(c.count,c.threshold)}}}

function applyAux(c,m){let found=false;const v=m.value;function walk(e){let match=m.match||{};if((!match.status&&m.field!=='broadcast'||['status','damage','markStatus','overflowBoost','allStatus'].includes(e.op))&&(!match.op||e.op===match.op)&&(!match.status||e.status===match.status)&&(!match.has||e[match.has]!==undefined)&&(!match.mode||e.mode===match.mode)&&(!match.extra||e.noMark===true)&&(!match.inject||e.inject===true)&&(!match.finite||!e.permanent)){if(m.field&&!(m.field==='broadcast'&&e.op==='allStatus')){let field=m.field==='statusCount'?(e.op==='status'?'n':'stacks'):m.field;let old=e[field]??m.defaultValue??0;e[field]=m.mode==='multiply'?old*(1+v/100):m.mode==='set'?v:old+v;if(m.max!==undefined)e[field]=Math.min(m.max,e[field]);found=true}}if(e.children)e.children.forEach(walk);if(e.entity)walk(e.entity);if(e.card?.effects)e.card.effects.forEach(walk)}if(m.exhaustDraw){if(c.effects.some(e=>e.op==='exhaustCard')){c.exhaustDraw=(c.exhaustDraw||0)+v;found=true}}else if(m.patchTree){function patch(es,active=false){for(const e of es){let on=active||(m.rootOp===e.op&&(!m.event||e.event===m.event));if(on&&m.ops.includes(e.op)){if(m.rateField)e.rate=(e.rate||35)*(1+v/100);else e.n*=1+v/100;found=true}if(e.children)patch(e.children,on);if(e.entity?.children)patch(e.entity.children,on)}}patch(c.effects);if(found&&m.heatExtra)c.heat+=m.heatExtra}else if(m.cardField){let k=m.cardField;if(c[k]>0){c[k]=Math.max(0,c[k]-v);found=true}}else c.effects.forEach(walk);if(!found)throw Error('辅助MOD不兼容: '+m.name);c.description=(c.description||'')+'；'+m.name+'：'+m.description}

export function initEnemies(s,definitions){if(!definitions.length)throw Error('Empty enemies');atomic(s,d=>{d.enemies=definitions.map((x,i)=>({id:x.id||'enemy-'+i,hp:x.hp,shield:x.shield||0,status:{},batches:{},marks:0}));if(new Set(d.enemies.map(x=>x.id)).size!==d.enemies.length)throw Error('Duplicate enemy');d.enemy=d.enemies[0];d.targetId=d.enemy.id;d.marks=0})}
export function selectEnemy(s,id){let t=s.enemies?.find(x=>x.id===id&&x.hp>0);if(!t)throw Error('Invalid target');if(s.enemy)s.enemy.marks=s.marks;s.enemy=t;s.targetId=t.id;s.marks=t.marks||0}
function selectLiving(s){if(!s.enemies)return;let t=s.enemies.find(x=>x.id===s.targetId&&x.hp>0)||s.enemies.find(x=>x.hp>0);if(t&&t!==s.enemy)selectEnemy(s,t.id)}
function onEnemyDeath(s,t){if(!s.enemies)return;let target=s.enemies.find(x=>x!==t&&x.hp>0);if(!target)return;let moving=(t.batches.virus||[]).filter(b=>b.spread&&b.n>0);if(!moving.length)return;t.batches.virus=(t.batches.virus||[]).filter(b=>!b.spread);t.status.virus=t.batches.virus.reduce((v,b)=>v+b.n,0);target.batches.virus??=[];target.batches.virus.push(...moving);target.status.virus=target.batches.virus.reduce((v,b)=>v+b.n,0)}

registerEffect('markGroup',(s,e,n)=>enemyDamage(s,Math.floor(s.marks/e.group)*n*s.attack/100));
registerEffect('markKeep',(s,e,n)=>effects.get('resource')(s,e,s.marks*n));
registerEffect('markSchedule',(s,e,n)=>{let count=s.marks;if(e.consume)s.marks=0;s.queue.push({at:s.turn+1,children:[{op:e.to,n:Math.min(e.maxGenerated??Infinity,count*n)}],snapshot:1,origin:captureOrigin(s)})});
registerEffect('markRandom',(s,e,n)=>{let count=s.marks;s.marks=0;for(let i=0;i<count;i++){enemyDamage(s,n*s.attack/100);if(rng(s)<.5)enemyDamage(s,n*s.attack/100)}});
registerEffect('markShieldBurst',(s,e,n)=>{let count=s.marks;s.marks=0;let before=s.hpDamage+s.shieldDamage;enemyDamage(s,count*n*s.attack/100,true,e);s.shield+=Math.floor((s.hpDamage+s.shieldDamage-before)*(e.shieldRatio||0)/100)});
registerEffect('statusBurst',(s,e,n)=>{let count=s.enemy.status[e.status]||0;consumeStatus(s,e.status);enemyDamage(s,count*n*s.attack/100,false)});
registerEffect('resourceRefund',(s,e,n,snapshot)=>effects.get('energy')(s,e,Math.min(s.cards.active?.cost??0,Math.floor(snapshot/n))));
registerEffect('endPlayerTurn',s=>{s.turnEnded=true});
registerEffect('shieldRetain',s=>{s.retainShield=true});
registerEffect('shieldBreakWatch',(s,e,n,snapshot)=>{s.subscriptions.push({event:'shieldBroken',remaining:1,until:s.turn,children:[{op:'damage',n:snapshot*n}],snapshot:1,origin:captureOrigin(s)})});
registerEffect('allStatus',(s,e,n,snapshot)=>{let original=s.enemy;for(const t of s.enemies||[original]){if(t.hp<=0)continue;s.enemy=t;applyStatus(s,e.status,Math.floor(snapshot/n),e.rate,{...e,broadcast:false})}s.enemy=original});

export function damageAll(s,n,hit=false,opts={}){let original=s.enemy,total=0;try{for(const t of s.enemies||[original]){if(t.hp<=0)continue;s.enemy=t;total+=enemyDamage(s,n,hit,opts)}}finally{s.enemy=original}return total}

function captureOrigin(s){return {source:s.source,attack:s.attack}}
function withOrigin(s,origin,fn){if(!origin)return fn();let prev=captureOrigin(s);Object.assign(s,origin);try{return fn()}finally{Object.assign(s,prev)}}

export function teamSelectEnemy(t,id){atomic(t,d=>{let e=d.enemies.find(x=>x.id===id&&x.hp>0);if(!e)throw Error('Invalid target');d.enemy=e;d.targetId=e.id;for(const a of d.actors)bindActor(d,a)})}

export function describeCard(c){
const pct=n=>Number(Number(n).toFixed(4))+'%', label=id=>statusDefs[id]?.label||id;
const status=(e,n)=>{let t='附加'+n+'层'+label(e.status);if(e.status==='virus')t+='（敌方回合开始时，每层造成相当于施加者攻击力'+pct(e.rate??15)+'的伤害，结算后'+(e.skipDecay?'前'+e.skipDecay+'次保留全部层数，之后清零':'清零')+'）';if(e.status==='delay')t+='（敌方回合结束时，每层造成相当于施加者攻击力'+pct(e.rate??40)+'的伤害）';if(e.potency!==undefined)t+='，单层效果倍率为'+pct(e.potency);if(e.threshold)t+='，达到'+e.threshold+'层触发奇点爆炸';if(e.burst)t+='，爆炸伤害倍率为'+pct(e.burst);if(e.extraChance)t+='，有'+pct(e.extraChance)+'概率额外附加1层';if(e.early)t+='，立即结算'+pct(e.early)+'的伤害';if(e.spread)t+='，目标死亡时将剩余病毒转移至另一存活敌人';if(e.broadcast)t+='，其他存活敌人获得一半层数，向下取整';return t};
const amount=n=>'相当于自身攻击力'+pct(n);
const event=e=>({turnStart:'玩家回合开始',turnEnd:'玩家回合结束',fullBlock:'完全抵挡敌人攻击后',enemyAttack:'受到敌人攻击后',allyAttack:'其他角色触发攻击后',shieldBroken:'护盾被完全击破后'}[e]||'未识别触发时机');
const entity=e=>(e.unique?'创建独核实体':'创建实体')+'，'+(e.permanent?'持续至战斗结束':'最多触发'+(e.turns??3)+'次')+(e.cap!==undefined?'，容量为'+e.cap:'')+(e.inject?'，新生成的刃元优先注入实体':'')+'；'+event(e.event||'turnEnd')+'时：'+nodes(e.children||[]);
function nodes(es,scale=1,unit='出牌时持有的刃元'){return es.map(e=>one(e,scale,unit)).join('；')}
function one(e,k=1,unit='出牌时持有的刃元'){let n=e.n*k,t='',each=e.scale==='resource'?'每个'+unit:'';
switch(e.op){
case 'resource':return '生成'+n+'个刃元'+(e.emptyBonus?'；自身没有刃元时额外生成'+e.emptyBonus+'个刃元':'');
case 'damage':t=each+'对'+(e.target==='all'?'所有存活敌人':'当前目标')+'造成'+amount(n)+'的伤害';if(each&&e.target!=='all')t+=e.noMark?'，不附加刃元印记':'，每次命中附加1层刃元印记';if(e.status)t+='，每次命中'+status(e,e.stacks||1);if(e.pierce)t+='，'+pct(e.pierce)+'伤害穿透护盾（目标具有解构时）';return t;
case 'shield':return each+'提供'+amount(n)+'的护盾';
case 'consume':return e.retain?'消耗出牌时持有刃元的'+pct(100-e.retain)+'，消耗数量向上取整':'消耗出牌时持有的全部刃元';
case 'status':return '对当前目标'+status(e,n);
case 'markStatus':return '目标每有'+e.n+'层刃元印记，'+status(e,e.stacks||1);
case 'markRecall':return '清除目标全部刃元印记，每层生成'+e.n+'个刃元';
case 'markKeep':return '保留目标全部刃元印记，每层生成'+n+'个刃元';
case 'markBurst':return '消耗目标全部刃元印记，每层造成'+amount(n)+'的伤害';
case 'markGroup':return '目标每有'+e.group+'层刃元印记，额外造成'+amount(n)+'的伤害';
case 'markExtra':return e.mode==='resource'?'目标每有'+n+'层刃元印记，额外生成1个刃元'+(e.maxGenerated!=null?'，单次最多'+e.maxGenerated+'个':''):e.mode==='energy'?'目标至少有'+n+'层刃元印记时返还1Wh电量':'目标每层刃元印记额外'+(e.mode==='shield'?'提供'+amount(n)+'的护盾':'造成'+amount(n)+'的伤害');
case 'markShieldBurst':return '消耗目标全部刃元印记，每层造成'+amount(n)+'的伤害'+(e.shieldMultiplier?'，基础护盾伤害倍率为'+e.shieldMultiplier+'倍':'')+(e.shieldRatio?'，获得相当于实际生命与护盾伤害总和'+pct(e.shieldRatio)+'的护盾':'');
case 'markRandom':return '消耗目标全部刃元印记，每层造成'+amount(n)+'的伤害，并有50%概率额外造成一次相同伤害';
case 'markSchedule':return (e.consume?'消耗':'记录')+'目标当前全部刃元印记，下个玩家回合开始时，每层'+(e.to==='resource'?'生成'+n+'个刃元'+(e.maxGenerated!=null?'，单次最多'+e.maxGenerated+'个':''):'造成'+amount(n)+'的伤害');
case 'delay':return '下个玩家回合开始时：'+nodes(e.children,n/100,unit);
case 'random':return '执行以下效果，并有'+pct(n)+'概率额外执行一次（额外攻击不附加刃元印记）：'+nodes(e.children,k,unit);
case 'settleStatus':return '立即结算目标全部'+label(e.status)+'伤害'+(e.decay===false?'，此次结算不清除层数':'，按正常结算规则处理层数');
case 'statusBurst':return '消耗目标全部'+label(e.status)+'，每层造成'+amount(n)+'的伤害';
case 'subscribe':return '在'+(e.turns??1)+'个玩家回合的有效期内，'+event(e.event)+'触发以下效果，最多'+n+'次'+(e.condition?'（目标至少有1层刃元印记时）':'')+'：'+nodes(e.children,k,unit);
case 'temporaryBlades':return '释放'+(e.fromSnapshot?'与出牌时持有刃元数量相同的':n+'个')+'临时刃元，每个造成'+amount(e.rate??35)+'的伤害'+(e.noMark?'，不附加刃元印记':'，命中附加1层刃元印记');
case 'markTrigger':return '若目标有刃元印记，消耗1层并造成'+amount(n)+'的伤害';
case 'releaseOverflow':return '提前释放最多'+n+'个待结算溢流刃元，每个造成当前溢流伤害的2倍';
case 'overflowBoost':return '本回合每个溢流刃元的伤害倍率增加'+n+'个百分点'+({repeat:'；每结算3个溢流刃元，额外攻击一次',hot:'；结算时温度至少70°C，伤害乘以'+(e.hotMultiplier??2),shield:'；获得等于溢流攻击结算伤害的护盾',recover:'；每结算3个溢流刃元，下回合开始生成1个刃元',delay:'；本回合溢流延迟至下个玩家回合结束，伤害翻倍',random:'；每个溢流刃元有50%概率额外攻击一次'}[e.mode]||'')+(e.status?'；每个溢流刃元命中后'+status(e,e.stacks||1):'');
case 'spawnEntity':return (e.from==='resource'?'记录出牌时持有的全部刃元并':e.from==='marks'?'消耗目标全部刃元印记并':'')+entity(e).replace('时：','时：').replaceAll('出牌时持有的刃元',e.from==='marks'?'已消耗的刃元印记':'实体内的刃元');
case 'overflowCounter':return '每累计结算'+n+'个溢流刃元，'+entity(e.entity);
case 'copyCard':return '生成'+n+'张此卡牌的临时复制，复制不再生成复制'+(e.copyBoost?'，复制卡牌的直接数值效果提升'+pct(e.copyBoost):'');
case 'createCard':return '生成'+n+'张临时卡牌「'+e.card.name+'」，费用'+e.card.cost+'Wh，升温'+e.card.heat+'°C；'+(e.snapshotShield?'提供相当于每个出牌时持有刃元的攻击力'+pct(40*e.snapshotShield/100)+'的护盾':nodes(e.card.effects||[]));
case 'exhaustCard':return '使用后将此卡牌移出本场战斗';
case 'shareShield':return '其他存活队友各获得相当于出牌时每个刃元的攻击力'+pct(40*n/100)+'的护盾';
case 'allyDraw':return '目标每有'+n+'层刃元印记，第一名其他存活队友抽1张牌';
case 'shieldRetain':return '本回合剩余护盾保留至下一玩家回合';
case 'shieldBreakWatch':return '本回合护盾首次被完全击破时，每个出牌时持有的刃元造成'+amount(n)+'的伤害';
case 'allStatus':return '每有'+n+'个出牌时持有的刃元，对所有存活敌人'+status(e,1);
case 'resourceRefund':return '每有'+n+'个出牌时持有的刃元，返还1Wh电量';
case 'endPlayerTurn':return '禁止本回合继续使用卡牌';
default:return '未支持自动描述的效果：'+e.op;
}}
let result=nodes(c.effects);if(c.onDiscard)result+='；主动弃置此卡牌时也执行其效果';if(c.exhaustDraw)result+='；此卡牌移出战斗后抽'+c.exhaustDraw+'张牌';return result+'。';
}

export const INITIAL_EQUIP_CAPACITY_GB=32;
export function modCapacity(m){const n=m.capacityGB??(m.kind==='aux'?2:m.tier===2?5:m.tier===1?3:2);if(!Number.isSafeInteger(n)||n<1)throw Error('MOD搭载容量必须为正整数');return n}
export function cardCapacity(c){const base=c.baseCapacityGB??1;if(!Number.isSafeInteger(base)||base<1)throw Error('基础卡牌容量无效');const total=base+(c.compiledMods||[]).reduce((n,m)=>n+modCapacity(m),0);if(!Number.isSafeInteger(total))throw Error('卡牌容量无效');return total}
export function validateLoadout(cards,capacity=INITIAL_EQUIP_CAPACITY_GB){if(!Number.isSafeInteger(capacity)||capacity<0)throw Error('AI搭载容量无效');if(!Array.isArray(cards)||!cards.length)throw Error('卡组至少需要一张卡牌');let used=0,ids=new Set();for(const c of cards){used+=cardCapacity(c);if(!Number.isSafeInteger(used))throw Error('卡组容量无效');for(const m of c.compiledMods||[]){if(m.uid!=null){if(ids.has(m.uid))throw Error('同一MOD实例不能重复搭载');ids.add(m.uid)}}}if(used>capacity)throw Error('AI搭载容量超限：'+used+'/'+capacity+'GB');return {used,capacity,remaining:capacity-used}}

/* Dive reward state is separate from battle state. Only an explicit choice grants a reward. */
export function createDive(actorIds,initialCapacity=INITIAL_EQUIP_CAPACITY_GB){
 if(!Array.isArray(actorIds)||!actorIds.length||actorIds.some(id=>typeof id!=='string'||!id)||new Set(actorIds).size!==actorIds.length||!Number.isSafeInteger(initialCapacity)||initialCapacity<1)throw Error('无效Dive配置');
 return {actors:actorIds.map(id=>({id,baseCapacityGB:initialCapacity,bonusCapacityGB:0})),pending:null,claimed:[],grants:[]};
}
export function diveCapacity(dive,actorId){
 const a=dive.actors.find(a=>a.id===actorId);if(!a)throw Error('未知AI');
 const n=a.baseCapacityGB+a.bonusCapacityGB;if(!Number.isSafeInteger(n)||n<1)throw Error('无效容量');return n;
}
export function offerDiveRewards(dive,offer){
 if(dive.pending||!offer||typeof offer.id!=='string'||!offer.id||dive.claimed.includes(offer.id)||!Array.isArray(offer.options)||!offer.options.length)throw Error('无效或重复奖励');
 const ids=new Set();for(const o of offer.options){if(typeof o.id!=='string'||!o.id||ids.has(o.id))throw Error('无效奖励选项');ids.add(o.id);if(o.type==='capacity'){diveCapacity(dive,o.actorId);if(!Number.isSafeInteger(o.amount)||o.amount<1)throw Error('无效容量奖励')}else if(!['mod','deckEdit','memory','personality','currency','repair'].includes(o.type))throw Error('未知奖励类型')}
 dive.pending=clone(offer);
}
export function chooseDiveReward(dive,optionId){
 const offer=dive.pending,o=offer?.options.find(o=>o.id===optionId);if(!o)throw Error('无效奖励选择');
 if(o.type==='capacity'){const a=dive.actors.find(a=>a.id===o.actorId);const next=diveCapacity(dive,o.actorId)+o.amount;if(!Number.isSafeInteger(next))throw Error('容量数值超出安全范围');a.bonusCapacityGB+=o.amount}
 else dive.grants.push({offerId:offer.id,...clone(o)});
 dive.claimed.push(offer.id);dive.pending=null;return clone(o);
}
export function initDiveDeck(s,dive,actorId,cards){
 const capacity=diveCapacity(dive,actorId);validateLoadout(cards,capacity);atomic(s,d=>{d.equipCapacityGB=capacity;initDeck(d,cards)});
}
