// The app itself. It stays in its own file because index.html blocks scripts written inside the page.
{
/* ---------- helpers ---------- */
const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const clone=o=>JSON.parse(JSON.stringify(o));
const uidGen=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const pad=n=>String(n).padStart(2,'0');
const ymd=(d=new Date())=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const day=s=>{const[a,b,c]=String(s).split('-').map(Number);return new Date(a,b-1,c)};
const fmtD=(s,o={weekday:'short',month:'short',day:'numeric'})=>day(s).toLocaleDateString(undefined,o);
const ago=s=>{const n=Math.round((day(ymd())-day(s))/864e5);return n===0?'Today':n===1?'Yesterday':n>0&&n<7?n+' days ago':fmtD(s,{month:'short',day:'numeric',year:day(s).getFullYear()===new Date().getFullYear()?undefined:'numeric'})};
const r1=n=>Math.round(n*10)/10;
const nf=n=>r1(n).toLocaleString();
const conv=(w,a,b)=>a===b?w:a==='lb'?w*.45359237:w/.45359237;
const val=v=>{const t=String(v??'').trim().replace(',','.');if(t==='')return null;const n=Number(t);return Number.isFinite(n)&&n>=0?n:null};
const ls={get(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};

/* ---------- exercises ---------- */
const KIND={b:'Barbell',d:'Dumbbell',m:'Machine or cable',w:'Bodyweight',a:'Assisted: the weight helps you'};
const EX=Object.entries({
Chest:'Bench press:b,Incline bench press:b,Dumbbell bench press:d,Incline dumbbell press:d,Chest fly:d,Cable crossover:m,Chest press machine:m,Push-up:w,Dip:w,Assisted dip:a',
Back:'Deadlift:b,Barbell row:b,Pendlay row:b,Dumbbell row:d,Lat pulldown:m,Seated cable row:m,Pull-up:w,Assisted pull-up:a,Chin-up:w,Face pull:m,Barbell shrug:b',
Shoulders:'Overhead press:b,Push press:b,Dumbbell shoulder press:d,Lateral raise:d,Rear delt fly:d',
Legs:'Back squat:b,Front squat:b,Romanian deadlift:b,Sumo deadlift:b,Hip thrust:b,Leg press:m,Leg extension:m,Leg curl:m,Bulgarian split squat:d,Goblet squat:d,Walking lunge:d,Standing calf raise:m',
Arms:'Barbell curl:b,Dumbbell curl:d,Hammer curl:d,Close-grip bench press:b,Skull crusher:b,Triceps pushdown:m,Overhead triceps extension:m',
Core:'Plank:w,Hanging leg raise:w,Cable crunch:m,Ab wheel rollout:w',
Olympic:'Power clean:b,Clean and jerk:b,Snatch:b'}).flatMap(([g,s])=>s.split(',').map(x=>{const[n,k]=x.split(':');return{n,k,g}}));
const PLAN=[['Push day','Bench press,Overhead press,Incline dumbbell press,Lateral raise,Triceps pushdown'],['Pull day','Deadlift,Barbell row,Lat pulldown,Face pull,Barbell curl'],['Leg day','Back squat,Romanian deadlift,Leg press,Leg curl,Standing calf raise'],['Full body','Back squat,Bench press,Barbell row,Overhead press,Hanging leg raise']];
const kindOf=n=>EX.find(e=>e.n===n)?.k||known().find(e=>e.n===n)?.k||'b';

/* ---------- storage: everything lives on this device ---------- */
const KEY='liftlog.data',APP=25; /* same number as VERSION in sw.js */
let base=ls.get(KEY)||{},memo=null,broken=false;
const doc=id=>base[id];
const all=()=>memo||=Object.keys(base).filter(id=>Array.isArray(base[id]?.ex)).map(id=>({id,...base[id]}));
const past=()=>all().filter(w=>!w.active).sort((a,b)=>b.date.localeCompare(a.date)||b.start-a.start);
const runs=()=>Object.keys(base).filter(id=>base[id]?.cardio).map(id=>({id,...base[id]}));
const every=()=>[...past(),...runs()].sort((a,b)=>b.date.localeCompare(a.date)||b.start-a.start);
const conf=()=>({unit:'lb',rest:120,...doc('settings')});
const draft=()=>all().filter(w=>w.active).sort((a,b)=>b.start-a.start)[0];
function commit(){
  memo=null;
  try{localStorage.setItem(KEY,JSON.stringify(base));broken=false}catch{broken=true}
  $('#note').hidden=!broken;$('#note div').textContent=broken?'This phone is not letting the app save. Download a backup now from the Log page, before closing the app.':'';
  return!broken}
function put(id,data){
  if(data){data=clone(data);delete data.id;base[id]=data}else delete base[id];
  commit()}
/* One workout, recorded twice: logged here and on the watch. The copy logged here stays as it is and the watch's copy is
   tucked inside it (watch:{id,data}), so nothing counts twice and the two can be separated again (apart). Returns how many were joined. */
function pair(){
  const G=Object.keys(base).filter(id=>isLift(base[id])&&id!==edit?.id);
  const H=Object.keys(base).filter(id=>Array.isArray(base[id]?.ex)&&base[id].src!=='garmin'&&!base[id].active&&id!==edit?.id);
  const apart=new Set(H.map(h=>base[h].apart).filter(Boolean)),left=new Set(G.filter(g=>!apart.has(g)));let n=0;
  const free=()=>H.filter(h=>!base[h].watch&&!base[h].apart),join=(h,g)=>{base[h].watch={id:g,data:base[g]};delete base[g];left.delete(g);n++};
  /* already joined, and here again from a file or a backup */
  for(const g of[...left]){const h=H.find(h=>base[h].watch&&(base[h].watch.id===g||Math.abs(base[h].watch.data.start-base[g].start)<12e4));if(h){if(!base[g].csv||base[h].watch.data.csv)join(h,g);else{delete base[g];left.delete(g);n++}}}
  /* logged as it happened: the times overlap, or are within 15 minutes */
  for(const g of[...left]){const w=base[g],end=w.end||w.start+(w.time||0)*1000;
    const o=h=>Math.min(end,base[h].end)-Math.max(w.start,base[h].start),h=free().filter(h=>base[h].end>base[h].start&&o(h)>=-9e5).sort((a,b)=>o(b)-o(a))[0];if(h)join(h,g)}
  /* logged at another time, such as typed in that evening: join when that day has just one of each */
  for(const g of[...left]){const d=base[g].date,a=free().filter(h=>base[h].date===d);if(a.length===1&&[...left].filter(x=>base[x].date===d).length===1)join(a[0],g)}
  if(n)commit();return n}
/* lifts from the watch that could be the same workout as this one: joined by hand when the app was not sure */
const isLift=w=>!!w&&w.src==='garmin'&&(!!w.ex||w.sport==='Strength');
const twin=w=>w.src==='garmin'||w.watch?null:Object.keys(base).filter(id=>isLift(base[id])&&Math.abs(day(base[id].date)-day(w.date))<9e7).sort((a,b)=>(base[a].date!==w.date)-(base[b].date!==w.date)||Math.abs(base[a].start-w.start)-Math.abs(base[b].start-w.start))[0]||null;
/* another open copy of the app changed the log */
addEventListener('storage',e=>{if(e.key===KEY){base=ls.get(KEY)||{};memo=null;refresh()}});
/* never rebuild under someone's fingers */
let stale=false;
const typing=()=>document.activeElement?.matches?.('main input,main textarea');
function refresh(){if(typing())stale=true;else draw()}
addEventListener('focusout',()=>setTimeout(()=>{if(stale&&!typing()){stale=false;draw()}},50));

/* ---------- lifting maths ---------- */
const good=s=>s.done&&!s.warm&&s.r>0;
const e1=(w,r)=>r>12||!w?0:r===1?w:w*(1+r/30);
/* on an assisted lift the weight typed in is help, so less is harder: what is lifted is body weight minus the help */
const helped=e=>e.k==='a'||/\bassist/i.test(e.n);
const bodyOf=(w,u)=>conv(w?.bw||conf().bw||0,'kg',u);
const load=(e,s,w,u)=>{const x=conv(s.w||0,w.unit,u);if(!helped(e))return x;const b=bodyOf(w,u);return b?Math.max(0,b-x):0};
const vol=(w,u)=>w.ex.reduce((t,e)=>t+e.sets.filter(good).reduce((a,s)=>a+load(e,s,w,u)*s.r,0),0);
const nsets=w=>w.ex.reduce((t,e)=>t+e.sets.filter(s=>s.done&&!s.warm).length,0);
const sets2=n=>n+(n===1?' set':' sets');
const known=()=>{const m=new Map;for(const w of past())for(const e of w.ex)if(!m.has(e.n))m.set(e.n,{n:e.n,k:e.k,g:'Used before'});return[...m.values()]};
const lastOf=(n,not)=>{for(const w of past()){if(w.id===not?.id||(not&&(w.date>not.date)))continue;const e=w.ex.find(e=>e.n===n&&e.sets.some(s=>s.done));if(e)return{w,e}}};
const setTxt=(s,u,to=u,help)=>help?`${s.w?nf(conv(s.w,u,to)):'no'} help × ${s.r}`:s.w?`${nf(conv(s.w,u,to))} × ${s.r}`:`${s.r} reps`;
function series(n){const u=conf().unit;return past().slice().reverse().flatMap(w=>{const c=w.ex.filter(e=>e.n===n).flatMap(e=>e.sets.filter(good).map(s=>({w:load(e,s,w,u),r:s.r,...(helped(e)?{help:conv(s.w||0,w.unit,u)}:{})})));if(!c.length)return[];const hard=s=>s.w||-(s.help||0);
  return[{date:w.date,id:w.id,e1:Math.max(...c.map(s=>e1(s.w,s.r))),top:c.reduce((a,s)=>hard(s)>hard(a)||(hard(s)===hard(a)&&s.r>a.r)?s:a),vol:c.reduce((a,s)=>a+s.w*s.r,0),reps:Math.max(...c.map(s=>s.r))}]})}
/* best estimated max before this workout, in its own unit. Assisted lifts all use today's body weight, so a change on the scale is not a new best */
function bestBefore(n,wk){let b=0;for(const w of past()){if(w.id===wk.id||w.date>wk.date)continue;for(const e of w.ex)if(e.n===n)for(const s of e.sets)if(good(s))b=Math.max(b,e1(bestLoad(e,s,w.unit,wk),s.r))}return b}
const bestLoad=(e,s,unit,wk)=>load(e,s,{unit,bw:wk.bw},wk.unit);

/* ---------- runs and other cardio: miles go with pounds, kilometres with kilograms ---------- */
const DU=()=>conf().unit==='lb'?'mi':'km',far=m=>m/(DU()==='mi'?1609.344:1000);
const clock=t=>{t=Math.round(t);const h=Math.floor(t/3600),m=Math.floor(t/60)%60;return(h?h+':'+pad(m):m)+':'+pad(t%60)};
const paced=w=>['Run','Walk','Hike'].includes(w.sport)&&w.dist>0;
const d2=n=>(Math.round(n*100)/100).toLocaleString();
const runTxt=w=>[w.sets?sets2(w.sets):'',w.reps?`${nf(w.reps)} reps`:'',w.dist?d2(far(w.dist))+' '+DU():'',clock(w.time),paced(w)?clock(w.time/far(w.dist))+' /'+DU():''].filter(Boolean).join(', ');

/* ---------- progressive overload: what to lift this time ---------- */
const LEG=/squat|deadlift|leg press|leg ext|leg curl|hip thrust|glute|lunge|calf|good morning/i;
const RAISE=/lateral raise|front raise|rear delt/i; /* small lifts where the aim is simply to beat last time's reps */
const stepOf=(n,k,u)=>{const big=LEG.test(n);return u==='lb'?(big&&k!=='d'?10:5):k==='d'?2:big?5:2.5};
/* two ways of training: heavy, never under 6 reps, or lighter for 12 to 15 */
const STYLE={heavy:[6,10,'heavy'],high:[12,15,'higher reps']};
const styleOf=a=>a.best>10?'high':'heavy';
/* each past session of a lift, newest first: top weight (least help, on an assisted lift), and the reps done at it */
function sessions(n,wk){const out=[];let help=false;for(const w of past()){if(w.id===wk.id||w.date>wk.date)continue;
    const es=w.ex.filter(e=>e.n===n);help||=es.some(helped);const ss=es.flatMap(e=>e.sets.filter(good)).map(s=>({w:r1(conv(s.w||0,w.unit,wk.unit)),r:s.r}));if(!ss.length)continue;
    const top=Math[help?'min':'max'](...ss.map(s=>s.w)),reps=ss.filter(s=>s.w===top).map(s=>s.r);out.push({date:w.date,top,best:Math.max(...reps),low:Math.min(...reps)});if(out.length===20)break}
  return out}
function plan(n,k,wk){
  const p=lastOf(n,wk),S=sessions(n,wk),a=S[0];if(!p||!a)return null;
  const u=wk.unit,inc=stepOf(n,k,u),t=u==='lb'?5:k==='d'?2:2.5,gap=x=>Math.round((day(wk.date)-day(x.date))/864e5),days=gap(a);
  const when=(x,d=gap(x))=>d<1?'earlier today':d===1?'yesterday':d<14?`${d} days ago`:`${Math.round(d/7)} weeks ago`;
  const down=x=>Math.max(Math.floor(x/t+1e-6)*t,Math.min(a.top,k==='b'&&a.top>=BAR[u]?BAR[u]:t));
  const rest=days>=84?.7:days>=42?.8:days>=21?.9:1; /* lighter after a long break */
  const st=wk.style||styleOf(a),[lo,hi,label]=STYLE[st],out=(w,r,why,keep,top=hi)=>{
    const f=a.top?w/a.top:1,sets=p.e.sets.filter(s=>s.done).map(s=>{const x=r1(conv(s.w||0,p.w.unit,u));
      return!s.warm&&x===a.top?{w,r:keep?Math.min(Math.max(top,r),Math.max(r,s.r)):r}:{w:f===1?x:Math.min(w,Math.max(Math.round(x*f/t)*t,Math.min(x,t))),r:s.r}});
    return{sets,w,r,why,lo:Math.min(lo,r),hi:Math.max(top,r)}};
  if(RAISE.test(n)){const more=rest<1||days<1?0:1,sets=p.e.sets.filter(s=>s.done).map(s=>({w:r1(conv(s.w||0,p.w.unit,u)),r:s.r+(s.warm?0:more)})),r=a.best+more;
    return{sets,w:a.top,r,beat:true,why:more?`One more rep per set than ${when(a)}.${a.low>=20?' You are at 20 or more, so a heavier weight is an option.':''}`:`Match last time: you did this ${when(a)}.`}}
  if(a.top&&helped({n,k}))return easeHelp();
  if(!a.top){ /* bodyweight: only reps to work with */
    if(rest<1)return out(0,Math.max(1,Math.round(a.best*(days>=42?.7:.8))),`Easing back in: you last did this ${when(a)}.`);
    return a.low<a.best||days>=14||days<1?out(0,a.best,`Aim for ${a.best} on every set. Last time was ${when(a)}.`):out(0,a.best+1,`One more rep: you got ${a.best} on every set ${when(a)}.`)}
  /* assisted lifts run the same rules backwards: getting stronger means less help */
  function easeHelp(){
    const known=bodyOf(wk,u),B=Math.max(known||(u==='lb'?180:80),a.top+t),A=a.top,L=x=>B-x,help=x=>Math.max(0,Math.ceil((B-x)/t-1e-6)*t),amt=x=>x?`${nf(x)} ${u} of help`:'no help';
    const done=(w,r,why,keep,guess)=>({help:true,w,r,lo:Math.min(lo,r),hi:Math.max(hi,r),why:why+(guess&&!known?' Add your body weight in Settings for a closer number.':''),
      sets:p.e.sets.filter(s=>s.done).map(s=>{const x=r1(conv(s.w||0,p.w.unit,u));return!s.warm&&x===A?{w,r:keep?Math.min(Math.max(hi,r),Math.max(r,s.r)):r}:{w:Math.max(w,x+Math.max(0,w-A)),r:s.r}})});
    if(st!==styleOf(a)){
      const r=st==='heavy'?8:12,can=e1Any(L(A),a.best)/(1+r/30)*.95*rest,b=S.find(x=>styleOf(x)===st&&gap(x)<=84);
      let w=help(can),why=`Switching to ${label}: worked out from ${amt(A)} × ${a.best}, ${when(a)}.`;
      if(b){const next=b.low>=hi?r1(Math.max(0,b.top-t)):b.top;if(L(next)<=can*1.03){w=next;why=`Back to ${label}: last time that was ${amt(b.top)} × ${b.low===b.best?b.best:b.low+' to '+b.best}, ${when(b)}.`}}
      return done(w,r,why+(rest<1?' More help still because of the break.':''),false,true)}
    if(rest<1)return done(Math.max(A,help(L(A)*rest)),Math.min(hi,Math.max(lo,a.low)),`More help to ease back in: you last did this ${when(a)}.`,false,true);
    let stuck=0;while(S[stuck]&&S[stuck].top===A&&S[stuck].low<lo&&styleOf(S[stuck])===st)stuck++;
    let since=0;while(S[since+1]&&S[since+1].top===A)since++;
    const raised=S[since+1]&&S[since+1].top>A&&styleOf(S[since+1])===st&&gap(S[since])<6;
    if(a.best<lo&&st==='heavy')return done(help(L(A)*.93),lo,`A little more help, to stay at ${lo} reps or more: you got ${a.best} with ${amt(A)}.`,false,true);
    if(stuck>=3)return done(help(L(A)*.9),lo,`More help to reset: ${stuck} sessions in a row had a set under ${lo} reps with ${amt(A)}.`,false,true);
    if(a.low<lo)return done(A,lo,`Same help: get every set to ${lo} or more. Your lowest was ${a.low}, ${when(a)}.`,true);
    if(days<1||days>=14||raised)return done(A,Math.min(hi,a.low),raised&&days>=1&&days<14?'Same as last time: you already cut the help this week.':`Same as last time: you did this ${when(a)}.`,true);
    if(a.low<hi)return done(A,a.low+1,`Same help, more reps: cut the help once every set reaches ${hi}. Your lowest was ${a.low}, ${when(a)}.`,true);
    const w=r1(Math.max(0,A-t));return done(w,hi-2,`${nf(r1(A-w))} ${u} less help: you got ${a.low} or more on every set with ${nf(A)} ${u}, ${when(a)}.`)}
  if(st!==styleOf(a)){
    /* switching: what the latest session says you can do for these reps, a little under, and no more than one step past last time in this style */
    const r=st==='heavy'?8:12,can=e1Any(a.top,a.best)/(1+r/30)*.95*rest,b=S.find(x=>styleOf(x)===st&&gap(x)<=84);
    let w=down(can),why=`Switching to ${label}: worked out from ${nf(a.top)} ${u} × ${a.best}, ${when(a)}.`;
    if(b){const next=b.low>=hi?b.top+(inc<=b.top*.1?inc:t):b.top;if(next<=can*1.03){w=r1(next);why=`Back to ${label}: last time that was ${nf(b.top)} ${u} × ${b.low===b.best?b.best:b.low+' to '+b.best}, ${when(b)}.`}else why=`Back to ${label}, a bit under your ${nf(b.top)} ${u} from ${when(b)}, going by your latest session.`}
    return out(w,r,why+(rest<1?' Lighter still because of the break.':''))}
  if(rest<1){const w=down(a.top*rest),off=Math.round((1-w/a.top)*100);return out(w,Math.min(hi,Math.max(lo,a.low)),off?`Easing back in at ${off}% less: you last did this ${when(a)}.`:`Same weight to ease back in: you last did this ${when(a)}.`)}
  let stuck=0;while(S[stuck]&&S[stuck].top===a.top&&S[stuck].low<lo&&styleOf(S[stuck])===st)stuck++;
  let since=0;while(S[since+1]&&S[since+1].top===a.top)since++;
  const raised=S[since+1]&&S[since+1].top<a.top&&styleOf(S[since+1])===st&&gap(S[since])<6;
  if(a.best<lo&&st==='heavy'){const w=down(a.top*.93);return out(w,lo,`A little lighter, to stay at ${lo} reps or more: you got ${a.best} at ${nf(a.top)} ${u}.`)}
  if(stuck>=3){const w=down(a.top*.9);return out(w,lo,`Down ${nf(r1(a.top-w))} ${u} to reset: ${stuck} sessions in a row had a set under ${lo} reps at ${nf(a.top)} ${u}.`)}
  if(a.low<lo)return out(a.top,lo,`Same weight: get every set to ${lo} or more. Your lowest was ${a.low}, ${when(a)}.`,true);
  if(days<1||days>=14||raised)return out(a.top,Math.min(hi,a.low),raised&&days>=1&&days<14?'Same as last time: you already went up this week.':`Same as last time: you did this ${when(a)}.`,true);
  /* a jump is kept to about 10%; lighter weights earn it with extra reps first */
  const j=[inc,inc/2].filter(x=>x>=t).find(x=>x<=a.top*.1+1e-6),goal=j?hi:hi+5;
  if(a.low<goal)return out(a.top,a.low+1,`Same weight, more reps: go up once every set reaches ${goal}. Your lowest was ${a.low}, ${when(a)}.`,true,goal);
  return out(r1(a.top+(j||t)),j?hi-2:lo,`Up ${nf(j||t)} ${u}: you got ${a.low} or more on every ${nf(a.top)} ${u} set ${when(a)}.`)}
const e1Any=(w,r)=>r<=1?w:w*(1+Math.min(r,15)/30);
/* how many sessions in a row a lift has been heavy */
const heavyRun=(n,wk)=>{const S=sessions(n,wk);let i=0;while(S[i]?.top&&styleOf(S[i])==='heavy')i++;return i};
function styleBox(w){const old=w.ex.filter(e=>!RAISE.test(e.n)&&lastOf(e.n,w));if(!old.length)return'';
  const run=old.map(e=>[heavyRun(e.n,w),e.n]).sort((a,b)=>b[0]-a[0])[0];
  return`<section><h3 style="margin-bottom:8px">Rep goal</h3><div class="seg" role="group" aria-label="Rep goal">${[['','Same as last time'],['heavy','Heavy, 6–10'],['high','Higher reps, 12–15']].map(([v,t])=>`<button data-a="style" data-m="${v}" aria-pressed="${(w.style||'')===v}">${t}</button>`).join('')}</div>${run[0]>=2&&w.style!=='high'?`<p class="dim" style="font-size:15px;margin-top:8px">${esc(run[1])} has been heavy ${run[0]} sessions in a row. You could go back to 12–15 today.</p>`:''}</section>`}

/* ---------- the bar ---------- */
const PL={lb:[[45,'#2f6fdd',150],[35,'#f2c52b',136],[25,'#2f9e55',116],[10,'#f4f4f2',90],[5,'#2f6fdd',70],[2.5,'#d8323f',56]],
kg:[[25,'#d8323f',150],[20,'#2f6fdd',150],[15,'#f2c52b',136],[10,'#2f9e55',116],[5,'#f4f4f2',84],[2.5,'#d8323f',66],[1.25,'#b9bdc1',54]]};
const BAR={lb:45,kg:20};
function plates(w,u){let left=(w-BAR[u])/2;const out=[];if(left<0)return{out,left:0,under:true};for(const p of PL[u])while(left>=p[0]-1e-6&&out.length<12){out.push(p);left-=p[0]}return{out,left:left<.01?0:left}}
function barSvg(w,u){
  const p=plates(w,u).out;let x=196,s='';
  const tw=p.length>7?17:26;
  for(const[k,c,h]of p){const W=k>=10?tw:tw-6,dark=['#f2c52b','#f4f4f2','#b9bdc1'].includes(c);
    s+=`<rect x="${x}" y="${95-h/2}" width="${W}" height="${h}" rx="4" fill="${c}"/><rect x="${x+W-5}" y="${95-h/2}" width="5" height="${h}" rx="2.500" fill="#000" opacity=".22"/><rect x="${x+2}" y="${95-h/2+5}" width="3" height="${h-10}" rx="1.500" fill="#fff" opacity=".35"/>`;
    s+=`<text x="${x+W/2-1}" y="95" transform="rotate(-90 ${x+W/2-1} 95)" text-anchor="middle" dominant-baseline="central" font-family="Barlow Condensed,Arial Narrow,sans-serif" font-weight="700" font-size="${W>18?17:13}" fill="${dark?'#17181a':'#fff'}">${k}</text>`;x+=W+2}
  return`<svg viewBox="0 0 440 190" role="img" aria-label="${p.length?'Plates on each side: '+p.map(a=>a[0]).join(', '):'Empty bar'}"><rect x="0" y="89" width="184" height="12" fill="#b9bdc1"/><rect x="0" y="96" width="184" height="5" fill="#7f858b"/><rect x="0" y="89" width="120" height="12" fill="url(#kn)"/><defs><pattern id="kn" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5L5 0M0 0L5 5" stroke="#5f656b" stroke-width=".8"/></pattern></defs><rect x="196" y="84" width="236" height="22" rx="2" fill="#c9cdd1"/><rect x="196" y="97" width="236" height="9" rx="2" fill="#8c9298"/><rect x="180" y="74" width="14" height="42" rx="3" fill="#d9dcdf"/><rect x="188" y="74" width="6" height="42" rx="3" fill="#8c9298"/>${s}<rect x="${x+1}" y="76" width="12" height="38" rx="3" fill="#4b5056"/><rect x="${x+4}" y="68" width="6" height="12" rx="2" fill="#d8323f"/></svg>`}
function plateTxt(w,u){const p=plates(w,u);if(p.under)return`Lighter than the ${BAR[u]} ${u} bar`;if(!p.out.length&&!p.left)return`Just the ${BAR[u]} ${u} bar`;const m=new Map;p.out.forEach(a=>m.set(a[0],(m.get(a[0])||0)+1));return'Each side: '+[...m].map(([k,n])=>n>1?`${n} × ${k}`:k).join(' + ')+(p.left?` (${nf(p.left*2)} ${u} short with standard plates)`:'')}

/* ---------- state ---------- */
let canInstall=null,edit=null,rest=null,ui={ex:'',metric:'e1',find:'',open:{}};
const view=()=>['log','plan','history','progress'].includes(location.hash.slice(1))?location.hash.slice(1):'log';
let live=null; /* the workout object on screen */
const newSets=(n,wk)=>{const p=lastOf(n,wk);const k=p?p.e.sets.filter(s=>s.done).length:3;return Array.from({length:Math.max(1,k)},(_,i)=>({w:null,r:null,done:false,warm:!!p?.e.sets.filter(s=>s.done)[i]?.warm}))};
function begin(name,names,planned_){
  if(draft()){location.hash='log';toast('Finish or discard the workout in progress first.');return}
  const wk={name,date:ymd(),start:Date.now(),unit:conf().unit,active:true,notes:'',ex:[]};
  wk.ex=names.map(e=>({n:e.n,k:e.k,sets:newSets(e.n,wk)}));
  if(planned_)wk.ex=names.map(e=>({n:e.n,k:e.k,sets:plannedSets(e,wk)}));
  put('w-'+uidGen(),wk);edit=null;
  if(view()!=='log')location.hash='log';draw();$('#main').scrollTop=0;
}
const save=()=>{if(!edit)put(live.id,live);else edit=live;snap()};
const snap=()=>ls.set('liftlog.view',{edit,rest,ui:{...ui,open:{},find:''}});

/* ---------- views ---------- */
const TICK='<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.500l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.600"/></svg>';
function draw(){
  const v=view(),m=$('#main'),top=m.scrollTop,same=draw.v===v;draw.v=v;
  for(const a of document.querySelectorAll('nav a'))a.hash==='#'+v?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');
  live=v==='log'?(edit||(draft()?clone(draft()):null)):null;
  m.innerHTML=v==='log'?(live?editor():home()):v==='plan'?planner():v==='history'?history_():progress();
  if(live)stage();
  if(v==='progress')charts();
  if(v==='history')listHist();
  m.scrollTop=same?top:0;tickRest();snap();
}
function home(){
  const h=past(),u=conf().unit,mon=new Date;mon.setDate(mon.getDate()-(mon.getDay()+6)%7);
  const wk=h.filter(w=>w.date>=ymd(mon)),rw=runs().filter(w=>w.date>=ymd(mon)),any=runs().some(w=>w.dist),n=wk.length+rw.length;
  let hero=null;if(h[0])for(const e of h[0].ex)if(e.k==='b')for(const s of e.sets)if(good(s)&&s.w){const k=conv(s.w,h[0].unit,u);if(!hero||k>hero.w)hero={w:k,r:s.r,n:e.n}}
  const seen=new Set,rep=h.filter(w=>!seen.has(w.name)&&seen.add(w.name)).slice(0,4);
  const bk=ls.get('liftlog.backup'),since=every().filter(w=>(w.end||w.start)>(bk||0)).length;
  return`<section class="stage"><div class="wrap"><div class="row" style="display:grid;gap:14px;justify-items:start"><h1>${h.length?'Ready to lift':'Log your first lift'}</h1><p>${hero?`Heaviest barbell set last time: ${esc(hero.n)}, ${nf(hero.w)} ${u} × ${hero.r}.`:h.length?'Pick up where you left off.':'Add exercises, tick off each set, and it remembers your numbers for next time.'}</p><button class="go" data-a="empty">Start empty workout</button></div><div id="bar">${barSvg(hero?hero.w:u==='lb'?225:100,u)}</div></div></section>
<div class="wrap body">${h.length||any?`<section class="figs${any?' four':''}" aria-label="This week"><div><span class="num">${n}</span><span>${n===1?'workout':'workouts'} this week</span></div><div><span class="num">${wk.reduce((a,w)=>a+nsets(w),0)+rw.reduce((a,w)=>a+(w.sets||0),0)}</span><span>working sets</span></div><div><span class="num">${nf(Math.round(wk.reduce((a,w)=>a+vol(w,u),0)))}</span><span>${u} lifted</span></div>${any?`<div><span class="num">${d2(rw.reduce((a,w)=>a+far(w.dist),0))}</span><span>${DU()==='mi'?'miles':'km'} covered</span></div>`:''}</section>`:''}
<div class="cols">${program().days.some(d=>d.ex.length)?`<section><h2>Your plan</h2><p class="dim" style="margin-bottom:10px">Workouts from the Plan tab, with a suggested weight for each lift.</p><div class="list">${program().days.filter(d=>d.ex.length).map(d=>`<div class="pick"><div><strong>${esc(d.n)}</strong><span>${esc(d.ex.map(e=>e.n).join(', '))}</span></div><button data-a="pstart" data-id="${esc(d.id)}" aria-label="Start ${esc(d.n)}">Start</button></div>`).join('')}</div></section>`:''}${rep.length?`<section><h2>Repeat a workout</h2><p class="dim" style="margin-bottom:10px">Same exercises, with a suggested weight for each lift.</p><div class="list">${rep.map(w=>`<div class="pick"><div><strong>${esc(w.name)}</strong><span>${ago(w.date)}. ${esc(w.ex.map(e=>e.n).join(', '))}</span></div><button data-a="repeat" data-id="${esc(w.id)}" aria-label="Repeat ${esc(w.name)}">Start</button></div>`).join('')}</div></section>`:''}
<section><h2>Start from a template</h2><p class="dim" style="margin-bottom:10px">Change anything once you’re in.</p><div class="list">${PLAN.map(([n,x],i)=>`<div class="pick"><div><strong>${n}</strong><span>${x.split(',').join(', ')}</span></div><button data-a="plan" data-i="${i}" aria-label="Start ${n}">Start</button></div>`).join('')}</div></section>
<section><h2 style="margin-bottom:10px">Settings</h2><div class="row"><label class="fld" style="flex:1">Weight unit<select id="unit" data-c="unit"><option value="lb"${u==='lb'?' selected':''}>Pounds (lb)</option><option value="kg"${u==='kg'?' selected':''}>Kilograms (kg)</option></select></label><label class="fld" style="flex:1">Rest timer<select id="restlen" data-c="rest">${[0,60,90,120,180,240,300].map(s=>`<option value="${s}"${conf().rest===s?' selected':''}>${s?s/60+' min':'Off'}</option>`).join('')}</select></label></div><label class="fld" style="margin-top:12px">Body weight (${u})<input id="bw" data-c="bw" inputmode="decimal" autocomplete="off" value="${conf().bw?r1(conv(conf().bw,'kg',u)):''}" style="color:var(--ink)"></label><p class="dim" style="font-size:15px;margin-top:6px">For assisted pull-ups and dips. ${conf().bwS?'It follows your latest Garmin weigh-in.':conf().bwG?.kg?'It follows the weight in your Garmin profile, which comes with each watch workout.':'It fills in by itself from your next watch workout, if Garmin has it.'}</p><p style="margin-top:12px"><button data-a="old">Log a past workout</button></p></section>
<section id="garmin">${garminBox()}</section>
<section><h2>Backup</h2><p class="dim" style="margin-bottom:10px">Your log is stored only on this device. ${bk?`Last backup ${ago(ymd(new Date(bk))).replace(/^[TY]/,c=>c.toLowerCase())}${since?`, ${since} ${since===1?'workout':'workouts'} since`:''}.`:'Save a backup file now and then, and keep a copy off your phone.'}</p><div class="row"><button data-a="backup">Save backup</button><button data-a="restore">Restore backup</button><input type="file" id="file" multiple hidden aria-label="Garmin, backup or CSV files"></div>${canInstall?'<p style="margin-top:12px"><button data-a="install" class="go">Install on this device</button></p>':''}<p class="dim" style="font-size:15px;margin-top:16px">Version ${APP}</p></section></div></div>`}

const WHY={public:'Sync is stopped: that repository is not private, so anyone could read your health data and routes. Make it private in its GitHub settings, then sync again.',offline:'No internet right now. It will sync when you are back online.',slow:'GitHub took too long to answer. It will try again later.',unreached:'Could not reach GitHub. It will try again later.',token:'GitHub did not accept the token. It may have expired or been copied incompletely.',missing:'Nothing to read yet. Check the repository name, that the token covers it with Contents set to read-only, and that the Garmin sync job has run there once.',busy:'GitHub asked for a pause. It will carry on later.',other:'The repository sent back something unexpected. It will try again later.'};
let going='';
function garminBox(){const g=GarminSync.load();
  return`<h2>Garmin</h2>${g.token?`<p class="dim" style="margin-bottom:10px" role="status">${going||(g.error?WHY[g.error]||WHY.other:g.at?`Synced ${ago(ymd(new Date(g.at))).toLowerCase()} at ${new Date(g.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}. New watch workouts come in when you open the app.`:'Ready to sync.')}</p>${/^github_pat_/.test(g.token)?'':'<p style="margin-bottom:10px">This token may reach all of your repositories. Replace it with a fine-grained one that can only read this repository.</p>'}<div class="row"><button class="go" data-a="sync"${going?' disabled':''}>Sync now</button><button class="txt" data-a="nokey">Disconnect</button></div>`
  :`<p class="dim" style="margin-bottom:10px">Connect the private GitHub repository that collects your watch workouts, and new ones come in by themselves. The token is kept only on this device and is left out of backups.</p><div style="display:grid;gap:10px"><label class="fld">Repository<input id="grepo" placeholder="your-username/lift-sync" value="${esc(g.repo||'')}" autocomplete="off" autocapitalize="off" spellcheck="false" style="color:var(--ink)"></label><label class="fld">GitHub access token<input id="gkey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" style="color:var(--ink)"></label></div><p style="margin-top:10px"><button class="go" data-a="key">Connect and sync</button></p>`}
<p style="margin-top:12px"><button data-a="restore">Import Garmin files</button></p><p class="dim" style="font-size:15px;margin-top:6px">Works without connecting: a workout’s original file, or the Activities.csv list, from Garmin Connect.</p>`}
/* the watch puts the weight from the Garmin profile in every workout file. A newer one is used when it has changed, so a weight typed in here is not put back */
const okBody=kg=>kg>=25&&kg<=300;
/* every weight seen, as [date, kg, time, kind]: 0 from a workout file, 1 typed in by hand, 2 from a Garmin scale. One a day of each */
function weigh(date,kg,at,own=0){const L=doc('scale')?.w||[],o=L.find(x=>x[0]===date&&(x[3]||0)===own);if(!okBody(kg)||(o&&(o[2]>at||(o[1]===kg&&o[2]===at))))return;
  put('scale',{w:[...L.filter(x=>x!==o),[date,kg,at,own]].sort((a,b)=>a[2]-b[2])})}
/* the Garmin profile follows the scale, sometimes a little late, so a profile weight that was already weighed is not news */
const onScale=(L=doc('scale')?.w||[])=>{const s=new Set;for(const x of L)if(x[3]===2)s.add(Math.round(x[1]*10));return kg=>{const n=Math.round(kg*10);return s.has(n)||s.has(n-1)||s.has(n+1)}};
/* every weigh-in from the Garmin scale, as [date, grams, time]. The list replaces the one before, so one deleted in Garmin goes here too */
function takeWeights(list){const S=cleanScale({w:list.map(x=>Array.isArray(x)?[x[0],x[1]/1e3,x[2],2]:0)});
  put('scale',{w:[...(doc('scale')?.w||[]).filter(x=>x[3]!==2),...S].sort((a,b)=>a[2]-b[2])});
  const l=S.reduce((a,x)=>!a||x[2]>a[2]?x:a,null),c=conf();
  if(l&&l[2]>(c.bwS||0))put('settings',{...c,bwS:l[2],...(l[2]>(c.bwAt||0)?{bw:l[1]}:{})})}
/* for the chart: a typed weight wins its day, then the scale, and a workout file counts again only once the Garmin profile has changed */
function weighIns(){const out=new Map,L=doc('scale')?.w||[],old=onScale(L);let g=0,quiet=false;
  for(const[date,kg,,own]of L){if(own){quiet=true;if(own===1||out.get(date)?.own!==1)out.set(date,{date,kg,own})}else{if(kg!==g)quiet=false;g=kg;if(!quiet&&!old(kg)&&!out.get(date)?.own)out.set(date,{date,kg})}}
  return[...out.values()].sort((a,b)=>a.date.localeCompare(b.date))}
const cleanScale=p=>(Array.isArray(p?.w)?p.w:[]).filter(x=>Array.isArray(x)&&/^\d{4}-\d\d-\d\d$/.test(x[0])&&okBody(x[1])&&Number.isFinite(x[2])).slice(-9000).map(x=>[String(x[0]),x[1],x[2],x[3]===2?2:x[3]?1:0]);
function body(g){const c=conf(),at=g.data?.start;if(at)weigh(g.data.date,g.kg,at);if(!at||at<=(c.bwG?.at||0))return;
  put('settings',{...c,bwG:{kg:okBody(g.kg)?g.kg:c.bwG?.kg||0,at},...(okBody(g.kg)&&g.kg!==c.bwG?.kg&&at>Math.max(c.bwAt||0,c.bwS||0)&&!onScale()(g.kg)?{bw:g.kg}:{})})}
async function bodyFrom(b){for(const x of Garmin.isZip(b)?await Garmin.unzip(b):[b])try{body(Garmin.read(x,conf().unit,t=>ymd(new Date(t))))}catch{}}
const paintG=()=>{const el=$('#garmin');if(el&&!el.contains(document.activeElement?.matches('input')?document.activeElement:null))el.innerHTML=garminBox()};
async function takeSynced(b){
  const files=Garmin.isZip(b)?await Garmin.unzip(b):[b];let any=false;
  for(const x of files){let g;try{g=Garmin.read(x,conf().unit,t=>ymd(new Date(t)))}catch{continue}if(g.why||!(g.data=clean(g.data)))continue;body(g);
    for(const e of g.data.ex||[]){const a=conf().alias?.[e.g];if(a&&KIND[a.k])Object.assign(e,{n:a.n,k:a.k})}
    const near=Object.keys(base).filter(o=>base[o].src==='garmin'&&Math.abs(base[o].start-g.data.start)<12e4);
    if(base[g.id]||near.some(o=>!base[o].csv))continue; /* already here, maybe with changes: leave it */
    if(Object.values(base).some(o=>o?.watch&&!o.watch.data.csv&&Math.abs(o.watch.data.start-g.data.start)<12e4))continue; /* already joined to one logged here */
    for(const o of near)delete base[o];base[g.id]=g.data;any=true;
    if(!commit())throw Object.assign(Error('full'),{code:'other'})}
  return any}
/* workouts that came in before splits, charts and heart rate were kept: read their file again. Ones that were deleted stay deleted, and sets are left as they are */
async function deepen(b){
  for(const x of Garmin.isZip(b)?await Garmin.unzip(b):[b]){let g;try{g=Garmin.read(x,conf().unit,t=>ymd(new Date(t)))}catch{continue}if(g.why||!(g.data=clean(g.data)))continue;body(g);
    if(g.data.ex){const is=(id,o)=>id===g.id||Math.abs(o.start-g.data.start)<12e4,h=Object.values(base).find(o=>o?.watch&&is(o.watch.id,o.watch.data));
      const{time,hr,cal,more}=g.data,t=h?h.watch.data:base[g.id];if(!t||t.more)continue;
      if(h&&t.csv)h.watch={id:g.id,data:g.data};else Object.assign(t,{time,hr,cal,more});
      if(!commit())throw Object.assign(Error('full'),{code:'other'});continue}
    const at=base[g.id]?g.id:Object.keys(base).find(o=>base[o]?.csv&&base[o].sport!=='Strength'&&Math.abs(base[o].start-g.data.start)<12e4);if(!at||base[at].more)continue;
    delete base[at];base[g.id]=g.data;if(!commit())throw Object.assign(Error('full'),{code:'other'})}}
async function sync(asked){
  const g=GarminSync.load(),last=Math.max(g.at||0,g.tried||0);
  if(!g.token||GarminSync.running||(!asked&&(!navigator.onLine||Date.now()-last<9e5)))return;
  going='Checking for new workouts…';paintG();const bw=conf().bw,sc=doc('scale');let more=false;
  try{const n=await GarminSync.run(takeSynced,(i,of,old)=>{going=old?`Adding details from your watch, ${i} of ${of}…`:`Fetching workout ${i} of ${of}…`;more||=old;paintG()},conf().bwG?null:bodyFrom,deepen,takeWeights);going='';
    const j=pair();if(n||j||more||conf().bw!==bw||doc('scale')!==sc)refresh();if(n||asked)toast(n?`${n} new ${n===1?'workout':'workouts'} from Garmin.${j?` ${j===1?'One was':j+' were'} joined to what you logged here.`:''}`:'No new workouts yet.')}
  catch(e){going='';pair();refresh();if(asked&&e.code!=='stopped')toast('Garmin sync did not finish. See the Garmin section on the Log page.')}
  paintG()}
addEventListener('online',()=>sync());document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});

