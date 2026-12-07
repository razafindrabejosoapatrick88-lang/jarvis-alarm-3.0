'use strict';
/* JARVIS ALARME 3.0 – BY MARIO.S */
const $=s=>document.querySelector(s),$$=s=>document.querySelectorAll(s);
const pad=n=>String(n).padStart(2,'0');
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const store={
  get(k,d){try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
};

/* ---------- Audio (contexte partagé) ---------- */
let AC=null;
const ctx=()=>AC||(AC=new (window.AudioContext||window.webkitAudioContext)());
document.addEventListener('pointerdown',()=>{try{ctx().resume()}catch(e){}},{once:true});
function beep(){
  try{const c=ctx(),o=c.createOscillator(),g=c.createGain();
  o.type='square';o.frequency.value=880;
  g.gain.setValueAtTime(.15,c.currentTime);g.gain.exponentialRampToValueAtTime(.001,c.currentTime+.4);
  o.connect(g).connect(c.destination);o.start();o.stop(c.currentTime+.4)}catch(e){}
}

/* ---------- Robot ---------- */
const robot=$('#robot');let emoT,cur=null;
function emo(e,ms=3000){
  robot.dataset.emo=e;clearTimeout(emoT);
  emoT=setTimeout(()=>robot.dataset.emo=cur?'alarm':'neutral',ms);
}
const setState=s=>robot.dataset.state=s;

/* ---------- Voix : synthèse ---------- */
function speak(text,e='happy'){
  $('#say').textContent=text;emo(e,4000);
  if(!('speechSynthesis' in window))return Promise.resolve();
  speechSynthesis.cancel();
  return new Promise(res=>{
    const u=new SpeechSynthesisUtterance(text);u.lang='fr-FR';
    const v=speechSynthesis.getVoices().find(v=>v.lang&&v.lang.toLowerCase().startsWith('fr'));
    if(v)u.voice=v;
    u.onstart=()=>setState('speaking');
    u.onend=u.onerror=()=>{setState('idle');res()};
    speechSynthesis.speak(u);
  });
}

/* ---------- Horloge, date, réseau ---------- */
function tick(){
  const d=new Date();
  $('#clock').textContent=`${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  $('#date').textContent=d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  checkAlarms(d);
}
function net(){const n=$('#net'),on=navigator.onLine;n.textContent=on?'● EN LIGNE':'● HORS LIGNE';n.className='net '+(on?'on':'off')}
addEventListener('online',net);addEventListener('offline',net);

/* ---------- Onglets ---------- */
$$('nav button').forEach(b=>b.onclick=()=>{
  $$('nav button').forEach(x=>x.classList.toggle('on',x===b));
  $$('.panel').forEach(p=>p.classList.toggle('on',p.id==='p-'+b.dataset.t));
});

/* ---------- Commandes ---------- */
async function handle(raw){
  raw=raw.trim();if(!raw)return;
  const t=norm(raw);$('#say').textContent='« '+raw+' »';
  const d=new Date();
  if(/meteo/.test(t)){
    const c=t.replace(/.*meteo/,'').replace(/^\s*(?:(?:a la|au|aux|a|en|de|pour|dans|sur)\s+|a l'|d')/,'').replace(/[?.!]/g,'').trim();
    return c?weatherSay(c):speak('Pour quelle ville ?','think');
  }
  if(/actualit|nouvelles|news|infos/.test(t))return news();
  if(/heure/.test(t)){const h=d.getHours(),m=d.getMinutes();return speak(`Il est ${h} heure${h>1?'s':''} ${m?m:'pile'}.`,'happy')}
  if(/date|quel jour/.test(t))return speak('Nous sommes le '+d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+'.','happy');
  if(/bonjour|salut|hello|coucou/.test(t)){emo('surprise',700);setTimeout(()=>speak('Bonjour ! Jarvis à votre service.','happy'),700);return}
  if(/merci/.test(t))return speak('Avec plaisir !','happy');
  return speak("Je n'ai pas compris. Essayez : heure, date, météo à Paris, actualités.",'sad');
}
$('#send').onclick=()=>{handle($('#txt').value);$('#txt').value=''};
$('#txt').onkeydown=e=>{if(e.key==='Enter')$('#send').click()};
$$('[data-c]').forEach(b=>b.onclick=()=>handle(b.dataset.c));

/* ---------- Voix : reconnaissance ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let rec=null,listening=false;
$('#mic').onclick=()=>{
  if(!SR)return speak("La reconnaissance vocale n'est pas disponible ici. Utilisez Chrome ou la zone de texte.",'sad');
  if(listening){rec.stop();return}
  speechSynthesis.cancel();
  rec=new SR();rec.lang='fr-FR';rec.interimResults=false;
  rec.onstart=()=>{listening=true;setState('listening');$('#mic').classList.add('on');$('#say').textContent='Je vous écoute…';emo('think',8000)};
  rec.onend=()=>{listening=false;$('#mic').classList.remove('on');if(robot.dataset.state==='listening')setState('idle')};
  rec.onerror=e=>{$('#say').textContent='Micro indisponible ('+e.error+').';emo('sad')};
  rec.onresult=e=>handle(e.results[0][0].transcript);
  rec.start();
};

/* ---------- Météo (Open-Meteo, sans clé) ---------- */
const WC=c=>c==0?['☀️','Ciel dégagé']:c<4?['⛅','Nuageux']:c<50?['🌫️','Brouillard']:c<60?['🌦️','Bruine']:c<70?['🌧️','Pluie']:c<80?['❄️','Neige']:c<90?['🌧️','Averses']:['⛈️','Orage'];
const ALIAS={madagascar:'Antananarivo'};
async function getW(q){
  const key='w:'+norm(q);let data;
  try{
    const name=ALIAS[norm(q)]||q;
    const g=await(await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name='+encodeURIComponent(name))).json();
    if(!g.results)return{nf:true};
    const p=g.results[0];
    const w=await(await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,precipitation,wind_speed_10m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto&forecast_days=5`)).json();
    data={city:p.name+(p.country?', '+p.country:''),w};store.set(key,data);
  }catch(e){data=store.get(key,null);if(data)data.cached=true}
  return data;
}
function showW(d){
  const c=d.w.current,D=d.w.daily,R=$('#wres'),[i,l]=WC(c.weather_code);
  R.className='card';R.innerHTML='';
  R.append(el('h3','',d.city+(d.cached?' (hors ligne)':'')),el('div','temp',`${i} ${Math.round(c.temperature_2m)}°C`),el('div','muted',l),
    el('div','stats',`💧 Pluie ${c.precipitation} mm · 💨 Vent ${Math.round(c.wind_speed_10m)} km/h`));
  D.time.forEach((t,k)=>R.append(el('div','fc',`${new Date(t).toLocaleDateString('fr-FR',{weekday:'short',day:'numeric'})} ${WC(D.weather_code[k])[0]} ${Math.round(D.temperature_2m_min[k])}° / ${Math.round(D.temperature_2m_max[k])}° · 🌧 ${D.precipitation_sum[k]} mm`)));
}
async function weatherSay(q){
  $('#wcity').value=q;emo('think',6000);
  const d=await getW(q);
  if(!d)return speak("Impossible d'obtenir la météo : vous semblez hors connexion.",'sad');
  if(d.nf)return speak(`Je ne trouve pas la ville ${q}.`,'sad');
  showW(d);const c=d.w.current;
  return speak(`Météo à ${d.city} : ${WC(c.weather_code)[1]}, ${Math.round(c.temperature_2m)} degrés, vent ${Math.round(c.wind_speed_10m)} kilomètres par heure, pluie ${c.precipitation} millimètres.${d.cached?' Données enregistrées, hors connexion.':''}`,'happy');
}
$('#wgo').onclick=()=>{const v=$('#wcity').value.trim();if(v)weatherSay(v)};
$('#wcity').onkeydown=e=>{if(e.key==='Enter')$('#wgo').click()};

