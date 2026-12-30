'use strict';
// Personalization stays in this browser profile. Never send preferences to the host.
const root=document.documentElement;
const scenes=[
  {key:'dusk',label:'Alpine dusk',short:'Dusk'},
  {key:'aurora',label:'Northern lights',short:'Aurora'},
  {key:'dawn',label:'Cherry dawn',short:'Dawn'}
];
const prefs={
  get(key){try{return localStorage.getItem('kite-'+key)}catch{return null}},
  put(key,value){try{localStorage.setItem('kite-'+key,value)}catch{}}
};
// Store only game records. The sandbox never gets an address, device token,
// chat history or any other browser state.
function demoRecord(item){
  const value=(key,max=100000)=>{
    const n=Number(prefs.get('best-'+key));
    return n>0&&n<=max&&Number.isSafeInteger(n)?n:0;
  };
  if(item===sample){
    const ride=value('ride',30), stormMs=value('storm-ms',86400000);
    return {type:'kite-fox-record',...(stormMs?{stormMs}:{}),meadow:value('meadow'),rush:value('rush'),ride,unlocked:ride>0||prefs.get('ride-unlocked')==='yes'};
  }
  if(item===orbit)return {type:'kite-orbit-record',seconds:value('survey-ms',86400000)/1000,race:value('race-ms',25000)/1000};
  if(item===ink){
    const tideScore=value('tide',999999),tideWon=prefs.get('tide-won')==='yes';
    return {type:'kite-bloom-record',stage:value('bloom',3),...(tideScore?{tideScore}:{}),...(tideWon?{tideWon}:{})};
  }
  if(item===vault)return {type:'kite-vault-record',score:value('vault',999999)};
}
function bestLabel(item){
  const best=demoRecord(item);
  if(item===vault)return best.score?'Best · '+best.score.toLocaleString():'Arena shooter';
  if(item===sample&&best.stormMs)return 'Stormbreak · '+(best.stormMs/1000).toFixed(1)+' s';
  if(item===sample)return Math.max(best.meadow,best.rush)?'Best score · '+Math.max(best.meadow,best.rush):'Pixel platformer';
  if(item===orbit)return best.seconds?'Best flight · '+best.seconds.toFixed(1)+' s':'Space flight';
  if(item===ink&&best.tideScore)return 'Ink Tide · '+best.tideScore.toLocaleString();
  return best.stage?best.stage+' / 3 in bloom':'Paint & defend';
}
window.addEventListener('message',e=>{
  const item=project;
  if(!isDemo(item)||!e.source||e.source!==demoFrames.get(item)?.contentWindow||!e.data)return;
  const best=demoRecord(item);
  if(best.type!==e.data.type)return;
  if(item===sample){
    const ms=e.data.stormMs;
    if(Number.isSafeInteger(ms)&&ms>0&&ms<=86400000&&(!best.stormMs||ms<best.stormMs))prefs.put('best-storm-ms',String(ms));
    if(e.data.unlocked===true)prefs.put('ride-unlocked','yes');
    for(const field of ['meadow','rush','ride']){
      const score=e.data[field];
      if(Number.isSafeInteger(score)&&score>best[field]&&score<=(field==='ride'?30:100000))prefs.put('best-'+field,String(score));
    }
  }else if(item===orbit){
    const s=e.data.seconds;
    if(Number.isFinite(s)&&s>0&&s<=86400&&(!best.seconds||s<best.seconds))prefs.put('best-survey-ms',String(Math.max(1,Math.round(s*1000))));
    const race=e.data.race;
    if(Number.isFinite(race)&&race>0&&race<=25&&(!best.race||race<best.race))prefs.put('best-race-ms',String(Math.max(1,Math.round(race*1000))));
  }else if(item===ink){
    const score=e.data.tideScore;
    if(Number.isSafeInteger(score)&&score>(best.tideScore||0)&&score<=999999)prefs.put('best-tide',String(score));
    if(e.data.tideWon===true)prefs.put('tide-won','yes');
    const n=e.data.stage;
    if(Number.isInteger(n)&&n>best.stage&&n<=3)prefs.put('best-bloom',String(n));
  }else if(item===vault){
    const n=e.data.score;
    if(Number.isSafeInteger(n)&&n>best.score&&n<=999999)prefs.put('best-vault',String(n));
  }
});
const toolButton=(symbol,label,action)=>{
  const b=button('','bare icon',action,symbol);
  b.title=label;b.setAttribute('aria-label',label);return b;
};
function setScene(key,save=true){
  const view=scenes.find(s=>s.key===key)||scenes[0];
  if(save)prefs.put('scene',view.key);
  root.dataset.scene=view.key;
  $('appearance').title='Appearance · '+view.label;
  for(const b of document.querySelectorAll('.landscapeButton')){
    b.setAttribute('aria-pressed',b.dataset.name===view.key);
  }
}
function drawScenes(container){
  container.replaceChildren();
  for(const item of scenes){
    const b=button('','landscapeButton',()=>setScene(item.key));
    b.dataset.name=item.key;
    b.setAttribute('aria-pressed',root.dataset.scene===item.key);
    b.title=item.label;b.setAttribute('aria-label',item.label);
    b.append(node('span','miniature'),node('span','sceneLabel',item.short));
    container.append(b);
  }
}
const motionQuery=matchMedia('(prefers-reduced-motion:reduce)');
let demoSound=prefs.get('demo-audio')==='on';
// Serialized into the bundled game frames only. Synthesize individual
// clicks, sweeps and bursts on demand, without samples or a background track.
function installDemoSound(enabled){
  let output,grain;
  let visible=true;
  const last=new Map();
  function unlock(){
    if(!enabled||document.hidden||!visible||!window.AudioContext)return;
    try{
      output??=new AudioContext({latencyHint:'interactive'});
      if(output.state==='suspended')output.resume().catch(()=>{});
    }catch{enabled=false}
  }
  addEventListener('pointerdown',unlock,true);
  addEventListener('keydown',unlock,true);
  function mute(){
    if(output?.state==='running')output.suspend().catch(()=>{});
  }
  if(window.IntersectionObserver)new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting;
    if(!visible)mute();
  }).observe(document.documentElement);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)mute()});
  addEventListener('pagehide',()=>{output?.close().catch(()=>{});output=grain=null;last.clear()});
  addEventListener('message',event=>{
    if(event.source!==parent||event.data?.type!=='kite-demo-audio')return;
    enabled=event.data.enabled===true;
    if(!enabled)mute();
  });
  // start & end frequency, duration, peak, attack, signal
  const cues={
    star:[900,1760,.115,.036,.005,'sine'],
    lantern:[520,1320,.19,.045,.008,'sine'],
    thrust:[275,1750,.43,.12,.08,'wind'],
    sweep:[210,1020,.24,.034,.026,'triangle'],
    burst:[2200,180,.26,.09,.004,'wind'],
    bump:[190,48,.2,.054,.005,'triangle'],
    scan:[320,1680,.28,.036,.052,'sine'],
    gate:[2300,420,.32,.1,.04,'wind'],
    trace:[1430,730,.18,.033,.006,'sine'],
    leaf:[3800,1300,.108,.064,.018,'wind'],
    clear:[740,2100,.41,.038,.033,'sine'],
    blast:[2900,84,.37,.27,.002,'wind'],
    plasma:[1420,144,.128,.042,.003,'triangle'],
    hurt:[171,29,.227,.082,.005,'triangle'],
    reload:[3240,1150,.095,.125,.003,'wind'],
    dash:[210,1830,.214,.126,.033,'wind'],
    enemy:[1870,125,.19,.133,.002,'wind'],
    jump:[124,460,.202,.033,.008,'triangle'],
    pickup:[1750,2850,.13,.028,.002,'sine']
  };
  // Short physical transients. A scattergun thump lands immediately. The
  // second latch of the action clicks shut a fraction of a second later.
  const accents={
    blast:[184,38,.264,.11,.002,'sine'],
    plasma:[3700,820,.098,.076,.003,'wind'],
    hurt:[890,300,.18,.13,.003,'wind'],
    reload:[4240,243,.133,.168,.003,'wind',.108],
    dash:[1550,240,.202,.08,.028,'wind',.042],
    enemy:[96,35,.195,.054,.001,'triangle'],
    jump:[700,2010,.155,.058,.009,'wind'],
    pickup:[4090,1730,.093,.039,.002,'wind']
  };
  window.kiteFX=event=>{
    if(!enabled||!visible||document.hidden||output?.state!=='running'||!Object.hasOwn(cues,event))return;
    const now=output.currentTime;
    if(now-(last.get(event)??-1)<.075)return;
    last.set(event,now);
    play(cues[event],now);
    if(accents[event])play(accents[event],now);
  };
  function play([from,to,duration,volume,rise,kind,delay=0],time){
    const now=time+delay;
    try{
      const gain=output.createGain();
      gain.gain.setValueAtTime(0,now);
      gain.gain.linearRampToValueAtTime(volume,now+rise);
      gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
      gain.connect(output.destination);
      let source,frequency;
      if(kind==='wind'){
        if(!grain){
          grain=output.createBuffer(1,Math.ceil(output.sampleRate*.51),output.sampleRate);
          const values=grain.getChannelData(0);
          for(let i=0;i<values.length;i++)values[i]=Math.random()*2-1;
        }
        source=output.createBufferSource();source.buffer=grain;
        const filter=output.createBiquadFilter();filter.type='bandpass';filter.Q.value=1.4;
        source.connect(filter);filter.connect(gain);frequency=filter.frequency;
      }else{
        source=output.createOscillator();source.type=kind;
        source.connect(gain);frequency=source.frequency;
      }
      frequency.setValueAtTime(from,now);
      frequency.exponentialRampToValueAtTime(to,now+duration);
      source.start(now);source.stop(now+duration+.01);
    }catch{} // Audio loss must never stop the game.
  }
}
function applyMotion(){
  const stopped=motionQuery.matches||prefs.get('motion')==='quiet';
  root.classList.toggle('still',stopped);
}
motionQuery.addEventListener('change',applyMotion);
applyMotion();setScene(prefs.get('scene'),false);
for(let i=0;i<33;i++){
  const speck=node('span');
  speck.style.setProperty('--x',((i*23)%93)+'%');
  speck.style.setProperty('--size',2+i%4+'px');
  speck.style.animationDuration=(8+i%8)+'s';
  speck.style.animationDelay=-(i*1.97)+'s';
  $('weather').append(speck);
}
$('appearance').onclick=()=>{
  const form=modal('Appearance','appearance');
  const picker=node('div','sceneChoices');drawScenes(picker);
  form.append(picker);
  const toggle=(label,icon,enabled,change)=>{
    const b=button(label,'row toggle',()=>{
      const val=b.getAttribute('aria-checked')!=='true';
      if(change(val)!==false)b.setAttribute('aria-checked',val);
    },icon);
    b.setAttribute('role','switch');b.setAttribute('aria-checked',enabled);
    form.append(b);return b;
  };
  toggle('Light workspace','sun',root.dataset.theme==='light',()=>$('theme').click());
  const m=toggle('Motion on pairing screen','play',!root.classList.contains('still'),yes=>{
    prefs.put('motion',yes?'animate':'quiet');applyMotion();
  });
  if(motionQuery.matches){m.disabled=true;m.title='Reduced motion is enabled on this device.'}
  toggle('Demo sound effects','sound',demoSound,yes=>{
    demoSound=yes;prefs.put('demo-audio',yes?'on':'off');
    for(const frame of demoFrames.values())frame.contentWindow?.postMessage({type:'kite-demo-audio',enabled:yes},'*');
  });
  form.append(button('Done','primary',()=>$('dialog').close(),'check'));
};