const sugg=e=>{const p=edit?null:plan(e.n,e.k,live);return p?`<p class="sugg"><strong>Suggested: ${p.help?`${p.w?`${nf(p.w)} ${live.unit} of help`:'no help'}, ${p.lo}–${p.hi} reps`:p.w?`${nf(p.w)} ${live.unit}${e.k==='d'?' each':''}, ${p.beat?`${p.r}+`:`${p.lo}–${p.hi}`} reps`:`${p.r} reps`}</strong> ${esc(p.why)}</p>`:''};
function editor(){
  const w=live,past_=!!edit;
  return`<section class="stage"><div class="wrap"><div id="next"></div><div id="bar"></div></div></section><div class="stick" id="rest" hidden><div class="wrap rest"><span class="num" id="clock" role="timer"></span><span style="margin-right:auto">rest</span><button data-a="more">+30 s</button><button data-a="skip">Skip</button></div></div>
<div class="wrap body"><div class="meta"><label>Workout name<input id="wname" value="${esc(w.name)}" maxlength="80" data-f="name"></label><label>Date<input id="wdate" type="date" value="${esc(w.date)}" max="${ymd()}" data-f="date"></label></div>
${past_?'':styleBox(w)}
${w.ex.map((e,i)=>`<section class="ex" data-i="${i}"><div class="exh"><h3>${esc(e.n)}</h3>${i?`<button class="txt" data-a="up" aria-label="Move ${esc(e.n)} up">Move up</button>`:''}<button class="txt" data-a="swap" aria-label="Change ${esc(e.n)} to another exercise">Change</button><button class="txt" data-a="rmex" aria-label="Remove ${esc(e.n)}">Remove</button></div>${sugg(e)}<div class="set hd"><span>Set</span><span>Last time</span><span style="text-align:center">${e.k==='w'?'+ ':''}${w.unit}${e.k==='d'?' each':helped(e)?' help':''}</span><span style="text-align:center">Reps</span><span style="text-align:center">Done</span></div>${e.sets.map((s,j)=>row(e,i,s,j)).join('')}<div class="row"><button data-a="addset">Add set</button><button class="txt" data-a="rmset"${e.sets.length<2?' disabled':''}>Remove last set</button></div></section>`).join('')||'<p class="dim">No exercises yet. Add the first one below.</p>'}
<div><button data-a="addex" class="${w.ex.length?'':'go'}" style="width:100%">Add exercise</button></div>
<label class="fld">Notes<textarea id="wnotes" rows="2" maxlength="2000" data-f="notes" style="color:var(--ink)">${esc(w.notes)}</textarea></label>
<p class="dim" style="font-size:15px">Grey numbers are suggestions. Tick a set to accept them. Tap a set number to mark it as a warm-up, which is left out of your totals and records.</p>
<div class="row"><button class="go" data-a="${past_?'savepast':'finish'}" style="flex:1">${past_?'Save workout':'Finish workout'}</button><button class="txt" data-a="${past_?'cancel':'discard'}">${past_?'Cancel':'Discard'}</button></div></div>`}