/* ---------- Actualités (Google News FR via rss2json) ---------- */
async function news(){
  emo('think',6000);
  try{
    const r=await(await fetch('https://api.rss2json.com/v1/api.json?rss_url='+encodeURIComponent('https://news.google.com/rss?hl=fr&gl=FR&ceid=FR:fr'))).json();
    const t=r.items.slice(0,4).map(i=>i.title);
    return speak('Voici les actualités. '+t.join('. '),'think');
  }catch(e){return speak("Impossible de récupérer les actualités sans connexion.",'sad')}
}

/* ---------- Alarmes ---------- */
let al=store.get('alarms',[]),editId=null,snz=[],rt=null;
const saveAl=()=>store.set('alarms',al);
function formReset(){editId=null;['#atime','#alabel','#amsg'].forEach(s=>$(s).value='');$('#adaily').checked=true;$('#asave').textContent='Ajouter';$('#acancel').hidden=true}
function renderAl(){
  const L=$('#alist');L.innerHTML='';
  if(!al.length)L.append(el('p','muted','Aucune alarme. Choisissez une heure puis appuyez sur Ajouter.'));
  [...al].sort((a,b)=>a.time.localeCompare(b.time)).forEach(a=>{
    const it=el('div','item'+(a.on?'':' off')),info=el('span','',a.label||'Alarme');
    info.append(el('small','',(a.daily?'Chaque jour':'Une seule fois')+(a.msg?' · 🔊 '+a.msg:'')));
    const tg=el('button','',a.on?'ON':'OFF'),ed=el('button','','✏️'),dl=el('button','','🗑️');
    tg.onclick=()=>{a.on=!a.on;a.fired='';saveAl();renderAl()};
    ed.onclick=()=>{editId=a.id;$('#atime').value=a.time;$('#alabel').value=a.label;$('#amsg').value=a.msg;$('#adaily').checked=a.daily;$('#asave').textContent='Enregistrer';$('#acancel').hidden=false;$('#atime').focus()};
    dl.onclick=()=>{al=al.filter(x=>x.id!==a.id);if(editId===a.id)formReset();saveAl();renderAl()};
    it.append(el('b','',a.time),info,tg,ed,dl);L.append(it);
  });
}
$('#asave').onclick=()=>{
  const time=$('#atime').value;if(!time){$('#say').textContent='Choisissez une heure pour l\'alarme.';return}
  const o={time,label:$('#alabel').value.trim(),msg:$('#amsg').value.trim(),daily:$('#adaily').checked};
  if(editId)Object.assign(al.find(a=>a.id===editId),o,{on:true,fired:''});
  else al.push({id:Date.now(),on:true,fired:'',...o});
  formReset();saveAl();renderAl();
};
$('#acancel').onclick=formReset;
$('#atest').onclick=()=>ring({label:$('#alabel').value||'Test',msg:$('#amsg').value,test:true});
function checkAlarms(d){
  const k=`${pad(d.getHours())}:${pad(d.getMinutes())}`,day=d.toDateString()+k;
  al.forEach(a=>{if(a.on&&a.time===k&&a.fired!==day){a.fired=day;if(!a.daily)a.on=false;saveAl();renderAl();ring(a)}});
  snz=snz.filter(s=>Date.now()<s.ts||(ring(s.a),false));
}
function ring(a){
  cur=a;const msg=a.msg||"C'est l'heure !";
  $('#rtitle').textContent=a.label||'Alarme';$('#rmsg').textContent=msg;$('#ringov').hidden=false;
  emo('alarm',1000);
  const go=()=>{beep();setTimeout(beep,500);if(navigator.vibrate)navigator.vibrate([300,150,300])};
  go();speak(msg,'alarm');let n=0;clearInterval(rt);
  rt=setInterval(()=>{go();if(++n%3===0)speak(msg,'alarm')},2000);
}
function stopRing(){clearInterval(rt);cur=null;if('speechSynthesis' in window)speechSynthesis.cancel();setState('idle');$('#ringov').hidden=true;emo('happy',1500)}
$('#rstop').onclick=stopRing;
$('#rsnz').onclick=()=>{const a=cur;stopRing();if(a&&!a.test)snz.push({ts:Date.now()+300000,a});speak(a&&a.test?'Test terminé.':'Alarme repoussée de 5 minutes.','think')};