// Resizable work area, with touch, keyboard and pointer controls.
const split=$('splitter');
let preferred=Number(prefs.get('chat-width'))||null;
function widthFor(requested){
  const min=310,max=Math.min(650,Math.floor(innerWidth*.49),innerWidth-405);
  return Math.max(min,Math.min(max,requested));
}
function layout(){
  const width=widthFor(preferred||Math.max(344,Math.min(480,Math.round(innerWidth*.322))));
  root.style.setProperty('--requested',width+'px');
  split.setAttribute('aria-valuemin',310);split.setAttribute('aria-valuemax',widthFor(650));split.setAttribute('aria-valuenow',width);
  requestAnimationFrame(resizePrompt);
}
function setWidth(width){
  preferred=width===null?null:widthFor(Math.round(width));
  layout();
}
function saveWidth(){prefs.put('chat-width',preferred||'')}
split.onpointerdown=e=>{
  if(e.button!==0)return;
  split.setPointerCapture(e.pointerId);document.body.classList.add('resizing');
};
split.onpointermove=e=>{
  if(split.hasPointerCapture(e.pointerId))setWidth(e.clientX-$('conversation').getBoundingClientRect().left-split.offsetWidth/2);
};
split.onlostpointercapture=()=>{document.body.classList.remove('resizing');saveWidth()};
split.ondblclick=()=>{setWidth(null);saveWidth()};
split.onkeydown=e=>{
  const width=$('conversation').offsetWidth;
  const map={ArrowLeft:width-20,ArrowRight:width+20,Home:310,End:650,Enter:null};
  if(!Object.hasOwn(map,e.key))return;
  e.preventDefault();setWidth(map[e.key]);saveWidth();
};
window.addEventListener('resize',layout);
layout();
$('rotate').onclick=()=>{
  const horizontal=$('screen').classList.toggle('landscape');
  $('rotate').title=horizontal?'Rotate to portrait':'Rotate to landscape';
};
$('home').onclick=()=>choose();