/* what a blank box will count as: the plan for this session (or last time, when editing), then the set above */
function hints(e){
  const p=lastOf(e.n,live),ps=p?p.e.sets.filter(s=>s.done):[],pl=edit?null:plan(e.n,e.k,live),out=[];
  e.sets.forEach((s,j)=>{
    const q=ps[j]||null,h={w:null,r:null,prev:q?setTxt(q,p.w.unit,live.unit,helped(e)):''},up=j?e.sets[j-1]:null,uh=out[j-1];
    if(q){h.w=pl?pl.sets[j].w:r1(conv(q.w||0,p.w.unit,live.unit));h.r=pl?pl.sets[j].r:q.r}
    /* a weight changed by hand carries down to the sets meant to be the same */
    if(up&&!up.warm===!s.warm){if(!q){h.w=up.w??uh.w;h.r=up.r??uh.r}else if(uh.own!=null?uh.own===h.w:false)h.w=up.w??uh.w}
    h.own=q?(pl?pl.sets[j].w:r1(conv(q.w||0,p.w.unit,live.unit))):h.w;
    if(e.k==='w'&&h.w==null)h.w=0;
    out.push(h)});
  return out}
const hint=(e,j)=>hints(e)[j];
function isPR(e,j){const s=e.sets[j];const L=o=>bestLoad(e,o,live.unit,live);if(!good(s)||!L(s))return false;const b=bestBefore(e.n,live),m=e1(L(s),s.r);return b>0&&m>b+.05&&!e.sets.some((o,k)=>k!==j&&good(o)&&(e1(L(o),o.r)>m||(e1(L(o),o.r)===m&&k<j)))}
let work=0;
function row(e,i,s,j){const h=hint(e,j);work=e.sets.slice(0,j+1).filter(x=>!x.warm).length;
  return`<div class="set${s.done?' done':''}" data-j="${j}"><button class="n" data-a="warm" aria-label="Set ${j+1}, ${s.warm?'warm-up':'working set'}. Tap to switch.">${s.warm?'W':work}</button><span class="prev">${h.prev||'–'}${isPR(e,j)?'<span class="pr">New best</span>':''}</span><input id="w${i}-${j}" data-f="w" inputmode="decimal" autocomplete="off" aria-label="${esc(e.n)} set ${j+1} weight" value="${s.w??''}" placeholder="${h.w??''}"><input id="r${i}-${j}" data-f="r" inputmode="numeric" autocomplete="off" aria-label="${esc(e.n)} set ${j+1} reps" value="${s.r??''}" placeholder="${h.r??''}"><button class="t" data-a="tick" aria-pressed="${s.done}" aria-label="Set ${j+1} done">${TICK}</button></div>`}