/* ---------- Effets audio (Web Audio) : micro → effets → haut-parleur ---------- */
const FX=[['rv','Reverb'],['ec','Écho'],['ro','Voix robot'],['ba','Bass boost'],['db','Double voix']];
const fv=store.get('fx',{});let fx=null;
FX.forEach(([k,n])=>{
  const l=el('label','',n),i=document.createElement('input');
  i.type='range';i.min=0;i.max=100;i.id='f-'+k;i.value=fv[k]||0;
  i.oninput=()=>{fv[k]=+i.value;store.set('fx',fv);applyFx()};
  l.append(i);$('#fxlist').append(l);
});
function impulse(c){
  const n=c.sampleRate*2,b=c.createBuffer(2,n,c.sampleRate);
  for(let ch=0;ch<2;ch++){const d=b.getChannelData(ch);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,3)}
  return b;
}
function applyFx(){
  if(!fx)return;const v=k=>$('#f-'+k).value/100,n=fx.n;
  n.rv.gain.value=v('rv')*2;n.ec.gain.value=v('ec');n.db.gain.value=v('db');
  n.oa.gain.value=v('ro');n.ring.gain.value=1-v('ro');n.ba.gain.value=v('ba')*20;
}
async function startFx(){
  const c=ctx();await c.resume();let st;
  try{st=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false}})}
  catch(e){speak("Accès au micro refusé.",'sad');return}
  const src=c.createMediaStreamSource(st),out=c.createGain(),mix=c.createGain();
  // Robot : modulation en anneau (oscillateur 55 Hz)
  const ring=c.createGain(),osc=c.createOscillator(),oa=c.createGain();
  osc.frequency.value=55;osc.connect(oa).connect(ring.gain);osc.start();
  // Bass boost
  const ba=c.createBiquadFilter();ba.type='lowshelf';ba.frequency.value=200;
  src.connect(ring);ring.connect(ba);ba.connect(mix);mix.connect(out);
  // Reverb
  const cv=c.createConvolver();cv.buffer=impulse(c);const rv=c.createGain();mix.connect(cv);cv.connect(rv);rv.connect(out);
  // Écho
  const dl=c.createDelay(1),fb=c.createGain(),ec=c.createGain();
  dl.delayTime.value=.35;fb.gain.value=.45;mix.connect(dl);dl.connect(fb);fb.connect(dl);dl.connect(ec);ec.connect(out);
  // Double voix : copie retardée avec léger vibrato
  const d2=c.createDelay(.1),lfo=c.createOscillator(),la=c.createGain(),db=c.createGain();
  d2.delayTime.value=.03;lfo.frequency.value=4;la.gain.value=.004;lfo.connect(la).connect(d2.delayTime);lfo.start();
  mix.connect(d2);d2.connect(db);db.connect(out);
  out.connect(c.destination);
  fx={st,out,osc,lfo,n:{rv,ec,db,oa,ring,ba}};applyFx();
  $('#fxbtn').textContent='⏹️ Arrêter le micro';
}
function stopFx(){
  if(!fx)return;
  fx.st.getTracks().forEach(t=>t.stop());fx.osc.stop();fx.lfo.stop();fx.out.disconnect();fx=null;
  $('#fxbtn').textContent='🎙️ Activer le micro';
}
$('#fxbtn').onclick=()=>fx?stopFx():startFx();
$('#fxreset').onclick=()=>{FX.forEach(([k])=>{$('#f-'+k).value=0;fv[k]=0});store.set('fx',fv);applyFx()};