function editProject(record){
  const f=modal('Project settings','manage');
  const input=field(f,'Project name','Project name',record.title,56);
  submit(f,'Save name',async()=>{
    const summary=await api('projects/'+record.id+'/rename',{title:input.value});
    Object.assign(record,summary);
    if(project.id===summary.id){
      if(summary.revision===project.revision+1)project.revision=summary.revision;
      project.title=summary.title;$('title').textContent=project.title;
      $('switch').title=project.title+' · Switch project';
    }
    choose();
  });
  const archive=button('Archive project','row',()=>{
    const confirm=modal('Archive project?','manage');
    confirm.append(node('p','','“'+record.title+'” will move to the archive. You can restore its files and chat from Projects.'));
    submit(confirm,'Archive',async()=>{
      await api('projects/'+record.id+'/archive',{});
      projects=projects.filter(p=>p.id!==record.id);
      if(project.id===record.id)show(vault);
      choose();
    });
    confirm.append(button('Cancel','bare',choose));
  },'archive');
  f.append(archive);
  input.focus();input.select();
}
async function archivedProjects(){
  const f=modal('Archive','archive');
  const rows=node('div','rows');
  const note=node('p','','Loading projects…');
  note.setAttribute('role','status');
  f.append(note,rows,button('Back to projects','outlined',choose));
  try{
    const archived=(await api('projects/archived')).projects;
    if(!rows.isConnected)return;
    note.textContent=archived.length?'Choose a project to restore.':'No archived projects.';
    for(const record of archived){
      const item=button('','row',async()=>{
        if(!rows.isConnected||$('dialog').hasAttribute('aria-busy'))return;
        $('dialog').setAttribute('aria-busy','true');
        for(const b of f.querySelectorAll('button'))b.disabled=true;
        try{
          const summary=await api('projects/'+record.id+'/restore',{});
          projects=[summary,...projects.filter(p=>p.id!==summary.id)];
          choose();
        }catch(e){
          note.textContent=e.message;
          $('dialog').removeAttribute('aria-busy');
          for(const b of f.querySelectorAll('button'))b.disabled=false;
        }
      },'undo');
      item.title='Restore '+record.title;
      item.append(node('span','',record.title),node('small','','Restore'));rows.append(item);
    }
  }catch(e){if(rows.isConnected)note.textContent=e.message}
}