function redrawEx(i){const el=document.querySelector(`.ex[data-i="${i}"]`);if(!el)return;const e=live.ex[i];
  el.querySelectorAll('.set[data-j]').forEach((r,j)=>{const t=document.createElement('template');t.innerHTML=row(e,i,e.sets[j],j);const n=t.content.firstChild,f=document.activeElement;r.className=n.className;
    r.children[0].replaceChildren(...n.children[0].childNodes);r.children[0].ariaLabel=n.children[0].ariaLabel;r.children[1].replaceChildren(...n.children[1].childNodes);
    for(const k of[2,3]){r.children[k].placeholder=n.children[k].placeholder;if(r.children[k]!==f)r.children[k].value=n.children[k].value}
    r.children[4].setAttribute('aria-pressed',e.sets[j].done)});stage()}
function stage(){
  const w=live,u=w.unit;let c=null;
  outer:for(const e of w.ex)for(let j=0;j<e.sets.length;j++)if(!e.sets[j].done){c={e,j};break outer}
  const n=$('#next'),b=$('#bar');if(!n)return;
  if(edit){n.innerHTML=`<h1>${edit.isNew?'Log a past workout':'Edit workout'}</h1><p>${fmtD(w.date,{weekday:'long',month:'long',day:'numeric',year:'numeric'})}</p>`;b.hidden=true;return}
  if(!c){b.hidden=true;n.innerHTML=w.ex.length?`<h1>All sets done</h1><p>${sets2(nsets(w))}, ${nf(vol(w,u))} ${u} lifted. Add more or finish below.</p>`:`<h1>${esc(w.name)}</h1><p>Add your first exercise to begin.</p>`;return}
  const s=c.e.sets[c.j],h=hint(c.e,c.j),kg=s.w??h.w,r=s.r??h.r,bb=c.e.k==='b';
  n.innerHTML=`<p>Up next, set ${c.j+1} of ${c.e.sets.length}</p><h1>${esc(c.e.n)}</h1>${kg||r?`<div class="num">${kg?`${nf(kg)} <small>${u}${c.e.k==='d'?' each':helped(c.e)?' help':''}</small>`:''}${r?`${kg?' × ':''}${r}${kg?'':' <small>reps</small>'}`:''}</div>`:''}<p>${bb?(kg?plateTxt(kg,u):'Type a weight to see which plates to load.'):''}</p>`;
  b.hidden=!bb;if(bb)b.innerHTML=barSvg(kg||BAR[u],u)}

/* ---------- one run or other activity, opened ---------- */
const hgt=m=>DU()==='mi'?m*3.28084:m,HU=()=>DU()==='mi'?'ft':'m';
const signed=n=>`${n>0?'+':n<0?'−':''}${nf(Math.abs(Math.round(n)))}`;
const spd=(w,ms)=>paced(w)?clock(1/far(ms)):r1(far(ms)*3600)+'',SU=w=>paced(w)?'/'+DU():DU()==='mi'?'mph':'km/h';
function activity(w,el){
  const lift=!!w.ex,m=w.more||{},feet=['Run','Walk','Hike'].includes(w.sport),step=c=>feet?c*2:c,speedy=w.dist>0&&w.time>0&&w.sport!=='Swim';
  const F=[[w.dist?d2(far(w.dist)):'',DU()],[clock(w.time),'time'],[speedy?spd(w,w.dist/w.time):'',SU(w)+' average'],[speedy&&m.top?spd(w,m.top/100):'',SU(w)+' fastest'],[w.hr?nf(w.hr):'','bpm average'],[m.mhr?nf(m.mhr):'','bpm highest'],
    [m.wk?clock(m.wk):'','lifting'],[m.rn?clock(m.rs/m.rn):'','average rest'],[m.cad&&!lift?nf(step(m.cad)):'',feet?'steps a minute':'rpm'],[m.pw?nf(m.pw):'','watts average'],[w.cal?nf(w.cal):'','calories'],[w.up?nf(Math.round(hgt(w.up))):'',HU()+' climbed'],[m.down&&!lift?nf(Math.round(hgt(m.down))):'',HU()+' down'],[m.el>w.time+30?clock(m.el):'','with pauses'],[m.te?r1(m.te).toFixed(1):'','aerobic effect, of 5'],[m.ate?r1(m.ate).toFixed(1):'','anaerobic effect, of 5']].filter(x=>x[0]);
  const Z=m.z?[m.z[0],...m.z.slice(1,5),(m.z[5]||0)+(m.z[6]||0)]:[],zt=Z.reduce((a,b)=>a+b,0),zmax=Math.max(...Z,1),zn=i=>i?`Zone ${i}`:'Below zone 1',zr=i=>i===0?`under ${m.zb[0]}`:i===5?`${m.zb[4]} and up`:`${m.zb[i-1]}–${m.zb[i]}`;
  const S=(DU()==='mi'?m.mi:m.km)||[],full=S.filter(s=>s[0]>=(DU()==='mi'?1609:1000)&&s[1]>0),best=full.length>1?Math.min(...full.map(s=>s[1])):0,P=m.pts||[];
  const C=[speedy&&{t:paced(w)?'Pace':'Speed',i:1,f:v=>spd(w,v/100),u:SU(w)},{t:'Heart rate',i:2,f:v=>nf(Math.round(v)),u:'bpm'},!lift&&{t:'Elevation',i:3,f:v=>nf(Math.round(hgt(v/10))),u:HU()}].filter(c=>c&&P.filter(p=>p[c.i]!=null&&(c.i!==1||p[1]>0)).length>4);
  el.innerHTML=`${lift?'<h3>From your watch</h3>':''}<div class="facts">${F.map(([a,b])=>`<div><span class="num">${a}</span><span>${b}</span></div>`).join('')}</div>
${C.length?`<section><h3>${lift?'During the workout':'Along the way'}</h3><p class="dim read" role="status">Touch a chart to read any point.</p><div class="lines" tabindex="0" role="group" aria-label="Charts of ${C.map(c=>c.t.toLowerCase()).join(', ')}. Use the arrow keys to step through.">${C.map(c=>`<div><p>${c.t}, ${c.u}</p><div class="ln"></div></div>`).join('')}</div></section>`:''}
${zt?`<section><h3>Heart rate zones</h3><div class="zones">${Z.map((s,i)=>s||i?`<div><span>${zn(i)}<small>${zr(i)} bpm</small></span><i><b style="width:${s/zmax*100}%"></b></i><span>${clock(s)}<small>${Math.round(s/zt*100)}%</small></span></div>`:'').join('')}</div></section>`:''}
${S.length?`<section><h3>Splits</h3><table class="splits"><thead><tr><th>${DU()==='mi'?'Mile':'Km'}</th><th>${paced(w)?'Pace':'Time'}</th><th>Heart rate</th><th>Elevation</th></tr></thead><tbody>${S.map((s,i)=>{const whole=s[0]>=(DU()==='mi'?1609:1000);return`<tr><td>${whole?i+1:d2(far(s[0]))+' '+DU()}</td><td>${s[1]>0?clock(paced(w)?s[1]/far(s[0]):s[1]):'–'}${whole&&s[1]===best?' <span class="pr">Fastest</span>':''}</td><td>${s[2]?s[2]+' bpm':'–'}</td><td>${s[3]==null?'–':signed(hgt(s[3]/10))+' '+HU()}</td></tr>`}).join('')}</tbody></table></section>`:''}
${w.more||w.sport==='Strength'?'':lift?'<p class="dim">Heart rate and more are added the next time the app syncs with Garmin.</p>':`<p class="dim">${w.csv&&!GarminSync.load().token?'Garmin’s activity list has totals only. Import this activity’s own Garmin file for splits and charts.':'Splits and charts are added the next time the app syncs with Garmin.'}</p>`}`;
  if(!C.length)return;
  const box=$('.lines',el),read=$('.read',el),slots=[...el.querySelectorAll('.ln')],x1=P.at(-1)[0]||1;let W=0,at=0;const L=48,R=8,H=110,T=8,B=8,X=v=>L+v/x1*(W-L-R);
  const xt=v=>m.moved?`${d2(far(v))} ${DU()}`:clock(v);
  const paint=()=>{C.forEach((c,k)=>{const v=P.map(p=>p[c.i]).filter(v=>v!=null&&(c.i!==1||v>0)).sort((a,b)=>a-b);
      /* a stop or a GPS jump should not flatten the rest of the line */
      let lo=c.i===1?v[Math.floor(v.length*.03)]:v[0],hi=c.i===1?v[Math.ceil(v.length*.97)-1]:v.at(-1);const pad_=Math.max((hi-lo)*.1,c.i===3?50:c.i===2?3:10);lo=Math.max(c.i===3?-1e5:1,lo-pad_);hi+=pad_;
      const Y=a=>H-B-(Math.min(hi,Math.max(lo,a))-lo)/(hi-lo)*(H-B-T);let d='',up=true;
      for(const p of P){const a=p[c.i];if(a==null){up=true;continue}d+=`${up?'M':'L'}${X(p[0]).toFixed(1)} ${Y(a).toFixed(1)}`;up=false}
      slots[k].innerHTML=`<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${[lo+(hi-lo)*.08,(lo+hi)/2,hi-(hi-lo)*.08].map(a=>`<line x1="${L}" x2="${W-R}" y1="${Y(a)}" y2="${Y(a)}" stroke="var(--line)"/><text x="${L-8}" y="${Y(a)+4}" text-anchor="end">${c.f(a)}</text>`).join('')}<path d="${d}" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round"/><line class="cx" y1="0" y2="${H}" stroke="var(--ink)" visibility="hidden"/></svg>`});
    slots.at(-1).insertAdjacentHTML('beforeend',`<div class="ends"><span>0</span><span>${xt(x1)}</span></div>`)};
  const show=i=>{at=Math.max(0,Math.min(P.length-1,i));const p=P[at];for(const l of box.querySelectorAll('.cx')){l.setAttribute('x1',X(p[0]));l.setAttribute('x2',X(p[0]));l.setAttribute('visibility','visible')}
    read.textContent=`At ${xt(p[0])}: ${C.map(c=>p[c.i]==null||(c.i===1&&!p[1])?'':`${c.f(p[c.i])} ${c.u}`).filter(Boolean).join(', ')}`};
  box.onpointermove=box.onpointerdown=e=>{const v=(e.clientX-box.getBoundingClientRect().left-L)/(W-L-R)*x1;show(P.reduce((b,p,i)=>Math.abs(p[0]-v)<Math.abs(P[b][0]-v)?i:b,0))};
  box.onkeydown=e=>{const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(d){e.preventDefault();show(at+d)}};
  new ResizeObserver(()=>{if(box.clientWidth&&box.clientWidth!==W){W=box.clientWidth;paint()}}).observe(box);W=box.clientWidth;if(W)paint()}

/* ---------- planning: workouts to repeat each week, and the muscles they train between them ----------
   program:{days:[{id,n:name,t:times a week,ex:[{n,k,s:working sets}]}],m:[[exercise,[main muscles],[helping muscles]]]} */