/* ---------- Démarrage ---------- */
renderAl();net();tick();setInterval(tick,1000);

/* ---------- HUD : infos réelles ---------- */
function hud(){
  const on=al.filter(a=>a.on);$('#h-al').textContent=on.length;
  const d=new Date(),m=d.getHours()*60+d.getMinutes();let nx=null;
  on.forEach(a=>{const[h,mi]=a.time.split(':').map(Number);let x=h*60+mi-m;if(x<=0)x+=1440;if(!nx||x<nx.x)nx={x,t:a.time}});
  $('#h-nx').textContent=nx?nx.t:'--:--';
  $('#h-net').textContent=navigator.onLine?'EN LIGNE':'HORS LIGNE';
}
setInterval(hud,1000);hud();
if(navigator.getBattery)navigator.getBattery().then(b=>{const u=()=>$('#h-bat').textContent=Math.round(b.level*100)+'%'+(b.charging?' ⚡':'');u();b.onlevelchange=b.onchargingchange=u}).catch(()=>{});

/* ---------- INTRO type IRON MAN / JARVIS ---------- */
const intro=$('#intro'),wait=ms=>new Promise(r=>setTimeout(r,ms));
let fin=false,started=false,raf=0;

// Particules + circuits (canvas)
const cvs=$('#icv'),g=cvs.getContext('2d'),t0=performance.now();let W,H,P,T;
function build(){
  W=cvs.width=innerWidth;H=cvs.height=innerHeight;
  P=Array.from({length:60},()=>({x:Math.random()*W,y:Math.random()*H,v:.3+Math.random(),r:Math.random()*1.8+.4,c:Math.random()<.2?'255,56,96':'0,212,255'}));
  T=Array.from({length:16},()=>{let x=Math.random()*W,y=Math.random()*H;const pts=[[x,y]];
    for(let i=0;i<6;i++){if(i%2)x+=(Math.random()-.5)*180;else y+=(Math.random()-.5)*180;pts.push([x,y])}
    return{pts,s:Math.random()*2500,c:Math.random()<.25?'255,56,96':'0,212,255'}});
}
function path(pts,p){
  const n=pts.length-1,f=p*n;g.beginPath();g.moveTo(pts[0][0],pts[0][1]);
  for(let i=1;i<=n;i++){const a=pts[i-1],b=pts[i];
    if(f>=i)g.lineTo(b[0],b[1]);else{const k=f-(i-1);if(k>0)g.lineTo(a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k);break}}
  g.stroke();
}
function loop(now){
  g.clearRect(0,0,W,H);g.lineWidth=1;
  T.forEach(t=>{const p=Math.min(1,Math.max(0,(now-t0-t.s)/2500));if(p>0){g.strokeStyle=`rgba(${t.c},${.15+.35*p})`;path(t.pts,p)}});
  P.forEach(q=>{q.y-=q.v;if(q.y<0){q.y=H;q.x=Math.random()*W}g.fillStyle=`rgba(${q.c},.7)`;g.beginPath();g.arc(q.x,q.y,q.r,0,6.3);g.fill()});
  raf=requestAnimationFrame(loop);
}
build();raf=requestAnimationFrame(loop);addEventListener('resize',build);