// Pinned projects are keyed by an opaque project ID only. Never save prompt or title text here.
// Small illustrations identify the demos without running live previews.
function paintPoster(demo){
  const tile=node('canvas','demoPoster');tile.width=640;tile.height=360;
  const ctx=tile.getContext('2d');ctx.scale(2,2);
  let sequence=3441;
  const random=()=>((sequence=Math.imul(1664525,sequence)+1013904223|0)>>>0)/4294967296;
  function gradient(x,y,r,stops){
    const fill=ctx.createRadialGradient(x,y,0,x,y,r);
    for(const [i,color] of stops)fill.addColorStop(i,color);
    return fill;
  }
  function ellipse(x,y,w,h,color,angle=0){
    ctx.beginPath();ctx.ellipse(x,y,w,h,angle,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
  }
  function dots(count){
    for(let i=0;i<count;i++)ellipse(random()*320,random()*180,random()*.8+.3,.7,random()>.6?'#fff9d4':'#b4d8ff7f');
  }
  if(demo===orbit){
    ctx.fillStyle=gradient(93,102,228,[[0,'#8145bc'],[.55,'#33306d'],[1,'#090d25']]);ctx.fillRect(0,0,320,180);
    dots(240);
    for(const [x,y,r,tint] of [[40,40,14,'#bd8aee'],[259,35,37,'#64f3df'],[290,154,8,'#f9aa5b']]){
      ellipse(x,y,r,r,gradient(x-r*.52,y-r*.47,1.5*r,[[0,'#fffcc1'],[.3,tint],[.64,'#422565'],[1,'#140d2e']]));
    }
    ctx.translate(161,90);ctx.rotate(-.36);
    function rings(a){
      for(const [r,width,color] of [[141,1,'#fbc69f'],[134,3,'#f8968666'],[126,8,'#ffa081'],[114,10,'#ffcb90'],[105,5,'#fff0b7'],[96,6,'#f9d29780'],[88,1,'#ffa186']]){
        ctx.beginPath();ctx.ellipse(0,0,r,r*.205,0,a,a+Math.PI);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
      }
    }
    rings(Math.PI);
    ctx.save();ellipse(0,0,64,64,'#ffd49a');ctx.clip();
    for(let i=-66;i<81;i+=2+random()*5){
      ctx.strokeStyle=['#fa9767','#ffdca1','#ee786a','#bd485c','#ffb771','#ffedbb'][Math.floor(random()*6)];
      ctx.lineWidth=6+random()*3;ctx.beginPath();ctx.moveTo(-75,i);ctx.bezierCurveTo(-10,i+15,27,i+9+random()*5,75,i);ctx.stroke();
    }
    ellipse(0,0,64,64,gradient(-39,-41,115,[[0,'#ffffdcba'],[.38,'#fffbbe11'],[.65,'#a7254528'],[.9,'#291244eb'],[1,'#ff8c67']]));
    ctx.restore();rings(0);
  }else{
    ctx.fillStyle=gradient(130,26,230,[[0,'#62436d'],[1,'#171935']]);ctx.fillRect(0,0,320,180);
    dots(92);
    const leaves=(x,y,angle,scale)=>{
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);
      for(let i=0;i<6;i++){
        ctx.fillStyle=i%2?'#51d4b2':'#29a19d';
        ctx.beginPath();ctx.moveTo(i*14,0);
        const h=(i%2?1:-1)*(53-i*4);
        ctx.quadraticCurveTo(i*14+10,h,i*14+44,h);
        ctx.quadraticCurveTo(i*14+33,0,i*14,0);ctx.fill();
      }
      ctx.restore();
    };
    leaves(120,120,3.58,.94);leaves(211,117,-.8,1);leaves(140,118,.26,1.3);
    const flower=(x,y,r,a,b)=>{
      ctx.save();ctx.translate(x,y);ctx.scale(r/60,r/60);
      for(let i=0;i<10;i++){
        ctx.rotate(Math.PI*.2);
        const fill=gradient(0,-54,55,[[0,a],[1,b]]);
        ellipse(0,-34,19,34,fill,.15);
        ctx.strokeStyle='#ffffff5c';ctx.lineWidth=1.1;
        for(let j=-1;j<=1;j++){
          ctx.beginPath();ctx.moveTo(0,-10);ctx.quadraticCurveTo(j*10,-34,j*5+3,-56);ctx.stroke();
        }
      }
      ellipse(0,0,17,17,'#ffb42e');
      for(let i=0;i<60;i++){
        const r=random()*17,angle=random()*Math.PI*2;
        ellipse(Math.cos(angle)*r,Math.sin(angle)*r,1.45,1.45,i%2?'#fff3a6':'#e96820');
      }
      ctx.restore();
    };
    flower(82,70,32,'#fff1b6','#ff873e');
    flower(234,75,38,'#cac2ff','#7648db');
    flower(154,92,62,'#ffad82','#ed3054');
    flower(243,132,21,'#fff8bf','#ff9648');
    flower(59,126,20,'#ffa89f','#fe587b');
    flower(197,151,16,'#eeeaff','#b8acf6');
  }
  return tile;
}