const MUSCLES=['Chest','Front shoulders','Side shoulders','Rear shoulders','Upper back','Lats','Lower back','Biceps','Triceps','Forearms','Abs','Quads','Hamstrings','Glutes','Calves'];
/* the first line that fits an exercise's name says what it trains: main muscles, then the ones that help */
const TRAINS=[
[/leg curl|hamstring curl|nordic/,'Hamstrings'],[/leg ext/,'Quads'],[/calf|calves/,'Calves'],
[/romanian|\brdl\b|stiff|straight.leg deadlift|good morning/,'Hamstrings,Glutes','Lower back'],
[/deadlift/,'Hamstrings,Glutes,Lower back','Quads,Upper back,Forearms'],
[/hip thrust|glute|hip raise|hip abduct/,'Glutes','Hamstrings'],
[/swing/,'Glutes,Hamstrings','Lower back'],[/hyperext|back ext/,'Lower back','Glutes,Hamstrings'],
[/leg press/,'Quads','Glutes'],[/lunge|split squat|step.?up/,'Quads,Glutes','Hamstrings'],[/squat/,'Quads,Glutes','Lower back'],
[/clean|snatch/,'Quads,Glutes,Upper back','Hamstrings,Front shoulders'],
[/close.grip bench/,'Triceps,Chest','Front shoulders'],
[/triceps|skull|push.?down|overhead ext/,'Triceps'],
[/bench dip/,'Triceps','Chest,Front shoulders'],[/\bdips?\b/,'Chest,Triceps','Front shoulders'],
[/overhead press|push press|shoulder press|military|arnold/,'Front shoulders','Side shoulders,Triceps'],
[/rear delt|reverse fly|reverse pec/,'Rear shoulders','Upper back'],[/face pull/,'Rear shoulders,Upper back'],
[/lateral raise|side raise/,'Side shoulders'],[/front raise/,'Front shoulders'],
[/upright row/,'Side shoulders','Upper back,Biceps'],[/shrug/,'Upper back','Forearms'],
[/bench press|chest press|floor press|push.?up|(incline|decline|dumbbell|machine) (dumbbell |barbell |machine )?press/,'Chest','Triceps,Front shoulders'],[/fly|crossover|\bpec\b/,'Chest','Front shoulders'],
[/pullover|straight.arm/,'Lats'],[/pull.?down|pull.?up|chin.?up/,'Lats','Biceps,Upper back'],
[/\brows?\b/,'Upper back,Lats','Biceps,Rear shoulders'],
[/hammer curl|reverse curl/,'Biceps,Forearms'],[/wrist|forearm|farmer|carry|\bgrip\b/,'Forearms'],
[/plank|crunch|leg raise|knee raise|sit.?up|ab wheel|\babs?\b|roll.?out|russian|chop|\bcore\b/,'Abs'],[/curl/,'Biceps','Forearms']];
const program=()=>doc('program')||{days:[],m:[]};
const setProgram=p=>put('program',p);
/* {main,help}, or null when the name says nothing and the person has not said either */
function trains(n){const own=program().m.find(x=>x[0]===n);if(own)return{main:own[1],help:own[2]};
  const l=TRAINS.find(x=>x[0].test(n.toLowerCase()));return l?{main:l[1].split(','),help:l[2]?l[2].split(','):[]}:null}
const andList=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a.at(-1);
const trainsTxt=n=>{const t=trains(n);return t?[t.main.join(', '),t.help.length?`helped by ${andList(t.help).toLowerCase()}`:''].filter(Boolean).join(', ')||'Not counted for any muscle':'Muscles not set yet'};
/* list: [{n,s:sets,x:times,from}]. A set counts 1 for a main muscle and a half for one that helps */
function tally(list){const by=new Map(MUSCLES.map(m=>[m,{sets:0,from:[]}])),odd=new Set;
  for(const{n,s,x,from}of list){const t=trains(n);if(!t){odd.add(n);continue}
    for(const[ms,f]of[[t.main,1],[t.help,.5]])for(const m of ms){const b=by.get(m);if(b&&s*x){b.sets+=s*x*f;b.from.push({n,from,sets:s*x*f,half:f<1})}}}
  return{by,odd:[...odd]}}
const GOAL=10;
const planned=()=>program().days.filter(d=>d.t).flatMap(d=>d.ex.map(e=>({n:e.n,s:e.s,x:d.t,from:d.n})));
const doneList=()=>{const a=new Date;a.setDate(a.getDate()-6);return past().filter(w=>w.date>=ymd(a)&&w.date<=ymd()).flatMap(w=>w.ex.map(e=>({n:e.n,s:e.sets.filter(good).length,x:1,from:`${w.name}, ${ago(w.date)}`})).filter(e=>e.s))};
const daySets=d=>d.ex.reduce((a,e)=>a+e.s,0),times=t=>t?t===1?'once a week':t===2?'twice a week':`${t} times a week`:'not in the week';
function planner(){
  const P=program(),done=ui.pv==='done',list=done?doneList():planned(),{by,odd}=tally(list),mx=Math.max(GOAL*1.5,...[...by.values()].map(b=>b.sets)),none=MUSCLES.filter(m=>!by.get(m).sets),low=MUSCLES.filter(m=>by.get(m).sets&&by.get(m).sets<GOAL);
  return`<div class="wrap body"><h1>Plan</h1>
<section><h2>Your workouts</h2><p class="dim" style="margin-bottom:10px">Build the workouts you repeat, and set how often you do each in a week.</p>
${P.days.length?`<div class="days">${P.days.map(d=>`<details class="day" data-id="${esc(d.id)}"${ui.open[d.id]?' open':''}><summary><div><strong>${esc(d.n)}</strong><span class="dim">${d.ex.length} ${d.ex.length===1?'exercise':'exercises'}, ${sets2(daySets(d))}, ${times(d.t)}</span></div></summary><div class="exs">
<div class="meta"><label>Workout name<input data-p="name" value="${esc(d.n)}" maxlength="80" autocomplete="off"></label><label>Times a week<select data-p="times" style="color:var(--ink)">${[0,1,2,3,4,5,6,7].map(t=>`<option value="${t}"${t===d.t?' selected':''}>${t||'Not in the week'}</option>`).join('')}</select></label></div>
${d.ex.map((e,i)=>`<div class="pex" data-e="${i}"><div class="pt"><strong>${esc(e.n)}</strong><button class="mus${trains(e.n)?'':' pr'}" data-a="muscles" data-n="${esc(e.n)}" aria-label="Change the muscles for ${esc(e.n)}">${esc(trainsTxt(e.n))}</button></div><div class="step"><button data-a="pless" aria-label="One set fewer of ${esc(e.n)}"${e.s<2?' disabled':''}>−</button><span>${sets2(e.s)}</span><button data-a="pmore" aria-label="One more set of ${esc(e.n)}"${e.s>19?' disabled':''}>+</button></div><div class="pb">${i?`<button class="txt" data-a="pup" aria-label="Move ${esc(e.n)} up">Move up</button>`:''}<button class="txt" data-a="prm" aria-label="Remove ${esc(e.n)}">Remove</button></div></div>`).join('')||'<p class="dim">No exercises yet.</p>'}
<div class="row"><button data-a="padd"${d.ex.length?'':' class="go"'}>Add exercise</button>${d.ex.length?'<button class="go" data-a="pstart">Start workout</button>':''}<button class="txt" data-a="pdel">Delete</button></div></div></details>`).join('')}</div>`:'<p style="margin-bottom:4px">Nothing planned yet. Make a workout from scratch, or copy one you have already done.</p>'}
<div class="row" style="margin-top:14px"><button data-a="pnew"${P.days.length?'':' class="go"'}>New workout</button><button data-a="pcopy">Copy a workout</button></div></section>
<section id="muscles"><h2>Muscles worked</h2><div class="seg" role="group" aria-label="Which sets to count" style="margin:10px 0">${[['','Planned week'],['done','Done, last 7 days']].map(([v,t])=>`<button data-a="pview" data-m="${v}" aria-pressed="${(ui.pv||'')===v}">${t}</button>`).join('')}</div>
${list.length?`${odd.length?`<p style="margin-bottom:8px">Not counted until you say what they train: ${odd.map(n=>`<button class="mus pr" data-a="muscles" data-n="${esc(n)}">${esc(n)}</button>`).join(', ')}.</p>`:''}
<p style="margin-bottom:12px">${none.length===MUSCLES.length?'No muscles counted yet.':none.length?`<strong>Not worked:</strong> ${andList(none).toLowerCase()}.`:'Every muscle gets some work.'}${low.length?` <strong>Under ${GOAL} sets:</strong> ${andList(low).toLowerCase()}.`:''}</p>
<div class="mw">${MUSCLES.map(m=>{const b=by.get(m);return`<details data-id="m-${m.replace(' ','-')}"${ui.open['m-'+m.replace(' ','-')]?' open':''}><summary><span>${m}</span><i style="--g:${GOAL/mx*100}%"><b style="width:${b.sets/mx*100}%"></b></i><span class="v">${b.sets?sets2(r1(b.sets)):'None'}</span></summary><div class="from">${b.from.map(f=>`<p>${esc(f.n)} <span class="dim">${esc(f.from)}: ${sets2(r1(f.sets))}${f.half?', helping':''}</span></p>`).join('')||`<p class="dim">Nothing ${done?'in the last 7 days':'in your plan'} trains this.</p>`}</div></details>`}).join('')}</div>
<p class="dim" style="font-size:15px;margin-top:10px">Working sets in a week. A set counts as one for the main muscle and a half for a muscle that helps. The line marks ${GOAL} sets, a common weekly aim for building muscle. Tap a muscle to see where its sets come from.</p>`
  :`<p class="dim">${done?'No lifts in the last 7 days.':'Add exercises to a workout, and the weekly sets for each muscle show up here.'}</p>`}</section></div>`}
/* what one exercise trains, set by hand */
function chooseMuscles(n){const t=trains(n)||{main:[],help:[]},own=program().m.some(x=>x[0]===n);
  dlg.innerHTML=`<div class="dlg"><h2>${esc(n)}</h2><p class="dim">What does it train? This is used everywhere the exercise appears.</p><div class="ms">${MUSCLES.map((m,i)=>`<label for="ms${i}">${m}</label><select id="ms${i}">${[['','No'],['main','Main muscle'],['help','Helps']].map(([v,x])=>`<option value="${v}"${(t.main.includes(m)?'main':t.help.includes(m)?'help':'')===v?' selected':''}>${x}</option>`).join('')}</select>`).join('')}</div><div class="row"><button class="go" data-x="save">Save</button>${own?'<button data-x="reset">Use the usual ones</button>':''}<button class="txt" data-x="no">Cancel</button></div></div>`;
  dlg.onclick=e=>{const x=e.target===dlg?'no':e.target.closest('[data-x]')?.dataset.x;if(!x)return;
    if(x!=='no'){const of=v=>MUSCLES.filter((_,i)=>$('#ms'+i).value===v),P=clone(program());P.m=P.m.filter(y=>y[0]!==n);if(x==='save')P.m.push([n,of('main'),of('help')]);setProgram(P)}
    dlg.close();draw()};
  dlg.showModal()}
/* workouts to copy into the plan: the latest of each name already done, then the templates */
function chooseCopy(){const seen=new Set,L=[...past().filter(w=>w.ex.length&&!seen.has(w.name)&&seen.add(w.name)).slice(0,20).map(w=>({n:w.name,t:ago(w.date),ex:w.ex.map(e=>({n:e.n,k:e.k,s:e.sets.filter(good).length||e.sets.length||1}))})),
    ...PLAN.map(([n,x])=>({n,t:'Template',ex:x.split(',').map(n=>({n,k:kindOf(n),s:3}))}))];
  dlg.innerHTML=`<div class="dlg"><div class="row sp"><h2>Copy a workout</h2><button data-x>Close</button></div><div class="copy">${L.map((w,i)=>`<button data-i="${i}"><strong>${esc(w.n)}</strong><span class="when">${w.t}</span><span class="what">${esc(w.ex.map(e=>e.n).join(', '))}</span></button>`).join('')}</div></div>`;
  dlg.onclick=e=>{const b=e.target.closest('[data-i]');if(b){dlg.close();const w=L[b.dataset.i];addDay(w.n,w.ex)}else if(e.target===dlg||e.target.closest('[data-x]'))dlg.close()};dlg.showModal()}
/* the same exercise twice in one workout becomes one line */
function addDay(n,ex){const P=clone(program()),id='p-'+uidGen(),by=new Map;for(const e of ex){const o=by.get(e.n);if(o)o.s=Math.min(20,o.s+e.s);else by.set(e.n,{n:e.n,k:e.k,s:Math.min(20,e.s)})}
  P.days.push({id,n,t:1,ex:[...by.values()]});setProgram(P);ui.open[id]=true;draw();document.querySelector(`.day[data-id="${id}"]`)?.scrollIntoView({block:'start'})}
/* change one planned workout, then put the focus back where it was */
function editDay(b,change){const el=b.closest('.day'),id=el?.dataset.id,i=+b.closest('.pex')?.dataset.e,P=clone(program()),d=P.days.find(d=>d.id===id);if(!d)return;change(d,i,P);setProgram(P);draw();
  const a=b.dataset.a;if(a==='pless'||a==='pmore')document.querySelector(`.day[data-id="${id}"] .pex[data-e="${i}"] [data-a="${a}"]`)?.focus({preventScroll:true})}
/* sets for a planned lift: laid out like last time, warm-ups included, with the planned number of working sets */
function plannedSets(e,wk){const L=newSets(e.n,wk);let n=L.filter(s=>!s.warm).length;for(let i=L.length-1;i>=0&&n>e.s;i--)if(!L[i].warm){L.splice(i,1);n--}while(n++<e.s)L.push({w:null,r:null,done:false,warm:false});return L}
/* a plan from a backup file, rebuilt from the fields the app knows */
function cleanProgram(p){if(!p||typeof p!=='object')return null;const mus=a=>Array.isArray(a)?MUSCLES.filter(m=>a.includes(m)):[],int=(x,lo,hi,no)=>Number.isInteger(x)?Math.min(hi,Math.max(lo,x)):no;
  const days=(Array.isArray(p.days)?p.days:[]).filter(d=>typeof d?.id==='string'&&okId(d.id)&&typeof d.n==='string'&&Array.isArray(d.ex)).slice(0,50).map(d=>({id:d.id,n:d.n.slice(0,80),t:int(d.t,0,7,1),ex:d.ex.filter(e=>typeof e?.n==='string'&&has(KIND,e.k)).slice(0,60).map(e=>({n:e.n.slice(0,60),k:e.k,s:int(e.s,1,20,3)}))}));
  const m=(Array.isArray(p.m)?p.m:[]).filter(x=>Array.isArray(x)&&typeof x[0]==='string').slice(0,500).map(x=>{const main=mus(x[1]);return[x[0].slice(0,60),main,mus(x[2]).filter(y=>!main.includes(y))]});
  return days.length||m.length?{days,m}:null}
/* workouts in the file replace the same ones here; others here stay */
function mergeProgram(p){const P=clone(program()),ids=new Set(p.days.map(d=>d.id)),ns=new Set(p.m.map(x=>x[0]));return{days:[...P.days.map(d=>ids.has(d.id)?p.days.find(x=>x.id===d.id):d),...p.days.filter(d=>!P.days.some(x=>x.id===d.id))],m:[...P.m.filter(x=>!ns.has(x[0])),...p.m]}}