// Sons synthétisés (Web Audio) avec reverb + écho — 100 % hors ligne
function sfxBus(){
  const c=ctx(),bus=c.createGain(),cv=c.createConvolver(),wet=c.createGain(),dl=c.createDelay(1),fb=c.createGain(),eg=c.createGain();
  cv.buffer=impulse(c);wet.gain.value=.5;dl.delayTime.value=.28;fb.gain.value=.4;eg.gain.value=.35;
  bus.connect(c.destination);bus.connect(cv);cv.connect(wet);wet.connect(c.destination);
  bus.connect(dl);dl.connect(fb);fb.connect(dl);dl.connect(eg);eg.connect(c.destination);
  return bus;
}
function tone(b,type,f1,f2,at,dur,vol,lp){
  const c=ctx(),o=c.createOscillator(),gn=c.createGain(),t=c.currentTime+at;let n=o;
  o.type=type;o.frequency.setValueAtTime(f1,t);o.frequency.exponentialRampToValueAtTime(f2,t+dur);
  gn.gain.setValueAtTime(.0001,t);gn.gain.exponentialRampToValueAtTime(vol,t+dur*.2);gn.gain.exponentialRampToValueAtTime(.0001,t+dur);
  if(lp){const f=c.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(200,t);f.frequency.exponentialRampToValueAtTime(lp,t+dur);o.connect(f);n=f}
  n.connect(gn).connect(b);o.start(t);o.stop(t+dur+.05);
}
const sfxPower=b=>{tone(b,'sawtooth',40,400,0,2.2,.35,3000);tone(b,'sine',60,30,2.2,1,.5)};
const sfxBeeps=b=>[1200,1600,900,2000,1400].forEach((f,i)=>tone(b,'square',f,f,i*.12,.08,.06));
const sfxBoot=b=>{[0,.18,.36].forEach((t,i)=>tone(b,'square',140+i*60,90+i*40,t,.15,.12,1500));tone(b,'sawtooth',300,900,.6,.5,.12,2500)};

