export const ops=['damage','shield','resource','consume','cool','heat','energy','draw','heal','overflowBoost','markRecall','markBurst','markTransfer','markExtra'];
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
export function state(cap,res,heat,energy,seed=12345,frame=''){return {frame,overflow:0,overflowDamage:0,overflowPower:20,overflowMode:'',overflowDelay:[],marks:0,otherMarks:0,cap,res:Math.max(0,Math.min(cap,res)),heat,energy,damage:0,shield:0,draw:0,heal:0,turn:1,queue:[],entities:[],log:[],events:0,seed:seed>>>0,lock:0,generated:0,consumed:0,paid:0,refunded:0}}
function rng(s){s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;return s.seed/4294967296}
function budget(s){if(++s.events>500)throw Error('Event limit')}
function emit(s,event,payload={}){budget(s);for(const entity of [...s.entities]){if(event==='resource'&&entity.inject){let n=Math.min(payload.amount,entity.cap-entity.count);entity.count+=n;payload.amount-=n;s.log.push('T'+s.turn+' 剑阵注入 '+n)}if(event==='turnEnd'){execute(s,entity.children,entity.count,1);entity.remaining--}}s.entities=s.entities.filter(e=>e.remaining>0);if(event==='turnEnd'&&s.frame==='REI'){let n=s.overflow,d=n*s.overflowPower;for(const q of s.overflowDelay.filter(q=>q.turn<=s.turn)){s.damage+=q.damage;s.overflowDamage+=q.damage;s.marks+=q.count}s.overflowDelay=s.overflowDelay.filter(q=>q.turn>s.turn);if(s.overflowMode==='repeat')d+=Math.floor(n/3)*s.overflowPower;if(s.overflowMode==='random')for(let i=0;i<n;i++)if(rng(s)<.5)d+=s.overflowPower;if(s.overflowMode==='shield')s.shield+=d;if(s.overflowMode==='hot'&&s.heat>=70)d*=2;if(s.overflowMode==='recover')s.queue.push({at:s.turn+1,children:[{op:'resource',n:Math.floor(n/3)}],snapshot:0});if(s.overflowMode==='delay'){s.overflowDelay.push({turn:s.turn+1,damage:d*2,count:n});d=0;n=0}s.overflowMode='';s.damage+=d;s.overflowDamage+=d;s.marks+=n;s.overflow=0;s.overflowPower=20;if(n)s.log.push('刃元溢流 '+n+' × '+(d/n)+' = '+d)}}
for(const op of ['damage','shield','draw','heal'])registerEffect(op,(s,e,n)=>{s[op]+=n});
registerEffect('resource',(s,e,n)=>{let p={amount:n};emit(s,'resource',p);let gain=Math.min(s.cap-s.res,p.amount);s.res+=gain;s.generated+=s.frame==='REI'?n:n-p.amount+gain;if(s.frame==='REI'){s.overflow+=p.amount-gain}});
registerEffect('overflowBoost',(s,e,n)=>{s.overflowPower+=n;if(e.mode)s.overflowMode=e.mode});
registerEffect('markRecall',(s,e,n)=>{let count=s.marks;s.marks=0;effects.get('resource')(s,e,Math.floor(count*n))});
registerEffect('markBurst',(s,e,n)=>{s.damage+=s.marks*n;s.marks=0});
registerEffect('markExtra',(s,e,n)=>{let k=s.marks;if(e.mode==='damage')s.damage+=k*n;if(e.mode==='shield')s.shield+=k*n;if(e.mode==='resource')effects.get('resource')(s,e,Math.floor(k/n));if(e.mode==='energy'&&k>=n)effects.get('energy')(s,e,1)});
registerEffect('markTransfer',(s,e,n)=>{s.otherMarks+=s.marks;s.marks=0});
registerEffect('consume',(s,e,n,snapshot)=>{let used=Math.ceil(Math.min(s.res,n||snapshot)*(1-Math.min(100,e.retain||0)/100));s.res-=used;s.consumed+=used});
registerEffect('cool',(s,e,n)=>{s.heat=Math.max(30,s.heat-n)});
registerEffect('heat',(s,e,n)=>{s.heat=Math.min(100,s.heat+n)});
registerEffect('energy',(s,e,n)=>{let gain=Math.max(0,Math.min(8-s.energy,n,Math.max(0,s.paid-s.refunded)));s.energy+=gain;s.refunded+=gain});
registerEffect('delay',(s,e,n,snapshot)=>{s.queue.push({at:s.turn+1,children:e.children.map(x=>({...x,n:x.n*e.n/100})),snapshot})});
registerEffect('persist',(s,e,n,snapshot)=>{if(s.entities.length>=8)throw Error('Entity limit');let scaled=e.children.some(x=>x.scale==='resource');s.entities.push({count:scaled?snapshot:1,cap:scaled?s.cap:1,inject:scaled,remaining:3,children:e.children.map(x=>({...x,n:x.n*e.n/100}))})});
registerEffect('random',(s,e,n,snapshot,depth)=>{let scaled=e.children.some(x=>x.scale==='resource'),count=scaled?snapshot:1;for(let i=0;i<count;i++){execute(s,e.children,1,depth+1);if(rng(s)<Math.min(1,e.n/100))execute(s,e.children.map(x=>({...x,noMark:true})),1,depth+1)}});
export function execute(s,es,snapshot=s.res,depth=0){if(depth>8)throw Error('Depth limit');for(const e of es){budget(s);if(!Number.isFinite(e.n)||e.n<0)throw Error('Invalid effect value');let fn=effects.get(e.op);if(!fn)throw Error('Unknown op '+e.op);let n=Math.floor((e.n+(s.res===0?(e.emptyBonus||0):0))*(e.scale==='resource'?snapshot:1));fn(s,e,n,snapshot,depth);if(s.frame==='REI'&&e.op==='damage'&&e.scale==='resource'&&n>0&&!e.noMark)s.marks+=snapshot;s.log.push('T'+s.turn+' '+e.op+' '+n)}}
export function play(s,c){s.frame=c.frame;if(s.energy<c.cost||s.lock||s.heat>=100)throw Error('电量不足或过热');s.events=0;s.energy-=c.cost;s.paid+=c.cost;s.heat=Math.max(30,Math.min(100,s.heat+c.heat));execute(s,c.effects);if(s.heat>=100)s.lock=3}
export function next(s){s.events=0;emit(s,'turnEnd');s.turn++;s.energy=4;s.heat=Math.max(30,s.heat-10);s.lock=Math.max(0,s.lock-1);let due=s.queue.filter(x=>x.at<=s.turn);s.queue=s.queue.filter(x=>x.at>s.turn);for(const x of due)execute(s,x.children,x.snapshot)}
export function measure(c,{cap,res,heat=50,energy=4,horizon=3,trials=64,marks=8}){let keys=['damage','shield','generated','consumed','draw','heal','refunded','paid','heat','overflowDamage','overflow','marks','otherMarks'],out=Object.fromEntries(keys.map(k=>[k,0]));for(let i=0;i<trials;i++){let s=state(cap,res,heat,energy,Math.imul(i+1,2654435761),c.frame);s.marks=marks;play(s,c);for(let j=0;j<horizon;j++){if(j===horizon-1){emit(s,'turnEnd');break}next(s)}for(let k of keys)out[k]+=s[k]/trials}return out}