function history_(){return`<div class="wrap body"><div class="row sp"><h1>History</h1><div class="row"><button data-a="csv" hidden id="csv">Download lifts (CSV)</button><button data-a="old">Log a past workout</button></div></div>${every().length?`<label class="fld">Search by workout, exercise or note<input id="find" type="search" value="${esc(ui.find)}" style="color:var(--ink)"></label>`:''}<div id="hist"></div></div>`}
let shown=60;
function listHist(){
  const h=every(),t=ui.find.trim().toLowerCase(),u=conf().unit,f=h.filter(w=>!t||[w.name,w.sport,w.notes,...(w.ex||[]).map(e=>e.n)].join(' ').toLowerCase().includes(t));
  $('#csv').hidden=!past().length;
  if(!f.length){$('#hist').innerHTML=`<p class="dim">${h.length?'Nothing matches that search.':'Finished workouts show up here, with every set you logged.'}</p>`;return}
  let mo='',o='';
  for(const w of f.slice(0,shown)){const m=fmtD(w.date,{month:'long',year:'numeric'});if(m!==mo){o+=`${mo?'</div>':''}<h2 style="margin:${mo?28:0}px 0 8px">${m}</h2><div class="list">`;mo=m}
    if(w.cardio){o+=`<details data-id="${esc(w.id)}"${ui.open[w.id]?' open':''}><summary><div><strong>${esc(w.name)}</strong><span class="dim">${fmtD(w.date)}. ${runTxt(w)}</span></div></summary><div class="exs"><div class="act"></div>${w.sport==='Strength'?'<p class="dim">Garmin’s activity list has totals only. Import this workout’s own Garmin file to see each exercise, and it will replace this entry.</p>':''}<div class="row"><button class="txt" data-a="del">Delete</button></div></div></details>`;continue}
    const min=w.end&&w.end>w.start?Math.round((w.end-w.start)/6e4):0;
    o+=`<details data-id="${esc(w.id)}"${ui.open[w.id]?' open':''}><summary><div><strong>${esc(w.name)}</strong><span class="dim">${fmtD(w.date)}. ${sets2(nsets(w))}, ${nf(Math.round(vol(w,u)))} ${u}${min&&min<600?`, ${min} min`:''}</span></div></summary><div class="exs">${w.ex.map(e=>`<div><strong>${esc(e.n)}</strong><ul>${e.sets.filter(s=>s.done).map(s=>`<li>${setTxt(s,w.unit,u,helped(e))}${s.warm?' <span class="dim">warm-up</span>':''}</li>`).join('')}</ul></div>`).join('')}${w.notes?`<p class="dim">${esc(w.notes)}</p>`:''}${w.watch||w.src==='garmin'?'<div class="act"></div>':''}${w.watch?'<p class="dim">Your watch recorded this workout too. It counts once, with the sets you logged here.</p>':''}<div class="row"><button data-a="repeat">Repeat</button><button data-a="edit">Edit</button>${w.watch?'<button class="txt" data-a="split">Separate watch copy</button>':twin(w)?'<button class="txt" data-a="unite">Join with watch copy</button>':''}<button class="txt" data-a="del">Delete</button></div></div></details>`}
  $('#hist').innerHTML=o+'</div>'+(f.length>shown?'<p style="margin-top:16px"><button data-a="older">Show older workouts</button></p>':'')}

function progress(){
  const k=known().filter(e=>series(e.n).length);
  const sp=[...new Set(runs().map(w=>w.sport))];
  if(ui.ex.startsWith('cardio:')&&sp.includes(ui.ex.slice(7))||(!k.length&&sp.length))return cardioProgress(k,sp);
  if(!k.length)return`<div class="wrap body"><h1>Progress</h1><p class="dim">${'Finish a workout and your strength over time appears here, one chart per exercise.'}</p></div>`;
  if(!k.some(e=>e.n===ui.ex)){const c=n=>past().filter(w=>w.ex.some(e=>e.n===n)).length;ui.ex=k.slice().sort((a,b)=>c(b.n)-c(a.n))[0].n}
  const s=series(ui.ex),u=conf().unit,bw=!s.some(x=>x.top.w),be=Math.max(...s.map(x=>x.e1)),tp=s.reduce((a,x)=>x.top.w>a.w||(x.top.w===a.w&&x.top.r>a.r)?x.top:a,s[0].top);
  if(bw)ui.metric='reps';else if(ui.metric==='reps')ui.metric='e1';
  if(!['e1','top','vol','reps'].includes(ui.metric))ui.metric='e1';
  return`<div class="wrap body"><h1>Progress</h1>
${bodyChart()}
<label class="fld" style="margin-top:28px">Exercise<select id="pex" data-c="pex">${picks(k,sp)}</select></label>
<section class="figs">${bw?`<div><span class="num">${Math.max(...s.map(x=>x.reps))}</span><span>most reps in a set</span></div>`:`<div><span class="num">${be?nf(be):'–'}</span><span>${u}, best estimated one-rep max</span></div><div><span class="num">${nf(tp.w)} × ${tp.r}</span><span>${u}, heaviest set</span></div>`}<div><span class="num">${s.length}</span><span>${s.length===1?'session':'sessions'}</span></div></section>
<section>${bw?'<h3>Most reps in a set</h3>':`<div class="seg" role="group" aria-label="Measure">${[['e1','Estimated max'],['top','Heaviest set'],['vol','Volume']].map(([a,b])=>`<button data-a="metric" data-m="${a}" aria-pressed="${ui.metric===a}">${b}</button>`).join('')}</div>`}<div class="chart" data-m="${ui.metric}" style="margin-top:14px"></div>${bw?'':'<p class="dim" style="font-size:15px;margin-top:6px">Estimated max uses the Epley formula on working sets of 12 reps or fewer. Volume is weight times reps.</p>'}${s.some(x=>x.top.help!=null)?`<p class="dim" style="font-size:15px;margin-top:6px">${bw&&!conf().bw?'Add your body weight in Settings on the Log page to chart the weight you lift, not only reps.':'For this assisted lift, weight means your body weight minus the help.'}</p>`:''}</section>
<div class="cols"><section><h2 style="margin-bottom:10px">Latest sessions</h2><div class="list">${s.slice(-6).reverse().map(x=>`<div class="pick"><span>${ago(x.date)}</span><strong>${x.top.help!=null?setTxt({w:x.top.help,r:x.top.r},u,u,true):`${setTxt(x.top,u)}${x.top.w?' '+u:''}`}</strong></div>`).join('')}</div></section>
${weeks()}</div></div>`}
const picks=(k,sp)=>(sp.length?`<optgroup label="Activities">${sp.map(n=>`<option value="${esc('cardio:'+n)}"${ui.ex==='cardio:'+n?' selected':''}>${esc(n)}</option>`).join('')}</optgroup>`:'')+(k.length?`<optgroup label="Lifts">${k.slice().sort((a,b)=>a.n.localeCompare(b.n)).map(e=>`<option value="${esc(e.n)}"${e.n===ui.ex?' selected':''}>${esc(e.n)}</option>`).join('')}</optgroup>`:'');
const cardioOf=()=>runs().filter(w=>'cardio:'+w.sport===ui.ex).sort((a,b)=>a.start-b.start);
function cardioProgress(k,sp){
  if(!sp.includes(ui.ex.slice(7)))ui.ex='cardio:'+sp[0];
  const s=cardioOf(),p=s.filter(paced),D=DU(),fast=p.length?p.reduce((a,w)=>w.time/w.dist<a.time/a.dist?w:a):null;
  const M=[...(s.some(w=>w.dist)?[['dist','Distance']]:[]),...(p.length?[['pace','Pace']]:[]),...(s.some(w=>w.reps)?[['treps','Reps'],['tsets','Sets']]:[]),['time','Time']];if(!M.some(m=>m[0]===ui.metric))ui.metric=M[0][0];
  return`<div class="wrap body"><h1>Progress</h1>
${bodyChart()}
<label class="fld" style="margin-top:28px">Exercise<select id="pex" data-c="pex">${picks(k,sp)}</select></label>
<section class="figs">${s.some(w=>w.dist)?`<div><span class="num">${d2(Math.max(...s.map(w=>far(w.dist))))}</span><span>${D}, longest</span></div>`:`<div><span class="num">${clock(Math.max(...s.map(w=>w.time)))}</span><span>longest session</span></div>`}${s.some(w=>w.reps)?`<div><span class="num">${nf(Math.max(...s.map(w=>w.reps||0)))}</span><span>most reps in a session</span></div>`:''}${fast?`<div><span class="num">${clock(fast.time/far(fast.dist))}</span><span>per ${D}, fastest average</span></div>`:''}<div><span class="num">${s.length}</span><span>${s.length===1?'session':'sessions'}</span></div></section>
<section><div class="seg" role="group" aria-label="Measure">${M.map(([a,b])=>`<button data-a="metric" data-m="${a}" aria-pressed="${ui.metric===a}">${b}</button>`).join('')}</div><div class="chart" data-m="${ui.metric}" style="margin-top:14px"></div>${ui.metric==='pace'?'<p class="dim" style="font-size:15px;margin-top:6px">Lower is faster.</p>':''}</section>
<div class="cols"><section><h2 style="margin-bottom:10px">Latest sessions</h2><div class="list">${s.slice(-6).reverse().map(w=>`<div class="pick"><span>${ago(w.date)}</span><strong>${runTxt(w)}</strong></div>`).join('')}</div></section>${weeks()}</div></div>`}
/* body weight over time: the same on every exercise and activity */
const SPAN={week:['Week',7,'in the last week'],month:['Month',30,'in the last month'],quarter:['3 months',91,'in the last 3 months'],year:['Year',365,'in the last year'],all:['All',0,'since the first one']};
/* the weights in the chosen time, counted back from today, and the last one before it so the line can run in from the left. With none before it, the chart starts at the first weight instead of leaving the older part empty */
function weighSpan(){const L=weighIns(),n=SPAN[ui.span]?.[1]??30,d=new Date;d.setDate(d.getDate()-n+1);const at=n?ymd(d):'',from=L[0]&&L[0].date>at?L[0].date:at||ymd();return{from,late:!!n&&from>at,L,s:L.filter(x=>x.date>=from),before:L.filter(x=>x.date<from).at(-1)}}
const bodyChart=()=>{if(!has(SPAN,ui.span))ui.span='month';const{s:S,L:s,before,late}=weighSpan(),over=late?'since '+fmtD(s[0].date,{month:'short',day:'numeric'}):SPAN[ui.span][2],u=conf().unit,kg=x=>nf(conv(x.kg,'kg',u)),last=s.at(-1),V=(before?[before,...S]:S).map(x=>r1(conv(x.kg,'kg',u))),by=r1(Math.max(...V)-V.at(-1)),same=Math.min(...V)===Math.max(...V);
  return`<section><h2>Body weight</h2>${s.length?`<div class="seg even" role="group" aria-label="Time shown" style="margin-top:10px">${Object.entries(SPAN).map(([v,[t]])=>`<button data-a="span" data-m="${v}" aria-pressed="${ui.span===v}">${t}</button>`).join('')}</div>${S.length?`<div class="chart" data-m="body" style="margin-top:10px"></div>`:''}<p style="margin-top:8px">${S.length?`<strong>${kg(last)} ${u}</strong>${by?`, down ${nf(by)} ${u} from highest weight`:V.length<2?'':same?`, no change ${over}`:`, the highest ${over}`}.`:`No weight recorded ${SPAN[ui.span][2]}. The last was ${kg(last)} ${u} on ${fmtD(last.date,{month:'short',day:'numeric',year:'numeric'})}.`}</p><p class="dim" style="font-size:15px;margin-top:6px">${doc('scale').w.some(x=>x[3]===2)?'From your Garmin weigh-ins, plus':'From your Garmin profile, saved with each watch workout, and'} what you type in Settings.</p>`:'<p class="dim">Fills in from your watch workouts, or when you type your weight in Settings on the Log page.</p>'}</section>`};
const weeks=()=>{const mon=new Date;mon.setHours(0,0,0,0);mon.setDate(mon.getDate()-(mon.getDay()+6)%7);
  const W=Array.from({length:12},(_,i)=>{const a=new Date(mon);a.setDate(a.getDate()-7*(11-i));const b=new Date(a);b.setDate(b.getDate()+7);return{a,n:every().filter(w=>w.date>=ymd(a)&&w.date<ymd(b)).length}}),mx=Math.max(1,...W.map(w=>w.n));
  return`<section><h2 style="margin-bottom:10px">Workouts per week</h2><div class="wk" role="img" aria-label="Workouts in each of the last 12 weeks: ${W.map(w=>w.n).join(', ')}">${W.map((w,i)=>`<div title="Week of ${fmtD(ymd(w.a),{month:'short',day:'numeric'})}: ${w.n}"><i style="height:${w.n/mx*78}%">${w.n?`<b style="margin-top:-22px;font-style:normal">${w.n}</b>`:''}</i><span>${i%4===0?fmtD(ymd(w.a),{month:'short',day:'numeric'}):i===11?'Now':''}</span></div>`).join('')}</div></section>`};