// Voix grave (synthèse vocale de l'appareil)
function ispeak(text,lang){
  return new Promise(res=>{
    if(fin||!('speechSynthesis' in window))return setTimeout(res,fin?0:1500);
    speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(text);u.lang=lang==='en'?'en-GB':'fr-FR';u.pitch=.45;u.rate=.88;
    const vs=speechSynthesis.getVoices().filter(v=>v.lang&&v.lang.toLowerCase().startsWith(lang));
    const v=vs.find(v=>/male|daniel|david|george|thomas|henri|paul|mark|guy/i.test(v.name)&&!/female/i.test(v.name))||vs[0];
    if(v)u.voice=v;
    let done=false;const end=()=>{if(!done){done=true;res()}};
    u.onend=u.onerror=end;setTimeout(end,9000);speechSynthesis.speak(u);
  });
}

function bootLog(){
  [`CŒUR ARC : EN LIGNE`,`VOIX : ${'speechSynthesis' in window?'OK':'INDISPONIBLE'}`,`MICRO : ${SR?'OK':'INDISPONIBLE'}`,
   `RÉSEAU : ${navigator.onLine?'EN LIGNE':'HORS LIGNE'}`,`ALARMES : ${al.filter(a=>a.on).length} ACTIVE(S)`]
  .forEach((t,i)=>setTimeout(()=>{if(!fin)$('#ilog').append(el('div','','> '+t))},i*450));
}

function finish(){
  if(fin)return;fin=true;intro.classList.add('zoom');
  setTimeout(()=>{document.body.classList.remove('booting');document.body.classList.add('holo-in')},900);
  setTimeout(()=>{cancelAnimationFrame(raf);intro.remove();emo('happy',2500)},2300);
  setTimeout(()=>document.body.classList.remove('holo-in'),3200);
}
async function runIntro(){
  if(started)return;started=true;
  try{
    const c=ctx();await c.resume();const b=sfxBus();
    $('#igo').hidden=true;intro.classList.add('on');
    sfxPower(b);setTimeout(()=>sfxBeeps(b),600);setTimeout(()=>sfxBoot(b),2200);bootLog();
    await wait(2300);
    await ispeak('Good morning, Sir. JARVIS system initializing...','en');
    await ispeak('Bonjour Monsieur, tous les systèmes sont opérationnels.','fr');
    await wait(500);
  }catch(e){}
  finish();
}
$('#igo').onclick=runIntro;
$('#iskip').onclick=()=>{if('speechSynthesis' in window)speechSynthesis.cancel();finish()};