function libraryView(){
  const f=modal('Projects','library');
  const posters=new Map();
  const records=[...(connected()?projects:[]),...demos];
  const grid=node('div','projectGrid');
  grid.classList.toggle('showcase',records.length===4&&records.every(isDemo));
  const search=node('input');search.type='search';search.placeholder='Find a project';search.setAttribute('aria-label',search.placeholder);
  const filter=node('div','filter');filter.innerHTML=icon('search');filter.append(search);
  const actions=node('div','libraryTools');
  const add=button(connected()?'New project':'Plan a project','primary',newProject,'add');
  const sort=toolButton('undo','Sort by name',()=>{
    alphabetical=!alphabetical;
    sort.setAttribute('aria-pressed',alphabetical);sort.title=alphabetical?'Sort by recent activity':'Sort by name';
    sort.setAttribute('aria-label',sort.title);
    sort.innerHTML=alphabetical?'A–Z':icon('undo');
    prefs.put('sort',alphabetical?'name':'time');draw();
  });
  let alphabetical=prefs.get('sort')==='name';
  if(alphabetical){sort.innerHTML='A–Z';sort.setAttribute('aria-pressed','true');sort.setAttribute('aria-label',sort.title='Sort by recent activity')}
  if(connected()){
    const archive=toolButton('archive','Archived projects',archivedProjects);archive.id='archiveProjects';
    actions.append(filter,sort,archive);
  }
  else actions.append(node('strong','','Offline examples'));
  actions.append(add);f.append(actions);
  const pinned=new Set(records.filter(p=>prefs.get('pin-'+p.id)==='1').map(p=>p.id));
  let opening=false;
  function draw(){
    const query=search.value.trim().toLowerCase();
    const filtered=records.filter(p=>p.title.toLowerCase().includes(query));
    filtered.sort((a,b)=>Number(pinned.has(b.id))-Number(pinned.has(a.id))||
      (alphabetical?a.title.localeCompare(b.title):(Number(b.modified)||0)-(Number(a.modified)||0)));
    grid.replaceChildren();
    for(const p of filtered){
      const current=p.id===project.id;
      const holder=node('div','projectItem'+(isDemo(p)?'':' editable'));
      const b=button('','projectTile',async()=>{
        if(opening)return;
        opening=true;b.setAttribute('aria-busy','true');
        $('dialog').setAttribute('aria-busy','true');
        for(const control of f.querySelectorAll('button,input'))control.disabled=true;
        try{
          if(!isDemo(p))await load(p.id);
          else if(!current){show(p);mobile(false)}
          if(grid.isConnected)$('dialog').close();
        }catch(e){if(grid.isConnected)$('dialog').close();toast(e.message)}
        finally{opening=false;b.removeAttribute('aria-busy');if(grid.isConnected)$('dialog').removeAttribute('aria-busy')}
      });
      const art=cover(coverOf(p));
      if(p===ink||p===orbit){
        if(!posters.has(p))posters.set(p,paintPoster(p));
        art.append(posters.get(p));
      }
      if(isDemo(p))applyPhotoCover(p,art);
      if(current){
        b.setAttribute('aria-current','true');
        const badge=node('span','current');badge.innerHTML=icon('check');art.append(badge);
      }
      const date=new Date(p.modified);
      const status=isDemo(p)?bestLabel(p)+(connected()?' · Offline':''):p.busy?'Building…':Number.isNaN(date.valueOf())?'Project':date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
      const data=node('span','tileData');
      data.append(node('strong','',p.title),node('small','',status));
      b.title=p.title;b.append(art,data);
      const pin=toolButton('pin',(pinned.has(p.id)?'Unpin ':'Pin ')+p.title,()=>{
        if(pinned.has(p.id))pinned.delete(p.id);else pinned.add(p.id);
        prefs.put('pin-'+p.id,pinned.has(p.id)?'1':'0');
        draw();
        [...grid.querySelectorAll('.pin')].find(el=>el.dataset.pid===p.id)?.focus({preventScroll:true});
      });
      pin.dataset.pid=p.id;pin.classList.add('pin');pin.setAttribute('aria-pressed',pinned.has(p.id));
      holder.append(b,pin);
      if(!isDemo(p)){
        const more=toolButton('more','Settings for '+p.title,()=>editProject(p));
        more.classList.add('projectSettings');
        holder.append(more);
      }
      grid.append(holder);
    }
    if(!grid.childElementCount)grid.append(node('p','missing','No matching projects.'));
  }
  search.oninput=draw;draw();f.append(grid);
  if(connected())search.focus({preventScroll:true});
  else grid.querySelector('.projectTile[aria-current]')?.focus({preventScroll:true});
}