let ros=[];
function charts(){for(const r of ros)r.disconnect();ros=[];for(const el of document.querySelectorAll('.chart'))chart(el,el.dataset.m)}
function chart(el,m){
  const body_=m==='body',C=!body_&&ui.ex.startsWith('cardio:'),t_=C&&['pace','time'].includes(m),u=C?(m==='treps'?'reps':m==='tsets'?'sets':m==='dist'?DU():m==='pace'?'/'+DU():''):m==='reps'?'reps':conf().unit;
  const get=C?w=>m==='treps'?w.reps||0:m==='tsets'?w.sets||0:m==='dist'?far(w.dist):m==='time'?w.time/60:paced(w)?w.time/60/far(w.dist):0:x=>body_?conv(x.kg,'kg',u):m==='top'?x.top.w:x[m],sp_=body_?weighSpan():null,s=(body_?sp_.s:C?cardioOf():series(ui.ex)).filter(x=>get(x)>0),nf=C?t_?m=>clock(m*60):d2:n=>r1(n).toLocaleString();
  if(!s.length){el.innerHTML='<p class="dim">No sets fit this measure yet.</p>';return}
  const go=()=>{const W=el.clientWidth;if(!W)return;const H=260,L=52,R=16,T=26,B=30,v=s.map(get),t=s.map(x=>+day(x.date)),d0=body_?+day(sp_.from):t[0],d1=body_?+day(ymd()):t.at(-1);
    /* the weight going into this time, so the line starts at the left edge from the last one known */
    const in_=body_&&sp_.before&&t[0]>d0?get(sp_.before):null;
    let lo=Math.min(...v,in_??v[0]),hi=Math.max(...v,in_??v[0]),sp=hi-lo||hi*.2||1;const raw=sp/3,mg=10**Math.floor(Math.log10(raw)),st=[1,2,5,10].map(k=>k*mg).find(k=>k>=raw);lo=Math.max(0,Math.floor((lo-sp*.1)/st)*st);hi=Math.ceil((hi+sp*.1)/st)*st;
    const X=a=>d1<=d0?(L+W-R)/2:L+8+(a-d0)/(d1-d0)*(W-L-R-16),Y=a=>H-B-(a-lo)/(hi-lo)*(H-B-T);
    let g='';for(let a=lo;a<=hi+st/9;a+=st)g+=`<line x1="${L}" x2="${W-R}" y1="${Y(a)}" y2="${Y(a)}" stroke="var(--line)"/><text x="${L-8}" y="${Y(a)+4}" text-anchor="end">${a>=1e4?nf(a/1e3)+'k':nf(a)}</text>`;
    const fd=x=>fmtD(x.date,{month:'short',day:'numeric'}),n=s.length-1;
    if(body_&&d1>d0){const long=d1-d0>2e10,N=W<420?2:4,seen=new Set;for(let i=0;i<=N;i++){const a=d0+(d1-d0)*i/N,l=new Date(a).toLocaleDateString(undefined,long?{month:'short',year:'numeric'}:{month:'short',day:'numeric'});if(seen.has(l))continue;seen.add(l);g+=`<text x="${X(a)}" y="${H-6}" text-anchor="${i?i===N?'end':'middle':'start'}">${l}</text>`}}
    else g+=n&&X(t[n])!==X(t[0])?`<text x="${X(t[0])}" y="${H-6}">${fd(s[0])}</text><text x="${X(t[n])}" y="${H-6}" text-anchor="end">${fd(s[n])}</text>`:`<text x="${X(t[0])}" y="${H-6}" text-anchor="middle">${fd(s[0])}</text>`;
    g+=`<path d="M${in_!=null?`${X(d0)} ${Y(in_)}L`:''}${s.map((x,i)=>X(t[i])+' '+Y(v[i])).join('L')}" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round"/>`+(s.length<40?s:[s[n]]).map(x=>`<circle cx="${X(+day(x.date))}" cy="${Y(get(x))}" r="4.500" fill="var(--red)" stroke="var(--bg)" stroke-width="2"/>`).join('');
    /* body weight has its latest number in words under the chart */
    if(!body_)g+=`<text x="${n?X(t[n])+4:X(t[0])}" y="${Y(v[n])-12}" text-anchor="${n?'end':'middle'}" style="fill:var(--ink);font-weight:600;paint-order:stroke;stroke:var(--bg);stroke-width:5px">${nf(v[n])} ${u}</text>`;
    g+=`<line class="cross" y1="${T}" y2="${H-B}" stroke="var(--dim)" visibility="hidden"/>`;
    el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="${body_?'Body weight':esc(ui.ex.replace('cardio:',''))} from ${nf(v[0])} to ${nf(v[n])} ${u} ${body_?`from ${fd(s[0])} to ${fd(s[n])}`:`over ${s.length} sessions`}. Use arrow keys to step through.">${g}</svg><div class="tip" hidden></div>`;
    const svg=el.firstChild,tip=$('.tip',el),cr=$('.cross',el);let at=n;
    const show=i=>{at=i;const x=X(t[i]);cr.setAttribute('x1',x);cr.setAttribute('x2',x);cr.setAttribute('visibility','visible');tip.hidden=false;tip.textContent=`${body_&&d1-d0>2e10?fmtD(s[i].date,{month:'short',day:'numeric',year:'numeric'}):fd(s[i])}: ${nf(v[i])} ${u}`;tip.style.left=Math.max(0,Math.min(W-tip.offsetWidth,x-tip.offsetWidth/2))+'px';tip.style.top='0px'};
    const hide=()=>{tip.hidden=true;cr.setAttribute('visibility','hidden')};
    svg.onpointermove=svg.onpointerdown=e=>{const px=e.clientX-svg.getBoundingClientRect().left;show(t.reduce((b,a,i)=>Math.abs(X(a)-px)<Math.abs(X(t[b])-px)?i:b,0))};svg.onpointerleave=svg.onblur=hide;
    svg.onkeydown=e=>{const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(d){e.preventDefault();show(Math.max(0,Math.min(n,at+d)))}}};
  let w0=0;const ro=new ResizeObserver(()=>{if(el.clientWidth!==w0){w0=el.clientWidth;go()}});ro.observe(el);ros.push(ro);w0=el.clientWidth;go()}

/* ---------- dialogs, toast, timer ---------- */
const dlg=$('#dlg');
function ask(title,text,btns){dlg.innerHTML=`<div class="dlg"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row">${btns.map((b,i)=>`<button data-b="${i}" class="${b[2]||''}">${esc(b[0])}</button>`).join('')}</div></div>`;dlg.onclick=e=>{const b=e.target.closest('[data-b]');if(b){dlg.close();btns[b.dataset.b][1]?.()}else if(e.target===dlg)dlg.close()};dlg.showModal()}
function chooseEx(at,into){const sw=at!=null;
  dlg.innerHTML=`<div class="dlg"><div class="row sp"><h2>${sw?'Change '+esc(live.ex[at].n)+' to':'Add exercise'}</h2><button data-x>Close</button></div><input id="exq" type="search" placeholder="Search or type a new one" aria-label="Search exercises" maxlength="60" autocomplete="off"><div id="exlist" class="list"></div></div>`;
  const fill=()=>{const t=$('#exq').value.trim(),l=t.toLowerCase(),kn=known(),L=[...kn,...EX.filter(e=>!kn.some(k=>k.n===e.n))].filter(e=>(e.n+' '+(EX.find(x=>x.n===e.n)?.g||'')+' '+KIND[e.k]).toLowerCase().includes(l));
    $('#exlist').innerHTML=L.map(e=>`<button data-n="${esc(e.n)}" data-k="${esc(e.k)}">${esc(e.n)}<span>${e.g==='Used before'?'Used before':e.g+', '+KIND[e.k].toLowerCase()}</span></button>`).join('')+(t&&!L.some(e=>e.n.toLowerCase()===l)?Object.entries(KIND).map(([k,n])=>`<button data-n="${esc(t)}" data-k="${k}">Create “${esc(t)}”<span>${n}</span></button>`).join(''):'')};
  $('#exq').oninput=fill;fill();
  dlg.onclick=e=>{const b=e.target.closest('[data-n]');if(b){const x={n:b.dataset.n,k:b.dataset.k};
    if(sw){const o=live.ex[at];const learn=o.g&&!/^(65534|x):/.test(o.g);if(learn)put('settings',{...conf(),alias:{...conf().alias,[o.g]:x}});Object.assign(o,x);save();dlg.close();draw();if(learn)toast(`Future Garmin imports will call this ${x.n}.`);return}
    if(into){dlg.close();into(x);return}
    x.sets=newSets(x.n,live);live.ex.push(x);save();dlg.close();draw();document.querySelector('.ex:last-of-type')?.scrollIntoView({block:'center'})}else if(e.target===dlg||e.target.closest('[data-x]'))dlg.close()};
  dlg.showModal()}
function toast(t,undo){const el=$('#toast');el.innerHTML=`<span></span>${undo?'<button>Undo</button>':''}`;el.firstChild.textContent=t;if(undo)el.lastChild.onclick=()=>{el.hidden=true;undo()};else el.style.paddingRight='16px';el.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>el.hidden=true,undo?8000:5000)}
let ac=null;
function tickRest(){const el=$('#rest');if(!el)return;if(!rest||edit){el.hidden=true;return}const left=Math.ceil((rest.end-Date.now())/1000);
  if(left<=0){if(!rest.rang){rest.rang=true;try{if(ac&&left>-3){const o=ac.createOscillator(),g=ac.createGain();o.connect(g).connect(ac.destination);o.frequency.value=880;g.gain.value=.15;o.start();o.stop(ac.currentTime+.4)}navigator.vibrate?.(300)}catch{}}
    if(left<-20){rest=null;el.hidden=true;return}}
  el.hidden=false;$('#clock').textContent=left>0?Math.floor(left/60)+':'+pad(left%60):'Go'}
setInterval(tickRest,500);

/* ---------- finishing ---------- */
const typed=s=>!s.done&&(s.w!=null||s.r!=null);
function accept(e,j){const s=e.sets[j],h=hint(e,j);s.w??=h.w??0;s.r??=h.r;return s.r>0}
function finish(keep){
  const w=clone(live),prs=live.ex.filter(e=>e.sets.some((s,j)=>isPR(e,j))).map(e=>e.n);
  if(keep)live.ex.forEach((e,i)=>e.sets.forEach((s,j)=>{if(typed(s)&&accept(e,j)){s.done=true}w.ex[i].sets[j]=clone(s)}));
  w.ex=w.ex.map(e=>({...e,sets:e.sets.filter(s=>s.done)})).filter(e=>e.sets.length);
  w.name=w.name.trim()||'Workout';
  const pe=edit;delete w.isNew;delete w.active;if(!pe)w.end=Date.now();if(!w.bw&&conf().bw&&w.ex.some(helped))w.bw=conf().bw;
  put(w.id,w);edit=null;rest=null;pair();ui.open={[w.id]:true};
  location.hash='history';draw();
  toast(prs.length?`Saved. New best on ${prs.join(', ')}.`:'Workout saved.')}
function tryFinish(){
  const S=live.ex.flatMap(e=>e.sets),done=S.filter(s=>s.done).length,t=S.filter(typed).length;
  if(!done&&!t){ask('Nothing to save yet','Tick at least one set as done, then save.',[['OK',null,'go']]);return}
  if(t)ask(`${sets2(t)} not ticked`,'You typed numbers but did not mark them done.',[['Save them as done',()=>finish(true),'go'],...(done?[['Leave them out',()=>finish(false)]]:[]),['Keep editing',null,'txt']]);
  else finish(false)}

/* ---------- events ---------- */
const main=$('#main');
main.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,i=+b.closest('.ex')?.dataset.i,e=live?.ex[i],j=+b.closest('.set')?.dataset.j,id=b.dataset.id||b.closest('details')?.dataset.id;
  const A={
    empty(){begin('Workout',[])},
    plan(){const[n,x]=PLAN[b.dataset.i];begin(n,x.split(',').map(n=>({n,k:kindOf(n)})))},
    repeat(){const w=doc(id);w&&begin(w.name,w.ex)},
    old(){edit={id:'w-'+uidGen(),isNew:true,name:'Workout',date:ymd(new Date(Date.now()-864e5)),start:Date.now(),unit:conf().unit,notes:'',ex:[]};location.hash='log';draw()},
    edit(){edit={id,...clone(doc(id))};location.hash='log';draw()},
    unite(){const old=doc(id),g=twin({id,...old});if(!g)return;const gw=base[g],{apart,...w}=old;delete base[g];put(id,{...w,watch:{id:g,data:gw}});draw();toast(`Joined with the watch’s ${fmtD(gw.date,{month:'short',day:'numeric'})} workout. It counts once.`,()=>{base[g]=gw;put(id,old);draw()})},
    split(){const{watch,...w}=doc(id),old=doc(id);base[watch.id]=watch.data;put(id,{...w,apart:watch.id});draw();toast('Now two workouts, and both count.',()=>{delete base[watch.id];put(id,old);draw()})},
    del(){const old=doc(id);put(id,null);draw();toast('Workout deleted.',()=>{put(id,old);draw()})},
    pnew(){addDay('Workout '+(program().days.length+1),[])},pcopy(){chooseCopy()},pview(){ui.pv=b.dataset.m;draw()},muscles(){chooseMuscles(b.dataset.n)},
    pstart(){const d=program().days.find(d=>d.id===id);if(d)begin(d.n,d.ex,true)},
    pless(){editDay(b,(d,i)=>d.ex[i].s=Math.max(1,d.ex[i].s-1))},pmore(){editDay(b,(d,i)=>d.ex[i].s=Math.min(20,d.ex[i].s+1))},pup(){editDay(b,(d,i)=>d.ex.splice(i-1,0,d.ex.splice(i,1)[0]))},
    prm(){const old=clone(program());let n='';editDay(b,(d,i)=>n=d.ex.splice(i,1)[0].n);toast(`${n} removed.`,()=>{setProgram(old);draw()})},
    pdel(){const old=clone(program());editDay(b,(d,i,P)=>P.days=P.days.filter(x=>x!==d));toast('Planned workout deleted.',()=>{setProgram(old);draw()})},
    padd(){chooseEx(null,x=>{if(program().days.find(d=>d.id===id)?.ex.some(e=>e.n===x.n)){toast(`${x.n} is already in this workout.`);return}editDay(b,d=>d.ex.push({...x,s:3}));if(!trains(x.n))chooseMuscles(x.n)})},
    addex(){chooseEx()},swap(){chooseEx(i)},
    up(){live.ex.splice(i-1,0,live.ex.splice(i,1)[0]);save();draw()},
    rmex(){const g=live.ex.splice(i,1)[0],on=live.id;save();draw();toast(`${g.n} removed.`,()=>{if(live?.id===on){live.ex.splice(i,0,g);save();draw()}})},
    addset(){e.sets.push({w:null,r:null,done:false,warm:false});save();draw()},
    rmset(){const g=e.sets.pop(),on=live.id;save();draw();if(g.done||typed(g))toast('Set removed.',()=>{if(live?.id===on&&live.ex[i]){live.ex[i].sets.push(g);save();draw()}})},
    style(){live.style=b.dataset.m||undefined;save();draw()},
    warm(){e.sets[j].warm=!e.sets[j].warm;save();redrawEx(i)},
    tick(){const s=e.sets[j];if(s.done)s.done=false;else{if(!accept(e,j)){const f=$(`#${e.k==='w'||s.w?'r':'w'}${i}-${j}`);redrawEx(i);f.focus();toast('Enter the reps for this set first.');return}
      s.done=true;const len=conf().rest;if(!edit&&len){rest={end:Date.now()+len*1000};try{ac||=new AudioContext;ac.resume()}catch{}}}
      save();redrawEx(i);tickRest()},
    more(){rest={end:Math.max(rest.end,Date.now())+30000};tickRest()},skip(){rest=null;tickRest();snap()},
    finish:tryFinish,savepast:tryFinish,
    cancel(){edit=null;location.hash='history';draw()},
    discard(){const w=clone(live);ask('Discard this workout?','Everything logged in it will be removed.',[['Discard',()=>{put(w.id,null);rest=null;draw();toast('Workout discarded.',()=>{put(w.id,w);draw()})},'go'],['Keep lifting',null]])},
    span(){ui.span=b.dataset.m;draw()},metric(){ui.metric=b.dataset.m;draw()},older(){shown+=60;listHist()},csv,backup,restore(){$('#file').click()},sync(){sync(true)},
    key(){const r=$('#grepo').value.trim().replace(/^(https?:\/\/)?github\.com\//,'').replace(/(\.git)?\/?$/,''),k=$('#gkey').value.trim();
      if(!/^[\w-]+\/[\w.-]+$/.test(r)){toast('Write the repository as your-username/lift-sync.');return}
      if(!/^[\x21-\x7e]+$/.test(k)){toast(k?'That token has a space or odd character in it. Copy it again.':'Paste your token first.');return}
      if(!/^github_pat_/.test(k)){toast('Use a fine-grained token, which starts with github_pat_. Other kinds can reach all of your repositories.');return}
      GarminSync.connect(r,k);document.activeElement?.blur();$('#garmin').innerHTML=garminBox();sync(true)},
    nokey(){ask('Disconnect Garmin sync?','The token is removed from this device and automatic sync stops. Workouts already here stay.',[['Disconnect',()=>{GarminSync.forget();going='';draw()},'go'],['Cancel',null]])},
    async install(){const p=canInstall;canInstall=null;await p.prompt();draw()}
  };A[a]?.()});
main.addEventListener('input',ev=>{const t=ev.target,f=t.dataset.f;
  if(t.id==='find'){ui.find=t.value;shown=60;listHist();snap();return}
  if(!f||!live)return;
  if(f==='w'||f==='r'){const i=+t.closest('.ex').dataset.i,j=+t.closest('.set').dataset.j,s=live.ex[i].sets[j];let v=val(t.value);if(f==='r'&&v!=null)v=Math.round(v);s[f]=v;if(s.done&&!(s.r>0))s.done=false;save();redrawEx(i)}
  else if(f==='date'){if(t.value&&t.value<=ymd()){live.date=t.value;save();stage()}}
  else{live[f]=t.value;save()}});
