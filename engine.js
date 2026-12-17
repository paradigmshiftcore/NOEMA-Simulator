export const ops=['damage','shield','resource','consume','cool','heat','energy','draw','heal','overflowBoost','markRecall','markBurst','markTransfer','markExtra','status'];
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
export function compile(card,slots){let c=clone(card);for(const m of slots.filter(Boolean)){if(!Number.isFinite(m.value)||m.value<0)throw Error('Invalid MOD value');if(m.excludeREI&&c.frame==='REI')throw Error('旧版MOD');if(m.card&&m.card!==c.id)throw Error('卡牌不兼容');if(m.kind==='recipe'){c.effects=clone(m.effects);c.cost+=m.costDelta||0;c.heat+=m.heatDelta||0;c.description=m.description;continue}if(m.frame&&m.frame!==c.frame)throw Error('机体不兼容');if(m.kind==='append'){c.effects.push({op:m.op,n:m.value});continue}let fn=patches.get(m.kind);if(!fn)throw Error('Unknown patch '+m.kind);let found=false;function walk(es){return es.flatMap(e=>{if(e.children)return {...e,children:walk(e.children)};if(e.op!==m.op)return e;found=true;return fn(e,m)})}c.effects=walk(c.effects);if(!found)throw Error('不兼容: '+m.name)}return c}
export function state(cap,res,heat,energy,seed=12345,frame='',attack=100){return {attack,frame,enemy:{hp:20000,shield:3000,status:{}},hpDamage:0,shieldDamage:0,overflow:0,overflowDamage:0,overflowPower:20,overflowMode:'',overflowStatuses:[],overflowDelay:[],marks:0,otherMarks:0,cap,res:Math.max(0,Math.min(cap,res)),heat,energy,damage:0,shield:0,draw:0,heal:0,turn:1,queue:[],entities:[],log:[],events:0,seed:seed>>>0,lock:0,generated:0,consumed:0,paid:0,refunded:0}}
function rng(s){s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;return s.seed/4294967296}
function budget(s){if(++s.events>500)throw Error('Event limit')}
function emit(s,event,payload={}){budget(s);for(const entity of [...s.entities]){if(event==='resource'&&entity.inject){let n=Math.min(payload.amount,entity.cap-entity.count);entity.count+=n;payload.amount-=n;s.log.push('T'+s.turn+' 剑阵注入 '+n)}if(event==='turnEnd'){execute(s,entity.children,entity.count,1);entity.remaining--}}s.entities=s.entities.filter(e=>e.remaining>0);if(event==='turnEnd'&&s.frame==='REI'){const n=s.overflow,power=s.overflowPower,mode=s.overflowMode,statuses=s.overflowStatuses; s.overflowStatuses=[];s.overflow=0;s.overflowPower=20;s.overflowMode='';const strike=(count,pct,extraMode='',onHit=[])=>{for(let i=0;i<count&&s.enemy.hp>0;i++){let d=enemyDamage(s,pct*s.attack/100);s.overflowDamage+=d;s.marks++;for(const st of onHit)applyStatus(s,st.id,st.n);if(extraMode==='shield')s.shield+=d;if((extraMode==='repeat'&&(i+1)%3===0)||(extraMode==='random'&&rng(s)<.5))s.overflowDamage+=enemyDamage(s,pct*s.attack/100)}};for(const q of s.overflowDelay.filter(q=>q.turn<=s.turn))strike(q.count,q.power,'',q.statuses||[]);s.overflowDelay=s.overflowDelay.filter(q=>q.turn>s.turn);if(mode==='delay')s.overflowDelay.push({turn:s.turn+1,count:n,power:power*2,statuses});else strike(n,power*(mode==='hot'&&s.heat>=70?2:1),mode,statuses);if(mode==='recover')s.queue.push({at:s.turn+1,children:[{op:'resource',n:Math.floor(n/3)}],snapshot:0});}}
const statusDefs={break:{label:'递损'},heat:{label:'热蚀'},shield:{label:'解构'},leech:{label:'汲取'},delay:{label:'潜损'},virus:{label:'病毒'},team:{label:'信标'},sing:{label:'奇点'}};
export function applyStatus(s,id,n){if(s.enemy.hp<=0)return;if(!Object.hasOwn(statusDefs,id))throw Error('Unknown status '+id);s.enemy.status[id]=(s.enemy.status[id]||0)+Math.floor(n);if(id==='sing')while(s.enemy.status[id]>=12){s.enemy.status[id]-=12;enemyDamage(s,s.attack*3,false)}}
export function enemyDamage(s,n,hit=true){let t=s.enemy,b=t.status;if(n<=0||t.hp<=0)return 0;if(hit){n*=1+(b.break||0)*.05;b.break=0}n*=1+(b.heat||0)*.02;n=Math.floor(n+1e-9);let mult=1+(b.shield||0)*.05,absorb=Math.min(t.shield,Math.floor(n*mult));t.shield-=absorb;let loss=Math.min(t.hp,Math.max(0,n-Math.ceil(absorb/mult)));t.hp-=loss;s.damage+=n;s.hpDamage+=loss;s.shieldDamage+=absorb;s.log.push('T'+s.turn+' hit '+n+' / HP '+loss+' / shield '+absorb);if(hit&&b.leech>0){b.leech--;s.heal+=Math.floor(loss*.1)}return n}
export function enemyEnd(s){let b=s.enemy.status;if(b.delay){enemyDamage(s,b.delay*s.attack*.4,false);b.delay=0}if(b.virus){enemyDamage(s,b.virus*s.attack*.15,false);b.virus=Math.floor(b.virus/2)}b.heat=Math.floor((b.heat||0)/2)}
for(const op of ['shield','draw','heal'])registerEffect(op,(s,e,n)=>{s[op]+=n});
registerEffect('damage',(s,e,n)=>{if(s.frame==='REI')enemyDamage(s,n);else enemyDamage(s,n)});
registerEffect('status',(s,e,n)=>applyStatus(s,e.status,n));
registerEffect('resource',(s,e,n)=>{let p={amount:n};emit(s,'resource',p);let gain=Math.min(s.cap-s.res,p.amount);s.res+=gain;s.generated+=s.frame==='REI'?n:n-p.amount+gain;if(s.frame==='REI'){s.overflow+=p.amount-gain}});
registerEffect('overflowBoost',(s,e,n)=>{s.overflowPower+=n;if(e.mode)s.overflowMode=e.mode;if(e.status)s.overflowStatuses.push({id:e.status,n:e.stacks||1})});
registerEffect('markRecall',(s,e,n)=>{let count=s.marks;s.marks=0;effects.get('resource')(s,e,Math.floor(count*e.n))});
registerEffect('markBurst',(s,e,n)=>{enemyDamage(s,s.marks*n*s.attack/100);s.marks=0});
registerEffect('markExtra',(s,e,n)=>{let k=s.marks;if(e.mode==='damage')enemyDamage(s,k*n*s.attack/100);if(e.mode==='shield')s.shield+=Math.floor(k*n*s.attack/100);if(e.mode==='resource')effects.get('resource')(s,e,Math.floor(k/n));if(e.mode==='energy'&&k>=n)effects.get('energy')(s,e,1)});
registerEffect('markTransfer',(s,e,n)=>{s.otherMarks+=s.marks;s.marks=0});
registerEffect('consume',(s,e,n,snapshot)=>{let used=Math.ceil(Math.min(s.res,n||snapshot)*(1-Math.min(100,e.retain||0)/100));s.res-=used;s.consumed+=used});
registerEffect('cool',(s,e,n)=>{s.heat=Math.max(30,s.heat-n)});
registerEffect('heat',(s,e,n)=>{s.heat=Math.min(100,s.heat+n)});
registerEffect('energy',(s,e,n)=>{let gain=Math.max(0,Math.min(8-s.energy,n,Math.max(0,s.paid-s.refunded)));s.energy+=gain;s.refunded+=gain});
registerEffect('delay',(s,e,n,snapshot)=>{s.queue.push({at:s.turn+1,children:e.children.map(x=>({...x,n:x.n*e.n/100})),snapshot})});
registerEffect('persist',(s,e,n,snapshot)=>{if(s.entities.length>=8)throw Error('Entity limit');let scaled=e.children.some(x=>x.scale==='resource');s.entities.push({count:scaled?snapshot:1,cap:scaled?s.cap:1,inject:scaled,remaining:3,children:e.children.map(x=>({...x,n:x.n*e.n/100}))})});
registerEffect('random',(s,e,n,snapshot,depth)=>{let scaled=e.children.some(x=>x.scale==='resource'),count=scaled?snapshot:1;for(let i=0;i<count;i++){execute(s,e.children,1,depth+1);if(rng(s)<Math.min(1,e.n/100))execute(s,e.children.map(x=>({...x,noMark:true})),1,depth+1)}});
export function execute(s,es,snapshot=s.res,depth=0){if(depth>8)throw Error('Depth limit');for(const e of es){budget(s);if(!Number.isFinite(e.n)||e.n<0)throw Error('Invalid effect value');let fn=effects.get(e.op);if(!fn)throw Error('Unknown op '+e.op);let n=Math.floor((s.frame==='REI'&&['damage','shield'].includes(e.op)?s.attack/100:1)*(e.n+(s.res===0?(e.emptyBonus||0):0))*(e.scale==='resource'?snapshot:1));if(s.frame==='REI'&&e.op==='damage'&&e.scale==='resource'){for(let i=0;i<snapshot;i++){if(s.enemy.hp<=0)break;enemyDamage(s,e.n*s.attack/100);if(!e.noMark)s.marks++;if(e.status)applyStatus(s,e.status,e.stacks||1)}}else fn(s,e,n,snapshot,depth);s.log.push('T'+s.turn+' '+e.op+' '+n)}}
function playUnsafe(s,c){s.frame=c.frame;if(s.energy<c.cost||s.lock||s.heat>=100)throw Error('电量不足或过热');s.events=0;s.energy-=c.cost;s.paid+=c.cost;s.heat=Math.max(30,Math.min(100,s.heat+c.heat));execute(s,c.effects);if(s.heat>=100)s.lock=3}
function nextUnsafe(s){s.events=0;emit(s,'turnEnd');enemyEnd(s);s.turn++;s.energy=4;s.heat=Math.max(30,s.heat-10);s.lock=Math.max(0,s.lock-1);let due=s.queue.filter(x=>x.at<=s.turn);s.queue=s.queue.filter(x=>x.at>s.turn);for(const x of due)execute(s,x.children,x.snapshot)}
export function measure(c,{cap,res,heat=50,energy=4,horizon=3,trials=64,marks=8,attack=100}){let keys=['damage','shield','generated','consumed','draw','heal','refunded','paid','heat','overflowDamage','overflow','marks','otherMarks'],out=Object.fromEntries(keys.map(k=>[k,0]));for(let i=0;i<trials;i++){let s=state(cap,res,heat,energy,Math.imul(i+1,2654435761),c.frame,attack);s.marks=marks;play(s,c);for(let j=0;j<horizon;j++){if(j===horizon-1){emit(s,'turnEnd');enemyEnd(s);break}next(s)}for(let k of keys)out[k]+=s[k]/trials}return out}

function atomic(s,fn){const draft=clone(s);fn(draft);Object.assign(s,draft)}
export function play(s,c){atomic(s,d=>playUnsafe(d,c))}
export function next(s){atomic(s,nextUnsafe)}