// Highlight matching ranges in place. Preserve the original text and syntax spans.
function attachFind(screen,bar,pre,raw){
  const toolbar=node('div','findBar');
  toolbar.hidden=true;
  const field=node('input');field.type='search';field.placeholder='Find in code';field.setAttribute('aria-label',field.placeholder);
  const match=node('span','count');match.setAttribute('role','status');
  const open=toolButton('search','Find in code (Ctrl+F)',()=>toggle(toolbar.hidden));
  open.id='findSource';
  const up=toolButton('up','Previous match',()=>move(-1));
  const down=toolButton('down','Next match',()=>move(1));
  const done=toolButton('close','Close search',()=>toggle(false));
  toolbar.append(field,match,up,down,done);
  bar.insertBefore(open,bar.querySelector('button'));pre.before(toolbar);
  let pos=-1,ranges=[];
  function toggle(show){
    toolbar.hidden=!show;
    open.setAttribute('aria-expanded',show);
    if(show){field.focus();field.select();search()}
    else{CSS.highlights?.delete('kite-match');pre.focus()}
  }
  function move(delta){
    if(!ranges.length){match.textContent=field.value?'No results':'';return}
    pos=(pos+delta+ranges.length)%ranges.length;
    match.textContent=(pos+1)+' / '+ranges.length+(ranges.length===2500?'+':'');
    const range=ranges[pos];
    if(window.Highlight)CSS.highlights.set('kite-match',new Highlight(range));
    else{window.getSelection().removeAllRanges();window.getSelection().addRange(range)}
    const box=range.getBoundingClientRect(),rect=pre.getBoundingClientRect();
    if(box.top<rect.top||box.bottom>rect.bottom)pre.scrollTop+=box.top-rect.top-rect.height/3;
    if(box.left<rect.left||box.right>rect.right)pre.scrollLeft+=box.left-rect.left-rect.width/4;
  }
  function search(){
    CSS.highlights?.delete('kite-match');
    ranges=[];pos=0;
    if(field.value){
      const find=new RegExp(field.value.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&'),'gi');
      const walker=document.createTreeWalker(pre,NodeFilter.SHOW_TEXT);
      let curr=walker.nextNode(),base=0;
      const advance=offset=>{
        while(curr&&offset>base+curr.length){base+=curr.length;curr=walker.nextNode()}
        if(!curr)throw Error('Source offsets changed.');
        return [curr,offset-base];
      };
      for(const m of raw.matchAll(find)){
        const range=new Range();
        range.setStart(...advance(m.index));range.setEnd(...advance(m.index+m[0].length));
        ranges.push(range);
        if(ranges.length===2500)break;
      }
    }
    up.disabled=down.disabled=!ranges.length;move(0);
  }
  field.oninput=search;
  field.onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();toggle(false)}
    else if(e.key==='Enter'){e.preventDefault();move(e.shiftKey?-1:1)}
  };
  if(prefs.get('wrap')==='on')bar.querySelector('.wrapToggle')?.click();
}
window.addEventListener('keydown',e=>{
  if(inspection?.open||$('dialog').open||e.altKey||e.isComposing)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'&&$('findSource')){
    e.preventDefault();
    const box=document.querySelector('.findBar');
    if(box.hidden)$('findSource').click();
    else{box.querySelector('input').focus();box.querySelector('input').select()}
  }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
    e.preventDefault();choose();
  }
});