main.addEventListener('change',ev=>{const t=ev.target,c=t.dataset.c;if(t.dataset.p){editDay(t,d=>{if(t.dataset.p==='times')d.t=+t.value;else d.n=t.value.trim()||'Workout'});return}if(t.id==='file'){const f=[...t.files];t.value='';if(f.length)restore(f);return}if(!c)return;
  if(c==='bw'){const v=val(t.value),kg=v?conv(v,conf().unit,'kg'):0;if(v&&!okBody(kg)){toast('That does not look like a body weight.');draw();return}put('settings',{...conf(),bw:kg,bwAt:Date.now()});weigh(ymd(),kg,Date.now(),1);draw();return}
  if(c==='pex')ui.ex=t.value;else put('settings',{...conf(),[c]:c==='rest'?+t.value:t.value});draw()});
main.addEventListener('toggle',e=>{const id=e.target.dataset?.id;if(!id)return;ui.open[id]=e.target.open;const el=$('.act',e.target);const w=doc(id),g=w?.watch?.data||w;if(el&&e.target.open&&!el.firstChild&&g)activity(g,el)},true);
main.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('.set input')){e.preventDefault();e.target.dataset.f==='w'?e.target.nextElementSibling.focus():(e.target.blur(),e.target.nextElementSibling.click())}});
main.addEventListener('focusin',e=>{if(e.target.matches('.set input'))e.target.select()});
addEventListener('hashchange',()=>{if(draw.v!==view())draw()});

/* ---------- files ---------- */
function saveFile(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
const HEAD=['Date','Workout','Exercise','Set','Warm-up','Weight','Unit','Reps','Notes'];
function csv(){
  const c=v=>{let s=String(v??'');if(/^[=+\-@\t]/.test(s))s="'"+s;return'"'+s.replace(/"/g,'""')+'"'};
  const rows=[HEAD,...past().flatMap(w=>w.ex.flatMap(e=>e.sets.map((s,i)=>[w.date,w.name,e.n,i+1,s.warm?'yes':'',s.w||0,w.unit,s.r,w.notes])))];
  saveFile('lift-log.csv',rows.map(r=>r.map(c).join(',')).join('\r\n'),'text/csv')}
function backup(){saveFile(`lift-log-backup-${ymd()}.json`,JSON.stringify({app:'lift-log',version:1,data:base}),'application/json');ls.set('liftlog.backup',Date.now());draw();toast('Backup sent to your downloads.')}
function parseCsv(t){const out=[];let row=[],c='',qt=false;t=t.replace(/^\uFEFF/,'');
  for(let i=0;i<t.length;i++){const x=t[i];if(qt){if(x==='"'){if(t[i+1]==='"'){c+='"';i++}else qt=false}else c+=x}else if(x==='"')qt=true;else if(x===','){row.push(c);c=''}else if(x==='\n'){row.push(c.replace(/\r$/,''));out.push(row);row=[];c=''}else c+=x}
  if(c||row.length){row.push(c.replace(/\r$/,''));out.push(row)}return out}
function fromCsv(t){
  const[h,...rows]=parseCsv(t);if(!h||HEAD.some((x,i)=>h[i]!==x))throw 0;
  const un=s=>s.replace(/^'(?=[=+\-@\t])/,''),m={};
  for(const r of rows){if(r.length<9)continue;const[date,name,ex,no,warm,w,unit,reps,notes]=r.map(un);if(!/^\d{4}-\d\d-\d\d$/.test(date)||!(+reps>0))continue;
    /* same day and name give the same id, so importing twice does not double up */
    const id='w-csv-'+date+'-'+[...name].reduce((a,c)=>(a*31+c.codePointAt(0))>>>0,7).toString(36);
    const k=m[id]||={name,date,start:+day(date)+432e5,unit:unit==='kg'?'kg':'lb',notes,ex:[]};let e=k.ex.at(-1);
    if(!e||e.n!==ex||+no===1)k.ex.push(e={n:ex,k:kindOf(ex),sets:[]});e.sets.push({w:val(w)||0,r:+reps,done:true,warm:warm==='yes'})}
  return m}
/* Garmin Connect's Activities.csv: one row of totals per activity */
function fromGarminList(t){
  const[h,...rows]=parseCsv(t.replace(/^\uFEFF/,'')),at=n=>h.indexOf(n),m={};
  const secs=s=>String(s||'').split(':').reduce((a,x)=>a*60+(parseFloat(x)||0),0),n=s=>parseFloat(String(s||'').replace(/,/g,''))||0;
  if(['Date','Title','Distance','Time'].some(c=>at(c)<0))throw 0;
  for(const r of rows){const g=c=>r[at(c)]||'',d=g('Date').match(/^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/);if(!d)continue;
    const start=+new Date(d[1],d[2]-1,d[3],d[4],d[5],d[6]),y=g('Activity Type'),sport=/strength/i.test(y)?'Strength':/run/i.test(y)?'Run':/cycl|bik/i.test(y)?'Ride':/walk/i.test(y)?'Walk':/hik/i.test(y)?'Hike':/swim/i.test(y)?'Swim':y||'Cardio';
    m['w-gcsv-'+Math.round(start/1000)]={cardio:true,csv:true,src:'garmin',name:(g('Title')||sport).slice(0,80),sport,date:`${d[1]}-${d[2]}-${d[3]}`,start,time:Math.round(secs(g('Time'))),dist:sport==='Swim'?0:n(g('Distance'))*(DU()==='mi'?1609.344:1000),hr:n(g('Avg HR')),cal:n(g('Calories')),up:n(g('Total Ascent'))/(DU()==='mi'?3.28084:1),sets:n(g('Total Sets')),reps:n(g('Total Reps'))}}
  return m}
const has=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
const okW=w=>w&&typeof w.name==='string'&&/^\d{4}-\d\d-\d\d$/.test(w.date)&&['lb','kg'].includes(w.unit)&&Array.isArray(w.ex)&&w.ex.every(e=>e&&typeof e.n==='string'&&has(KIND,e.k)&&Array.isArray(e.sets)&&e.sets.every(s=>s&&[s.w,s.r].every(x=>x==null||Number.isFinite(x))));
const num=x=>Number.isFinite(+x)?+x:0;
const okC=w=>w?.cardio===true&&typeof w.name==='string'&&typeof w.sport==='string'&&/^\d{4}-\d\d-\d\d$/.test(w.date);
/* the details of an activity from a file: numbers and lists of numbers, nothing else */
const numbers=(x,deep=0)=>Array.isArray(x)?x.slice(0,300).map(v=>numbers(v,deep+1)):x&&typeof x==='object'&&!deep?Object.fromEntries(Object.entries(x).filter(([k])=>/^[a-z]{1,5}$/.test(k)).map(([k,v])=>[k,numbers(v,1)])):typeof x==='number'&&Number.isFinite(x)?x:null;
/* everything that comes in, from a file or from sync, is rebuilt here from the fields the app knows. Anything else is dropped */
const okId=id=>typeof id==='string'&&/^[\w-]{3,80}$/.test(id)&&id!=='__proto__';
const clean=w=>{
  if(okC(w))return{cardio:true,name:w.name.slice(0,80),sport:w.sport.slice(0,60),date:w.date,start:num(w.start),time:num(w.time),dist:num(w.dist),hr:num(w.hr),cal:num(w.cal),up:num(w.up),...(w.sets?{sets:num(w.sets)}:{}),...(w.reps?{reps:num(w.reps)}:{}),...(w.csv?{csv:true}:{}),...(w.more?{more:numbers(w.more)}:{}),src:'garmin'};
  if(okW(w))return{name:w.name.slice(0,80),date:w.date,start:num(w.start),...(w.end?{end:num(w.end)}:{}),unit:w.unit,notes:String(w.notes||'').slice(0,2000),...(okBody(w.bw)?{bw:w.bw}:{}),...(w.active?{active:true}:{}),...(has(STYLE,w.style)?{style:w.style}:{}),...(w.src==='garmin'?{src:'garmin',time:num(w.time),hr:num(w.hr),cal:num(w.cal),...(w.more?{more:numbers(w.more)}:{})}:{}),ex:w.ex.slice(0,200).map(e=>({n:e.n.slice(0,60),k:e.k,...(/^\w+:\w+$/.test(e.g)?{g:e.g}:{}),sets:e.sets.slice(0,200).map(s=>({w:s.w??null,r:s.r??null,done:!!s.done,warm:!!s.warm}))}))}};
const cleanAlias=a=>{const o=Object.entries(a&&typeof a==='object'?a:{}).filter(([g,x])=>/^\w+:\w+$/.test(g)&&typeof x?.n==='string'&&has(KIND,x.k)).slice(0,500).map(([g,x])=>[g,{n:x.n.slice(0,60),k:x.k}]);return o.length?Object.fromEntries(o):null};
async function restore(files){
  const add={},bad=[],gone=new Set;let missed=0,alias=null,bw=0;const weighed=[];let miles=false,kept=0,prog=null,scale=[];
  const take=(id,w)=>{const c=okId(id)&&clean(w);if(!c)return;add[id]=c;if(c.src==='garmin')return;
    const x=okId(w.watch?.id)&&clean(w.watch.data);if(x?.src==='garmin')c.watch={id:w.watch.id,data:x};else if(okId(w.apart))c.apart=w.apart};
  const fit=(b,name)=>{const g=Garmin.read(b,conf().unit,t=>ymd(new Date(t)));if(g.why){bad.push(`${name}: ${g.why}`);return}
    for(const e of g.data.ex||[]){const a=conf().alias?.[e.g];if(a&&KIND[a.k])Object.assign(e,{n:a.n,k:a.k})}
    missed+=g.missed||0;weighed.push(g);take(g.id,g.data)};
  for(const f of files){try{
    const b=new Uint8Array(await f.arrayBuffer());
    if(Garmin.isZip(b)){const z=await Garmin.unzip(b);if(!z.length)bad.push(`${f.name}: no .fit file inside`);
      if(z.length===1)fit(z[0],f.name);
      else{const had=bad.length;let no=0;for(const x of z)try{fit(x,f.name)}catch{no++}no+=bad.length-had;bad.length=had;if(no)bad.push(`${f.name}: ${no} files inside with no workout`)}}
    else if(Garmin.isFit(b))fit(b,f.name);
    else{const t=new TextDecoder().decode(b);let d;if(t.trim().startsWith('{')){d=JSON.parse(t);if(d.app!=='lift-log')throw 0;d=d.data;alias=cleanAlias(d?.settings?.alias);bw=d?.settings?.bw;prog=cleanProgram(d?.program);scale=cleanScale(d?.scale)}else if(/^\uFEFF?"?Activity Type"?,/.test(t)){d=fromGarminList(t);miles=true}else d=fromCsv(t);for(const[id,w]of Object.entries(d||{}))take(id,w)}
  }catch{bad.push(`${f.name}: not a file Lift log can read`)}}
  /* the list and a workout's own file can describe the same activity: the file, which has more in it, wins */
  for(const[id,w]of Object.entries(add)){if(w.src!=='garmin')continue;
    for(const o of[...Object.keys(base),...Object.keys(add)]){const x=add[o]||base[o];if(o===id||x?.src!=='garmin'||Math.abs(x.start-w.start)>12e4)continue;
      if(w.csv&&!x.csv){delete add[id];kept++;break}
      if(!w.csv&&x.csv){delete add[o];gone.add(o)}}}
  if(kept)bad.push(`${kept} already here in more detail`);
  const n=Object.keys(add).length;if(!n&&prog){const old=clone(program());ask('Bring in your plan?','Planned workouts in the file replace the same ones here.',[['Bring it in',()=>{setProgram(mergeProgram(prog));location.hash='plan';draw();toast('Plan added.',()=>{setProgram(old);draw()})},'go'],['Cancel',null]]);return}
  if(!n){ask('Nothing to bring in',bad.join('. ')||'No workouts found.',[['OK',null,'go']]);return}
  const same=Object.keys(add).filter(id=>base[id]).length,before=clone(base);
  const twice=Object.entries(add).filter(([id,w])=>w.src==='garmin'&&(w.ex||w.sport==='Strength')&&past().some(p=>p.date===w.date&&p.id!==id&&p.src!=='garmin')).map(([,w])=>fmtD(w.date,{month:'short',day:'numeric'}));
  const why=[same?`${same} of them ${same===1?'is':'are'} already here and will be replaced by the copy in the file, including any changes you made.`:'They will be added to what is already here.',
    prog?.days.length?'Your planned workouts come in too.':'',
    twice.length?`You already logged lifts by hand on ${[...new Set(twice)].join(', ')}. If it is the same workout, the two are joined, your own sets are kept and it counts once.`:'',
    miles?`Distances are read as ${DU()==='mi'?'miles':'kilometres'}, to match your weight unit.`:'',
    missed?`${missed} watch ${missed===1?'set':'sets'} had no reps recorded and will be left out.`:'',bad.length?`Skipped ${bad.join('. ')}.`:''].filter(Boolean).join(' ');
  ask(`Bring in ${n} ${n===1?'workout':'workouts'}?`,why,[['Bring them in',()=>{for(const o of gone)delete base[o];for(const id in add){const o=base[id];if(o?.watch&&!add[id].watch&&!add[id].apart)add[id].watch=o.watch}Object.assign(base,add);if(prog)base.program=mergeProgram(prog);if(alias&&!conf().alias)base.settings={...conf(),alias};if(okBody(bw)&&!conf().bw)base.settings={...conf(),bw};commit();for(const x of scale)weigh(...x);weighed.forEach(body);pair();ui.open=n===1?{[Object.keys(add)[0]]:true}:{};location.hash='history';draw();toast(`${n} ${n===1?'workout':'workouts'} added.`,()=>{base=before;commit();draw()})},'go'],['Cancel',null]])}

/* ---------- go ---------- */
const was=ls.get('liftlog.view');
if(was){edit=was.edit||null;rest=was.rest||null;Object.assign(ui,was.ui)}
pair();
if(!doc('scale')&&conf().bwAt&&conf().bw)weigh(ymd(new Date(conf().bwAt)),conf().bw,conf().bwAt,1); /* typed in before weights were kept */
draw();
navigator.storage?.persist?.().catch(()=>{});
addEventListener('beforeinstallprompt',e=>{e.preventDefault();canInstall=e;if(view()==='log'&&!live)refresh()});
sync();
/* a new version takes over by itself; the page then reloads into it, waiting while a workout is open or something is being typed */
if('serviceWorker'in navigator){const sw=navigator.serviceWorker,had=!!sw.controller;let fresh=false;
  const go=()=>{if(fresh&&!live&&!typing()&&!dlg.open&&!GarminSync.running){fresh=false;location.reload()}};
  sw.addEventListener('controllerchange',()=>{fresh=had;go()});setInterval(go,3000);
  sw.register('sw.js').then(r=>document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})})).catch(()=>{})}
}