// A description goes to the model only after Send. The picture itself is
// attached to the resulting HTML by the preview, outside the chat history.
function placeArtwork(asset){
  const form=modal('Use this picture','placeArt');
  form.append(node('p','','Choose a starting point, then edit your request in chat. Kite will attach the picture when the app runs.'));
  const choices=[
    ['backdrop','Background','Fill the scene behind your app.','Use my project picture as a full-screen background. Keep its proportions and make the foreground easy to read.'],
    ['poster','Title screen','Make a playable opening screen.','Create a title screen for my game with my project picture as the artwork and a Play button that starts the game.'],
    ['object','Game object','Put the picture inside the game.','Use my project picture as a collectible in a game. Animate it when the player picks it up and show the score.']
  ];
  for(const [key,title,hint,prompt] of choices){
    const choose=button('','row',()=>{
      if(asset!==project.images?.[0]){$('dialog').close();toast('The picture changed. Open Art to choose the current one.');return}
      const before=$('prompt').value;
      const draft=choices.reduce((text,choice)=>text.replace(choice[3],''),before).trim();
      const request=[draft,prompt].filter(Boolean).join('\n\n');
      if(request.length>$('prompt').maxLength){
        form.querySelector('p').textContent='Shorten your chat draft first to make room for the picture instructions.';
        return;
      }
      $('dialog').close();
      if(document.body.classList.contains('expanded'))$('expand').click();
      mobile(true);setDraft(request);
    });
    const frame=node('span','placeSample '+key),img=node('img');
    img.alt='';img.src=asset.dataUrl;frame.append(img);
    if(key==='poster')frame.insertAdjacentHTML('beforeend',icon('play'));
    const description=node('span','placeCopy');
    description.append(node('strong','',title),node('small','',hint));
    choose.append(frame,description);choose.insertAdjacentHTML('beforeend',icon('next'));form.append(choose);
  }
}
// Zoom stays local to the Art pane. Saving still uses the original unscaled data.
function artworkViewer(screen,asset){
  const stage=node('div','artwork');
  const img=node('img');img.alt=asset.name;img.draggable=false;
  const controls=node('div','zoomTools');
  const count=node('span','', 'Fit');
  let scale=null,drag;
  const clamp=x=>Math.min(8,Math.max(0.05,x));
  const current=()=>img.clientWidth/Math.max(1,img.naturalWidth);
  const render=value=>{
    const cx=(stage.scrollLeft+stage.clientWidth/2)/Math.max(img.clientWidth,stage.clientWidth);
    const cy=(stage.scrollTop+stage.clientHeight/2)/Math.max(img.clientHeight,stage.clientHeight);
    scale=value===null?null:clamp(value);
    const fixed=scale!==null;
    count.textContent=fixed?Math.round(100*scale)+'%':'Fit';
    img.style.width=fixed?img.naturalWidth*scale+'px':'';
    stage.classList.toggle('zoomed',fixed);
    stage.scrollLeft=cx*stage.scrollWidth-stage.clientWidth/2;
    stage.scrollTop=cy*stage.scrollHeight-stage.clientHeight/2;
  };
  const minus=toolButton('minus','Zoom out',()=>render(current()/1.3));
  const plus=toolButton('add','Zoom in',()=>render(current()*1.3));
  const reset=toolButton('fit','Fit artwork',()=>render(null));
  const actual=button('1:1','bare',()=>render(1));
  actual.title='Actual pixels';
  img.ondblclick=()=>render(scale===null?1:null);
  stage.onpointerdown=e=>{
    if(scale===null||e.button!==0)return;
    stage.setPointerCapture(e.pointerId);
    drag={x:e.clientX+stage.scrollLeft,y:e.clientY+stage.scrollTop};
  };
  stage.onpointermove=e=>{
    if(!drag||!stage.hasPointerCapture(e.pointerId))return;
    stage.scrollLeft=drag.x-e.clientX;stage.scrollTop=drag.y-e.clientY;
  };
  stage.onlostpointercapture=()=>drag=null;
  stage.onwheel=e=>{
    if(!e.ctrlKey)return;
    e.preventDefault();render(current()*(e.deltaY>0?1/1.15:1.15));
  };
  img.onload=()=>render(null);
  img.onerror=()=>{stage.replaceChildren(node('p','empty','Couldn’t display this image.'));controls.hidden=true};
  img.src=asset.dataUrl;
  stage.append(img);controls.append(minus,count,plus,actual,reset);
  if(screen===$('screen')&&!isTest&&!project.busy&&connected()){
    const use=button('Use in app','primary',()=>placeArtwork(asset),'add');
    use.id='useImage';controls.append(use);
  }
  screen.append(stage,controls);
}
start();
