'use strict';
const $=id=>document.getElementById(id);
const paths={
  guide:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 17v-6m0-4v.3',
  sound:'M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8M19 4a11 11 0 0 1 0 16',
  camera:'M4 7h3l2-3h6l2 3h3q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  edit:'M4 16 16 4a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1zM14 6l4 4',
  more:'M5 12h.1M12 12h.1M19 12h.1',
  archive:'M4 8v12h16V8M3 4h18v4H3zM10 12h4',
  rotate:'M4 10 10 4a2 2 0 0 1 3 0l7 7a2 2 0 0 1 0 3l-6 6a2 2 0 0 1-3 0l-7-7a2 2 0 0 1 0-3Zm13-8h5v5M7 22H2v-5',
  up:'m6 15 6-6 6 6', minus:'M5 12h14', pin:'m14 3 7 7-4 1-4 4-1 5-8-8 5-1 4-4ZM8 16l-5 5',
  fit:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M8 8h8v8H8z',
  undo:'M3 12a9 9 0 1 0 3-6L3 9M3 4v5h5M12 7v5l4 2',
  palette:'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 2-3c-1-2 0-4 2-4h1c6 0 3-11-6-11zM7 10h.1M11 7h.1M16 8h.1M7 15h.1',
  window:'M3 4h18v16H3zM3 9h18M8 9v11',
  pause:'M8 5v14M16 5v14', play:'M6 4v16l14-8Z',
  library:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zm11 0h7v6h-7z',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  preview:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2Zm6 5 5 3-5 3Z',
  wrap:'M3 6h17M3 11h14a4 4 0 0 1 0 8h-5m3-3-3 3 3 3M3 16h3',
  phone:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2Zm4 17h2',
  moon:'M20.9 13A9 9 0 1 1 11 3a7 7 0 0 0 9.9 10Z',
  copy:'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2Zm5-4q0-1-2-1H5q-2 0-2 2v9q0 2 2 2',
  next:'M4 12h16m-6-6 6 6-6 6', clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l3 2',
  image:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l6-6 5 5 3-3 4 4M15 8h.1',
  model:'m12 2 9 5-9 5-9-5Zm-9 10 9 5 9-5M3 17l9 5 9-5',
  cube:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10',
  check:'m4 12 5 5 11-11', scarf:'M4 6q8-5 16 0v5q-8 5-16 0ZM7 13v8h5v-7m1 0 3 6 4-2-3-6',
  down:'m6 9 6 6 6-6',add:'M4 12h16M12 4v16',link:'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  chat:'M8 4h8a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5H9l-6 3V9a5 5 0 0 1 5-5ZM8 10h8M8 14h4',
  folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  arrow:'M12 20V4m-7 7 7-7 7 7',screen:'M3 5h18v12H3zM12 17v3m-4 0h8',code:'m6 7-5 5 5 5m12-10 5 5-5 5M14 3l-4 18',
  restart:'M3 6v5h5M3 11a9 9 0 1 1 2 7',download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  shrink:'M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5',close:'M6 6l12 12M6 18 18 6',stop:'M6 6h12v12H6z',
  star:'m12 2 2.6 7L22 12l-7.4 2.7L12 22l-2.6-7.3L2 12l7.4-3Z',
  sun:'M12 6a6 6 0 1 0 .1 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  game:'M7 6h10c4 0 6 14 3 14-2 0-4-4-6-4h-4c-2 0-4 4-6 4C1 20 3 6 7 6ZM6 11h4m-2-2v4m7-1h.1M18 10h.1'
};
const icon=name=>'<i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg></i>';
for (const node of document.querySelectorAll('[data-icon]')) node.outerHTML=icon(node.dataset.icon);
const node=(type,cls,text)=>{
  const item=document.createElement(type);
  if(cls)item.className=cls;
  if(text)item.textContent=text;
  return item;
};
const button=(label,style,action,symbol)=>{
  const b=node('button',style,label); b.type='button';b.onclick=action;
  if(symbol)b.insertAdjacentHTML('afterbegin',icon(symbol));
  return b;
};
function theme(light){
  document.documentElement.dataset.theme=light?'light':'dark';
  $('theme').innerHTML=icon(light?'moon':'sun');
  $('theme').title=light?'Use dark theme':'Use light theme';
  $('theme').setAttribute('aria-label',$('theme').title);
}
try{theme(localStorage.getItem('kite-theme')==='light')}catch{theme(false)}
$('theme').onclick=()=>{
  theme(document.documentElement.dataset.theme!=='light');
  try{localStorage.setItem('kite-theme',document.documentElement.dataset.theme)}catch{}
};
const vault={
  title:'Cinder Vault',id:'vault',html:'',busy:false,images:[],
  messages:[
    {role:'user',text:'Build a first-person arena shooter in 3D with two weapons and a boss.'},
    {role:'assistant',text:'Choose **Enter vault**. Beat each wave, then walk through the blue gate.\n\nMove with **WASD**, aim with the mouse and click to fire. Press **Q** to switch guns. Dash into a fireball with **Shift** to send it back.\n\nOn touch, move on the left and aim on the right. Hold **Fire** to shoot.'}
  ],
  options:[
    ['assist','Aim help','aim help|aim assist|auto.?aim|assist|help (me )?aim','Helps shots connect when your aim is close.'],
    ['lightJump','Low gravity','gravity|jump higher|higher jumps?|moon jumps?','Jump higher and stay in the air longer.'],
    ['overdrive','Overdrive','over.?drive|power up','Run faster, fire faster and deal more damage.']
  ]
};
const sample={
  title:'Starcatcher',id:'sample',messages:[
    {role:'user',text:'Make a pixel platformer where a fox jumps across ruins and battles a giant machine.'},
    {role:'assistant',text:'Press **Play** for Stormbreak. Cross the ruins to face the Sun Engine.\n\nMove with ← →. Tap **Space** twice to jump higher. Press **X** to dash through enemies. On touch, use Jump and Dash.'}
  ],html:'',busy:false,images:[]
};
const ink={
  id:'ink',title:'Ink Garden',html:'',busy:false,images:[],
  messages:[
    {role:'user',text:'Make a painting game where I can defend a golden koi with my brush.'},
    {role:'assistant',text:'Choose **Play Ink Tide**. Swipe through the shadow fish before they reach your golden koi. Paint a line in their path to block an attack.\n\nFor a quieter game, draw something and choose **Fly** to turn it into butterfly wings.'}
  ],
  options:[
    ['symmetry','Symmetry','symmetry|mirror|reflect'],
    ['paper','Paper','paper|texture'],
    ['neon','Neon','neon|glow']
  ]
};
const orbit={
  id:'orbit',title:'Orbit Garden',html:'',busy:false,images:[],
  messages:[
    {role:'user',text:'Build a tiny solar system I can turn around in 3D.'},
    {role:'assistant',text:'Try **Whale rescue**. Steer through the glowing pearls to bring three baby whales home.\n\nOr choose **Fly** and tap all six worlds to unlock Ring run. You can steer with the W, A, S and D keys too.'}
  ],
  options:[
    ['rings','Rings','ring'],
    ['comets','Comets','comet'],
    ['binary','Twin suns','binary|twin|two suns|second sun']
  ]
};
function showcase(id,title,request,help,options,record){
  return {id,title,html:'',images:[],busy:false,options,help,record,
    messages:[{role:'user',text:request},{role:'assistant',text:help}]};
}
const ridge=showcase('ridge','Sunset Ridge','Build a 3D coastal racing game where drifting gives me a speed boost.',
  'Choose **Start race**. The car accelerates for you. Steer with the arrows or A and D.\n\nHold **Space** as you turn. Let go for a boost. Use the on-screen controls on touch. Press V to switch views. Try a time trial to race your ghost.',[
  ['autoDrive','Auto gas','auto gas|auto drive|auto throttle','Keep moving without holding the gas pedal.'],
  ['nightRace','Night race','night|after dark','Race the coast after dark.'],
  ['turbo','Turbo','turbo|stronger boost','Get a bigger speed boost after a drift.']
],['lapMs',86400000,'Best lap']);
const wreck=showcase('wreck','Breakwater','Make a harbor where I can knock towers down and build my own.',
  'Aim at a tower and tap to fire. Knock the gold bells into the water. Try hitting a low support first.\n\nIn free play, use **Grab** to move blocks, **Blast** to set a charge and **Build** to add crates.',[
  ['slowMo','Slow motion','slow|slow motion','Watch the collapse one impact at a time.'],
  ['heavyShot','Heavy shot','heav(y|ier)|bigger cannon','Fire a larger, heavier cannonball.'],
  ['night','Moonlight','moon|night','Light up the harbor after dark.']
],['stage',3,'Cleared']);
const ember=showcase('ember','Ember Hollow','Make a top-down dungeon game with a different magic weapon each run.',
  'Move with **WASD**, the arrows or a drag. Your hero aims and fires automatically. Tap **Dash** or press Space to dodge.\n\nPick one reward after each room. The Hollow Owl guards the fifth room.',[
  ['companion','Spirit friend','spirit|friend|companion','A little spirit helps you attack.'],
  ['rapid','Rapid fire','rapid|faster fire','Shoot more often.'],
  ['ward','Shield','ward|shield','Block a hit every few seconds.']
],['score',999999,'Best']);
const signal=showcase('signal','Dead Signal','Build a spooky first-person maze inside a flooded station.',
  'Choose **Go below**. The receiver points toward the next fuse and then the lift. Move with WASD and turn with the arrows or a drag.\n\nUse **Pulse** or Space to stun the diver. Open the map with M. Try Quiet watch to explore without a chase.',[
  ['nightVision','Night vision','night vision|brighten','See farther down dark corridors.'],
  ['chart','Show map','map|chart','See the station and your escape route.'],
  ['quietWatch','Quiet watch','quiet|peaceful|no chase','Explore without the diver chasing you.']
],['ms',86400000,'Escape']);
const farm=showcase('farm','Clover Cove','Create a tiny island farm I can decorate and grow over time.',
  'Tap a ripe crop to harvest it. Choose seeds, then tap an empty plot to plant them. Tap growing crops to water them.\n\nFill three **boat orders** to restore the lighthouse. Spend your coins in the shop to decorate your island.',[
  ['quickGrow','Fast crops','fast|quicker|quick grow','Grow crops three times faster.'],
  ['sunset','Sunset','sunset|evening','Turn the sky peach and purple.'],
  ['fireflies','Fireflies','fireflies|firefly','Tiny lights drift over the fields.']
]);
const demos=[vault,ridge,signal,sample,ember,wreck,ink,farm,orbit];
// The guide links each mechanic to a real, searchable function in the source.
function explain(item,engine,genre,how,mechanic,find,prompt){
  item.lesson={engine,genre,how,mechanic,find,prompt};
}
explain(vault,'Three.js','3D shooter',
  'Three.js draws solid 3D objects with WebGL. The camera sits at eye level, so looking up reveals the arches and you can jump onto balconies. JavaScript handles movement, combat and enemy behavior.',
  'How a dash sends a fireball back','function parry(',
  'Make a first-person Three.js adventure inside a floating castle. Give me a dash that reflects magic and a boss guarding the exit.');
explain(ridge,'Babylon.js','3D racing',
  'Babylon.js is a 3D engine. The road, cars and scenery are meshes, shapes made of little triangles. A camera follows your car. JavaScript decides when the tires slide and when a drift earns a boost.',
  'How steering and drifting work','function stepRace(',
  'Make a 3D snow race with Babylon.js. Put the track on a frozen lake at sunset. Let me drift around snowy bends and race a rival.');
explain(signal,'ROT.js','First-person maze',
  'The station starts as a flat grid. JavaScript sends out imaginary rays and draws a taller slice for each closer wall. That trick, called raycasting, creates a first-person view on a 2D canvas. ROT.js finds routes around walls for the diver and your receiver.',
  'How the diver finds a route','function route(',
  'Build a first-person raycast mystery in an old library. Use ROT.js for navigation and Canvas 2D to draw it. Find three lost books while avoiding a moving shadow.');
explain(sample,'Canvas 2D','Pixel platformer',
  'JavaScript redraws the fox and the landscape on an HTML canvas, one frame at a time. The background moves more slowly than the foreground to create depth. The game itself handles jumping, gravity and landing on moving platforms.',
  'How the ruins and fox are drawn','function drawTrail(',
  'Make a JavaScript and Canvas 2D platformer about a rabbit with a double jump and a dash. Add moving rooftops and layered pixel-art scenery.');
explain(ember,'Phaser','Dungeon crawler',
  'Phaser is a 2D game engine. It runs the game loop and displays the scene. JavaScript chooses weapons and rewards, moves enemies and checks hits. The same rooms play differently each time.',
  'How your weapon fires','function cast(',
  'Use Phaser 3 to make a top-down forest adventure. Pick a random weapon at the start, then offer two upgrades after each room.');
explain(wreck,'Matter.js','Demolition',
  'Matter.js calculates how heavy objects fall, spin and collide. A 2D canvas draws the result. The tower can collapse differently every time because the blocks really push against each other.',
  'How a cannonball launches','function fire(',
  'Make a bridge-building sandbox with Matter.js and Canvas 2D. Let me place beams and then send a cart across to see if the bridge holds.');
explain(ink,'Canvas 2D','Drawing and defense',
  'JavaScript turns your finger or pen movement into curved brush strokes on a 2D canvas. In Ink Tide it also checks whether a stroke crosses a fish or closes around the koi. The same drawing tools can be game controls.',
  'How a brush stroke blocks attacks','function sweepInk(',
  'Build a Canvas 2D game where I draw wind trails to steer a paper kite through clouds. Let me save my drawings.');
explain(farm,'SVG.js','Farming',
  'SVG.js builds a picture out of individual vector shapes. Tap a plot and JavaScript updates just that part of the picture. The art stays sharp as it scales. You can also use this approach for interactive maps and room planners.',
  'How planting and harvesting work','function use(',
  'Use SVG.js to make an interactive seaside village. Let me collect shells, arrange houses and grow a flower garden. Draw the buildings with vector shapes.');
explain(orbit,'Three.js + Canvas','Space flight',
  'Three.js draws planets and rings in 3D. Canvas 2D paints planet textures, distant stars and flight markers. Combining them keeps labels readable while the camera moves through space.',
  'How a whale rescue begins','function startRescue(',
  'Use Three.js and Canvas 2D to build a space flight game. Fly between colorful planets and help a stranded explorer get home.');
const isDemo=p=>demos.includes(p);
let project=vault,projects=[],codeView=false,artView=false,timer,toastTimer,host='',token='',isTest=false,linkDown=false,latest=0;
let preset='';
const engines={three:'Three.js',babylon:'Babylon.js',matter:'Matter.js',phaser:'Phaser',svg:'SVG.js',rot:'ROT.js'};
const bundles=new Map();
async function loadEngine(key){
  try{
    const [code,license]=await Promise.all(['.min.js','-license.txt'].map(async suffix=>{
      const r=await fetch(key+suffix);
      if(!r.ok)throw Error();
      return r.text();
    }));
    // Including the notice also keeps standalone HTML exports self-contained.
    bundles.set(key,'/* '+license.replace(/\*\//g,'* /')+' */\n'+code);
  }catch{/* Report a missing file only if that engine is used. */}
}
function engineKey(html){
  const marker=/<!--\s*kite:(three|babylon|matter|phaser|svg|rot)\s*-->/i.exec(html);
  return marker?marker[1].toLowerCase():/\bTHREE\./.test(html)?'three':null;
}
// Bind artwork only inside the sandboxed preview or exported HTML. Keep the
// actual project source small enough for OpenCode to read on future turns.
function localPage(html,artwork=project.images?.[0]){
  let code=html.replace(/^\s*<!doctype html>/i,'');
  if(html.includes('KITE_ART')){
    const uri=artwork?.dataUrl;
    const safe=typeof uri==='string'&&uri.length<=4300000&&/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(uri);
    code='<script>window.KITE_ART='+JSON.stringify(safe?uri:null)+';<\/script>'+code;
  }
  const key=engineKey(html);
  if(key){
    if(!bundles.has(key))throw Error('This package is missing its local '+engines[key]+' library.');
    code='<script>'+bundles.get(key).replace(/<\/script/gi,'<\\/script')+'\n<\/script>'+code;
  }
  return '<!DOCTYPE html><meta charset="utf-8">'+protection+code;
}
const connected=()=>Boolean(host&&token);
const toast=(text,context='')=>{
  clearTimeout(toastTimer);
  if($('toast').dataset)$('toast').dataset.context=context;
  $('toast').textContent=text;$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,context==='sketch'?2600:4500);
};
const deviceKey=()=>preset?'kite-paired:'+preset:'kite-manual';
function saved(){
  if(window.KitePages)return null;
  try{
    let data=JSON.parse(localStorage.getItem(deviceKey()));
    if(!data&&preset){
      const old=JSON.parse(localStorage.getItem('kite-device'));
      if(old?.host===preset&&/^[\w-]{43}$/.test(old.token)){
        data=old;
        localStorage.setItem(deviceKey(),JSON.stringify(old));
        localStorage.removeItem('kite-device');
      }
    }
    if(data&&(!preset||preset===data.host)&&/^[\w-]{43}$/.test(data.token)&&originOf(data.host)===data.host)return data;
  }catch{}
  return null;
}
const saveDevice=val=>{
  if(window.KitePages)return;
  try{if(val)localStorage.setItem(deviceKey(),JSON.stringify(val));else localStorage.removeItem(deviceKey())}catch{}
};
function originOf(url){
  let u;
  try{u=new URL(url.trim())}catch{throw Error('Paste the full host address, including https:// or http://127.0.0.1 and its port.')}
  if(u.username || u.password || u.pathname!=='/' || u.search || u.hash ||
    !(u.protocol==='https:' || (u.protocol==='http:' && u.hostname==='127.0.0.1')))throw Error('Use a private HTTPS address, or http://127.0.0.1 for local tests.');
  return u.origin;
}
async function api(path,body,base=host,auth=token){
  let res,data;
  const timeout=/^projects\/[^/]+(?:\/versions\/[^/]+)?$/.test(path)||path==='remix'?60000:12000;
  try {
    res=await fetch(base+'/api/'+path,{method:body?'POST':'GET',headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(timeout),credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
    data=await res.json();
  }catch{
    if(window.KitePages&&path==='pair')throw Error('Check the address and make sure an updated Kite Host is running with remote access on.');
    throw Error('Can’t reach the host. Check the private connection and make sure the host is awake.')
  }
  if(auth&&path!=='disconnect'&&(auth!==token||base!==host))throw Error('The connection changed. Reopen the project.');
  if(res.status===401 && auth&&auth===token)forget();
  if(!res.ok)throw Object.assign(Error(data?.error||'The host could not finish that request.'),{status:res.status});
  return data;
}
const drafts=new Map();
function forget(){
  window.KitePages?.transientCovers.clear();
  resetLocalWork();
  window.KiteIdeas?.forget();
  drafts.clear();$('prompt').value='';
  latest++;clearTimeout(timer);token='';host='';isTest=false;linkDown=false;projects=[];saveDevice(null);show(vault);
}
function modal(title,kind=''){
  const form=$('dialogForm');form.replaceChildren();form.onsubmit=e=>e.preventDefault();
  form.onkeydown=null;
  $('dialog').className=kind;
  $('dialogTitle').textContent=title;
  $('dialog').removeAttribute('aria-busy');
  if(!$('dialog').open)$('dialog').showModal();
  $('dialog').scrollTop=0;
  return form;
}
function field(form,label,placeholder,value,limit){
  const l=node('label','',label), f=node('input');
  f.required=true; f.autocomplete='off'; f.spellcheck=false; f.maxLength=limit; f.placeholder=placeholder;f.value=value||'';
  l.append(f);form.append(l);return f;
}
function submit(form,label,doWork){
  const err=node('p','error'),go=node('button','primary',label);
  err.setAttribute('role','alert');
  go.insertAdjacentHTML('beforeend',icon('next'));
  form.append(err,go);
  form.onsubmit=async e=>{
    e.preventDefault();if(go.disabled)return;
    go.disabled=true;go.setAttribute('aria-busy','true');err.textContent='';
    const original=form.onsubmit;
    for(const b of form.querySelectorAll('input,button'))b.disabled=true;
    $('dialog').setAttribute('aria-busy','true');
    try{await doWork()}catch(ex){err.textContent=ex.message}
    finally{
      if(form.onsubmit===original){
        for(const b of form.querySelectorAll('input,button'))b.disabled=false;
        $('dialog').removeAttribute('aria-busy');
        go.removeAttribute('aria-busy');
      }
    }
  };
}
for(let i=0;i<22;i++){
  const fly=node('span');
  fly.style.left=((i*17)%54)+'%';
  fly.style.bottom=((i*43)%35)+'%';
  fly.style.animationDelay=(-i*.71)+'s';
  fly.style.animationDuration=(5+i%6)+'s';
  $('fireflies').append(fly);
}
function pair(){
  const browser=window.KitePages;
  if(browser&&!browser.canPair())return;
  if(connected()){
    const form=modal('Host connection');
    form.append(node('p','',preset?'Paired with Kite Studio':host),node('p','',isTest?'The demo uses example replies. No API calls are made.':'This device can access one shared workspace. The host controls model usage.'));
    if(browser)form.append(node('p','','Pairing lasts for this tab only, up to eight hours or until the host restarts.'));
    form.append(button('Refresh projects','row',async()=>{try{await loadProjects();linkDown=false;choose()}catch(e){$('dialog').close();toast(e.message)}},'restart'));
    form.append(button('Disconnect this device','outlined danger',async()=>{
      const oldHost=host,oldToken=token;forget();$('dialog').close();
      try{await api('disconnect',{},oldHost,oldToken)}catch{toast('Disconnected here. Use Disconnect all in Kite Host to revoke all devices.')}
    }));
    return;
  }
  const f=modal('Pair your device','connect');
  drawScenes($('sceneDock'));
  f.append(node('p','',browser?'In Kite Host, choose Copy host address. Paste it here, then enter the one-time code.':preset?'Enter the one-time code from Kite Host to open your workspace.':'Enter the address and one-time code from the host PC.'));
  const addr=preset?{value:preset}:field(f,'Host address','https://your-host.example',browser||location.hostname==='studio.kite.example'?'':location.origin,250);
  if(browser){addr.inputMode='url';addr.autocapitalize='none'}
  const code=field(f,'Pairing code','XXXX-XXXX-XXXX-XXXX','',48);
  code.parentElement.className='codeField';
  const expires=node('span','expires','Valid for 10 minutes');
  expires.insertAdjacentHTML('afterbegin',icon('clock'));
  code.before(expires);
  code.className='pairing';code.setAttribute('autocapitalize','characters');
  code.setAttribute('aria-label','Pairing code');
  code.addEventListener('input',()=>{
    const pos=code.selectionStart;
    const count=code.value.slice(0,pos).replace(/[\s-]/g,'').length;
    const value=code.value.toUpperCase().replace(/[\s-]/g,'');
    code.parentElement.dataset.done=/^[0-9A-F]{16}$/.test(value);
    if(/^[0-9A-F]{0,16}$/.test(value)){
      code.value=value.match(/.{1,4}/g)?.join('-')||'';
      const next=count+Math.max(0,Math.floor((count-1)/4));
      code.setSelectionRange(next,next);
    }
  });
  if(browser)f.append(node('p','tabNote','Use only an address you trust. Pairing ends on reload or after eight hours.'));
  submit(f,'Connect',async()=>{
    const base=browser?browser.address(addr.value):originOf(addr.value);
    const normalized=code.value.toUpperCase().replace(/[\s-]/g,'');
    if(!/^[0-9A-F]{16}$/.test(normalized))throw Error('Use all 16 characters from Kite Host. The code uses 0–9 and A–F.');
    const data=await api('pair',{code:normalized.match(/.{4}/g).join('-')},base,'');
    if(!/^[\w-]{43}$/.test(data.token))throw Error('Invalid host reply.');
    if(browser){addr.value='';code.value=''}
    host=base;token=data.token;isTest=!!data.test;saveDevice({host,token,isTest});
    $('dialog').close();paint();
    try{await loadProjects();if(projects.length&&!window.KiteIdeas?.hasPlan())choose();else newProject()}catch(e){toast(e.message)}
  });
  f.append(node('div','or','or'),button('Explore demos','bare explore',browser?browser.welcome:choose,'game'));
  (addr.value?code:addr).focus({preventScroll:true});
}
async function loadProjects(){
  const current=token,data=await api('projects');
  if(current!==token)throw Error('The connection changed. Open Projects to refresh.');
  window.KiteIdeas?.policy(data.reasoning);
  remixAvailable=data.canRemix===true;
  projects=data.projects;
}
// Cover choices and starter prompts live on the client. Only Send starts a build.
const starters=[
  {title:'Pixel game',name:'Firefly Valley',icon:'game',prompt:'Make a pixel art game where a tiny dragon collects fireflies in a forest.'},
  {title:'3D world',name:'Sky Islands',icon:'cube',prompt:'Use Three.js to make a floating island with trees and clouds that I can rotate.'},
  {title:'Drawing app',name:'Color Studio',icon:'image',prompt:'Make a drawing app with brushes, a color palette and an undo button.'},
  {title:'C++ game',name:'Arcade Rally',icon:'code',prompt:'Create a native C++17 Windows game with a paddle and a bouncing ball. Use Win32 and GDI and keep score.'}
];
const demoStarters=[
  {title:'Sunset sky',icon:'sun',prompt:'Give the game a sunset sky.'},
  {title:'More stars',icon:'star',prompt:'Add more falling stars.'},
  {title:'Add a scarf',icon:'scarf',prompt:'Give the fox a scarf.'}
];
function coverOf(p){
  if(p===vault)return 'vault';
  if(p===sample)return 0;
  if(p===orbit)return 1;
  if(p===ink)return 2;
  if(isDemo(p))return p.id;
  try{
    const key=window.KitePages?window.KitePages.transientCovers.get(p.id):localStorage.getItem('kite-cover-'+p.id);
    if(key&&/^[0-3]$/.test(key))return key;
  }catch{}
  if(/c\+\+|native|arcade/i.test(p.title))return 3;
  if(/3d|three|space|world|island/i.test(p.title))return 1;
  if(/art|paint|draw|color|picture/i.test(p.title))return 2;
  if(/game|pixel|fox|dragon/i.test(p.title))return 0;
  return p.id.charCodeAt(0)%4;
}
function cover(key){
  const tile=node('span','cover');tile.dataset.cover=key;tile.setAttribute('aria-hidden','true');
  return tile;
}
function setDraft(prompt){
  if(prompt.length>5000){toast('Shorten your message to make room. The limit is 5,000 characters.');return}
  $('prompt').value=prompt;resizePrompt();$('prompt').focus();
  $('prompt').oninput?.();
}
function paletteOptions(){
  const tray=node('div','palettes');
  tray.append(node('span','', 'Add a color palette'));
  tray.dataset.palette='';
  const palettes=[
    ['Afterglow','#6649aa','#fa8580','#ffd897'],
    ['Sea glass','#183c68','#39bdc2','#adf6de'],
    ['Arcade','#241547','#9944ff','#fc5eae']
  ];
  for(const [name,...colors] of palettes){
    const line='Use a '+name+' color palette ('+colors.join(', ')+').';
    const b=button('','row',()=>{
      let draft=$('prompt').value;
      const before=tray.dataset.palette;
      if(before)draft=draft.split('\n').filter(part=>part!==before).join('\n');
      const selected=before===line?'':line;
      const next=[draft,selected].filter(Boolean).join('\n');
      if(next.length>5000)return setDraft(next);
      tray.dataset.palette=selected;
      for(const row of tray.querySelectorAll('button'))row.setAttribute('aria-pressed',selected===line&&b===row);
      setDraft(next);
    });
    b.setAttribute('aria-pressed','false');
    const swatches=node('span','swatches');
    for(const color of colors){
      const sample=node('span');sample.style.backgroundColor=color;swatches.append(sample);
    }
    b.append(swatches,node('span','',name));b.insertAdjacentHTML('beforeend',icon('add'));
    tray.append(b);
  }
  $('prompt').oninput=()=>{
    if(tray.dataset.palette&&!$('prompt').value.split('\n').includes(tray.dataset.palette)){
      tray.dataset.palette='';
      for(const row of tray.querySelectorAll('button'))row.setAttribute('aria-pressed','false');
    }
  };
  return tray;
}
function starterTray(onSelect){
  const cards=node('div','starterTray');
  starters.forEach(({title},i)=>{
    const card=button('','starter',()=>onSelect(i,card));
    card.append(cover(i),node('strong','',title));
    cards.append(card);
  });
  return cards;
}
function newProject(){
  if(!connected())return window.KiteIdeas?window.KiteIdeas.open():pair();
  const f=modal('New project','create');
  let selected=-1;
  const title=field(f,'Project name','My new idea','',56);
  const plan=window.KiteIdeas?.hasPlan();
  let usePlan=!!plan;
  if(!isTest){
    const resume=button('Use my draft','row',()=>{
      usePlan=!usePlan;selected=-1;
      for(const b of tray.children)b.setAttribute('aria-pressed','false');
      resume.setAttribute('aria-pressed',usePlan);
      hint.textContent=usePlan?plan:'Start with a blank message or choose an idea.';
    },'edit');
    if(plan){resume.setAttribute('aria-pressed','true');f.append(resume)}
    f.append(node('p','trayLabel','Start blank or choose an idea'));
    const hint=node('p','hint',plan||'You can edit the idea before sending it. Creating a project uses no credits.');
    const tray=starterTray((i,card)=>{
      const wasPreset=title.value===starters[selected]?.name;
      selected=selected===i?-1:i;
      usePlan=false;resume.setAttribute('aria-pressed','false');
      hint.textContent=selected<0?'Describe your own idea after you create the project.':window.KiteIdeas.starterHelp[i];
      for(const b of tray.children)b.setAttribute('aria-pressed',b===card&&selected===i);
      if(!title.value||wasPreset)title.value=starters[selected]?.name||'';
      title.focus();title.select();
    });
    f.append(tray);
    for(const b of tray.children)b.setAttribute('aria-pressed','false');
    f.append(hint);
  }
  submit(f,'Create project',async()=>{
    const choice=selected,fromPlan=usePlan;
    const data=await api('projects',{title:title.value});
    if(choice>=0)try{
      if(window.KitePages)window.KitePages.transientCovers.set(data.id,String(choice));
      else localStorage.setItem('kite-cover-'+data.id,choice);
    }catch{}
    projects.unshift(data);$('dialog').close();show(data);mobile(true);
    setDraft(fromPlan?plan:starters[choice]?.prompt||'');
    if(fromPlan)window.KiteIdeas.usedPlan();
  });
  title.focus();
}
function choose(){libraryView()}
async function load(id){
  const seq=++latest;
  clearTimeout(timer);
  try{
    const next=await api('projects/'+id);
    if(seq===latest)show(next);
  }catch(e){
    if(seq!==latest)return;
    if([404,409].includes(e.status)){
      projects=projects.filter(p=>p.id!==id);
      if(project.id===id)show(vault);
    }
    if(project.busy)poll(project.id);
    throw e;
  }
}
function show(next){
  window.KitePages?.view(next);
  if(next!==project&&$('toast').dataset?.context==='sketch')$('toast').hidden=true;
  const keepPreview=project.id===next.id&&!!next.html&&project.html===next.html&&
    (!next.html.includes('KITE_ART')||project.images?.[0]?.dataUrl===next.images?.[0]?.dataUrl);
  if(project.id!==next.id){endInspection();window.KiteIdeas?.reset()}
  if(!project.busy){
    if($('prompt').value)drafts.set(project.id,$('prompt').value);
    else drafts.delete(project.id);
  }
  if(!isDemo(next)){
    const known=projects.find(p=>p.id===next.id);
    if(known)Object.assign(known,{title:next.title,busy:next.busy,modified:next.modified,revision:next.revision});
  }
  clearTimeout(timer);latest++;project=next;artView=!!next.images?.length&&(next.artMode||(!next.html&&!next.cpp));codeView=!!next.cpp&&!artView;linkDown=false;$('prompt').value=next.busy?'':drafts.get(next.id)||'';
  paint();preview(!isDemo(next)&&!keepPreview);if(next.busy)poll(next.id);
}
function poll(id){
  clearTimeout(timer);
  const seq=latest;
  timer=setTimeout(async()=>{
    if(seq!==latest||project.id!==id)return;
    try{
      const s=await api('projects/'+id+'/status');
      if(seq!==latest||project.id!==id)return;
      linkDown=false;
      if(!s.busy||s.buildId!==project.buildId){
        try{await load(id)}catch(e){
          if(project.id===id&&project.busy){linkDown=true;updateStatus()}
          else if(!connected()||isDemo(project))toast(e.message);
        }
        return;
      }
      project.status=s.status;updateStatus();poll(id);
    }catch(e){
      if(seq!==latest||project.id!==id)return;
      if([404,409].includes(e.status)){
        projects=projects.filter(p=>p.id!==id);
        show(vault);toast(e.message);return;
      }
      linkDown=true;project.status='Waiting for the host to reconnect…';updateStatus();poll(id);
    }
  },linkDown?5000:1250);
}
// Keep a short, local activity trail for the current build. These are the
// host's actual status updates, with times measured from the first one seen.
let activeBuild;
function buildProgress(){
  const info=node('details','buildLog');
  const summary=node('summary','progress');
  const task=node('span','task');
  task.setAttribute('aria-live','polite');
  summary.append(task,node('time'));
  summary.insertAdjacentHTML('beforeend',icon('down'));
  info.append(summary,node('ol'));
  info.addEventListener('toggle',()=>{
    if(info.open)info.scrollIntoView({block:'nearest'});
  });
  return info;
}
function updateStatus(){
  const demo=isDemo(project);
  $('status').textContent=!connected()?'Offline demo':linkDown?'Reconnecting':demo?'Demo · paired':isTest?'Demo host':'Connected';
  $('status').classList.toggle('online',connected()&&!linkDown);
  const log=$('messages').querySelector('.buildLog');
  if(!log||!project.busy){activeBuild=null;return}
  const task=log.querySelector('.task'),time=log.querySelector('time'),steps=log.querySelector('ol');
  if(!activeBuild||activeBuild.id!==project.id||activeBuild.job!==project.buildId){
    activeBuild={id:project.id,job:project.buildId,start:performance.now(),events:[]};
  }
  const {start,events}=activeBuild,elapsed=Math.floor((performance.now()-start)/1000);
  const stamp=Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0');
  const text=linkDown?'Waiting for the host to reconnect…':project.status||'Building…';
  if(time.textContent!==stamp)time.textContent=stamp;
  if(task.textContent!==text){
    task.textContent=text;
    if(events.at(-1)?.text!==text)events.push({stamp,text});
    if(events.length>12)events.shift();
    steps.replaceChildren(...events.map(entry=>{
      const item=node('li');item.append(node('time','',entry.stamp),node('span','',entry.text));return item;
    }));
    const scene=$('screen').querySelector('.buildScene span');
    if(scene)scene.textContent=text;
  }
  steps.scrollTop=steps.scrollHeight;
}
// Untrusted replies stay text. Only add emphasis and code styling, never links or HTML.
function formatReply(item,text){
  const pieces=text.split(/(\x60{3}[\s\S]*?\x60{3})/g);
  if(pieces.length>201)return;
  const parts=document.createDocumentFragment();
  let count=0;
  for(const part of pieces){
    if(part.startsWith('\x60\x60\x60')){
      parts.append(node('pre','snippet',part.slice(3,-3).replace(/^[\w+#.-]*\r?\n/,'').trimEnd()));
      continue;
    }
    let offset=0;
    for(const match of part.matchAll(/\x60([^\x60\n]+)\x60|\*\*([^*\n]+)\*\*/g)){
      if(++count>150)return;
      parts.append(part.slice(offset,match.index),node(match[1]?'code':'strong','',match[1]||match[2]));
      offset=match.index+match[0].length;
    }
    parts.append(part.slice(offset));
  }
  item.replaceChildren(parts);
}
function paint(){
  const demo=isDemo(project);
  $('title').textContent=project.title;
  document.body.dataset.sample=demo;
  $('switch').title=project.title+' · Switch project';
  $('pair').innerHTML=icon('link')+(connected()?'Host':'Connect');
  window.KitePlay?.sync();
  const list=$('messages');const atEnd=list.scrollHeight-list.clientHeight-list.scrollTop<70;
  list.replaceChildren();
  $('prompt').oninput=null;
  if(!project.messages.length){
    const welcome=node('div','welcome');
    const logo=node('img');logo.src='kite.svg';logo.alt='';
    welcome.append(logo,node('strong','',isTest?'Try the sample game':'What should we make?'),
      node('p','',isTest?'This demo edits Starcatcher. Pick a change to try, then press Send.':'Type an idea or pick a starter in Preview. Choose Add to prompt to try a game style or add controls.'));
    if(!isTest)welcome.append(paletteOptions());
    else for(const idea of demoStarters){
      const btn=button(idea.title,'row',()=>setDraft(idea.prompt),idea.icon);
      btn.insertAdjacentHTML('beforeend',icon('next'));welcome.append(btn);
    }
    list.append(welcome);
  }
  for(const msg of project.messages){
    const item=node('div','message '+msg.role,msg.text);
    if(msg.role==='assistant'||msg.role==='art'){
      if(msg.role==='assistant')formatReply(item,msg.text);
      const label=node('div','sender',demo?'Kite':isTest?'Demo host':msg.role==='art'?'Kite Art':'OpenCode');
      const logo=node('img');logo.src='kite.svg';logo.alt='';label.prepend(logo);item.prepend(label);
    }
    list.append(item);
  }
  if(project.busy)list.append(buildProgress());
  updateStatus();
  const area=$('ideas');area.replaceChildren();
  $('skyPicker').hidden=project!==sample;
  if(project===sample){
    skyPicker();
    const chip=(text,name)=>area.append(button(text,'chip',()=>changeDemo(text),name));

    chip(sample.html.includes('extraStars=true')?'Fewer stars':'More stars','star');
    chip(sample.html.includes('scarf=true')?'Remove scarf':'Add a scarf','scarf');
  }
  if(demo&&project.options){
    for(const [key,label,,tip] of project.options){
      const enabled=project.html.includes(key+'=true');
      const toggle=button(label,'chip',()=>changeDemo((enabled?'Turn off ':'Turn on ')+label));
      toggle.setAttribute('aria-pressed',enabled);
      if(tip)toggle.title=tip;
      area.append(toggle);
    }
  }
  if(project.artEnabled&&!project.busy)area.append(button('Make a picture','chip',drawPicture,'image'));
  $('model').textContent=demo?'Sample replies':isTest?'Demo · no credits used':'OpenCode';
  $('prompt').placeholder=project.busy?'Building your project…':project===vault?'Try “low gravity” or “help”…':project===ink?'Try “mirror my strokes”…':project===orbit?'Try “add comets”…':demo&&project.options?'Try “'+project.options[0][1].toLowerCase()+'” or “help”…':demo?'Try “give the fox a scarf”…':project.messages.length?'Describe a change…':'Describe your idea…';
  $('prompt').disabled=project.busy;
  resizePrompt();
  $('send').innerHTML=icon(project.busy?'stop':'arrow');
  $('send').title=project.busy?'Stop build':innerWidth>775?'Send (Enter)':'Send';
  $('send').setAttribute('aria-label',$('send').title);
  if(!project.messages.length)list.scrollTop=0;
  else if(atEnd||!project.busy)list.scrollTop=list.scrollHeight;
}
function resizePrompt(){
  window.KiteIdeas?.refresh();
  const t=$('prompt');
  t.style.height='';
  if(t.value&&t.scrollHeight>t.clientHeight)t.style.height=t.scrollHeight+'px';
}
$('prompt').addEventListener('input',resizePrompt);
async function startBuild(action,prompt){
  const previous=project,seq=latest;
  const {id,revision}=previous;
  const effort=action==='send'&&window.KiteIdeas?.override();
  try{
    const data=await api('projects/'+id+'/'+action,{prompt,expectedRevision:revision,compact:true,...(effort&&{effort})});
    const result=data.compact?{
      ...previous,...data,messages:[...previous.messages,data.message].slice(-50)
    }:data;
    if(action==='send'){
      if(id===project.id&&seq===latest)window.KiteIdeas?.reset();
      if(project.id===id&&$('prompt').value.trim()===prompt)$('prompt').value='';
      if(drafts.get(id)?.trim()===prompt)drafts.delete(id);
    }
    if(seq===latest&&project.id===id)show(result);
    else {
      const entry=projects.find(p=>p.id===id);
      if(entry&&entry.revision<result.revision)Object.assign(entry,{busy:result.busy,revision:result.revision,modified:result.modified});
    }
  }catch(e){
    if(seq===latest&&project.id===id&&[409,404].includes(e.status)){
      await load(id);
    }else if(!e.status&&seq===latest&&project.id===id&&connected()){
      // A lost response does not prove the request failed. Never resubmit it.
      const current=await api('projects/'+id+'/status').catch(()=>null);
      if(seq===latest&&current&&current.revision!==revision){
        await load(id);
        throw Error('The project changed while the connection was interrupted. Check the chat before trying again.');
      }
    }
    throw e;
  }
}
function drawPicture(){
  const id=project.id;
  const f=modal('Make a picture');
  f.append(node('p','','This uses one image request on the host’s OpenAI API account. Describe an idea without personal details.'+
    (project.html?.includes('KITE_ART')?' Your app will switch to the new picture. Save a copy first if you want to keep this version.':'')));
  const idea=field(f,'What should I draw?','A tiny red fox in a hot air balloon','',1000);
  submit(f,'Create picture',async()=>{
    if(project.id!==id)throw Error('Open the project again before creating a picture.');
    await startBuild('draw',idea.value);
    $('dialog').close();
  });
  idea.focus();
}
function skyPicker(){
  const sky=$('skyPicker');
  const current=sample.html.includes('aurora=true')?2:sample.html.includes('sunset=true')?1:0;
  if(!sky.childElementCount){
    sky.setAttribute('role','group');sky.setAttribute('aria-label','Game sky');
    for(const label of ['Twilight','Sunset','Aurora']){
      const b=button('','sky',()=>{
        if(b.getAttribute('aria-pressed')!=='true')changeDemo(label+' sky');
      });
      b.append(node('span','',label));sky.append(b);
    }
  }
  [...sky.children].forEach((b,i)=>b.setAttribute('aria-pressed',current===i));
  document.body.dataset.sky=current;
}
function changeDemo(text){
  if(!isDemo(project)||!project.html)return;
  if(/^(?:help|controls|how (?:do I|to) play|what can (?:I|you) do)[?.! ]*$/i.test(text)){
    const hint=project.help||(project===vault?'**Move** with WASD. Aim with your mouse or arrow keys. Click or press F to fire. Q switches between the scattergun and plasma lancer.\n\n**Space** jumps. Press **Shift** to dash into a fireball and send it back. P pauses. Press Esc to release the mouse.\n\n**Touch** controls use the left side to move and the right side to aim. Tap Fire to shoot. Try Aim help or Low gravity below.':
      project===sample?'Choose **Stormbreak** and press Play. Move with ← →, jump with Space and press Space again in the air. Dash through enemies with X. On touch, use Jump and Dash.\n\nIn Moon meadow, move to catch the falling stars. You can ask for an aurora, more stars or a scarf.':
      project===orbit?'Choose **Whale rescue** and tap each gold pearl or use ↑ ↓ to line up. Collect three per whale. Rescue all three to unlock Night flight.\n\nTo race, choose **Fly** and tap all six planets to scan them. Drag the sky to rotate it. Try comets or twin suns.':
      'Choose **Play Ink Tide**. Swipe through shadow fish, or draw a barrier between them and the golden koi. On a keyboard, press Space to strike or hold it with the arrows to paint. Draw a loop around your koi or press Q for a shield. E sends out a wave and P pauses.\n\nIn the sketchbook, try mirror painting, Star Bloom or Fly. Use the camera to save a picture.');
    project.messages.push({role:'user',text},{role:'assistant',text:hint});
    project.messages=project.messages.slice(-18);paint();return;
  }
  if(project.options){
    const updates=[],flags={};
    for(const [flag,label,match,tip] of project.options){
      if(new RegExp(match,'i').test(text)){
        const on=!/off|without|remove|disable|reset|hide|\bno\b/i.test(text);
        project.html=project.html.replace(new RegExp(flag+'=(true|false)'),flag+'='+on);
        updates.push(label+(on?' on':' off')+(on&&tip?'. '+tip.slice(0,-1):''));
      }
      flags[flag]=project.html.includes(flag+'=true');
    }
    const response=updates.length?updates.join(' · ')+'.':'This offline demo can change '+project.options.map(o=>o[1].toLowerCase()).join(', ')+'. Connect to build your own project.';
    project.messages.push({role:'user',text},{role:'assistant',text:response});
    project.messages=project.messages.slice(-18);
    if(updates.length){
      codeView=artView=false;
      postFlags(project,flags);
      preview();
    }
    paint();mobile(false);return;
  }
  let reply='Try an aurora, more stars or a scarf for the fox. Connect to your host to make a new game.';
  const actions=[[/star/i,'extraStars',/fewer|less|reset/i,'the falling stars'],[/scarf/i,'scarf',/remove|off|reset/i,'the fox’s scarf']];
  let changed=[];
  if(/sky|night|twilight|sunset|dusk|pink|aurora|northern lights/i.test(text)){
    const aurora=/aurora|northern lights/i.test(text);
    const sunset=!aurora&&!/night|twilight|reset/i.test(text);
    sample.html=sample.html.replace(/aurora=(true|false)/,'aurora='+aurora).replace(/sunset=(true|false)/,'sunset='+sunset);
    changed.push(aurora?'the northern lights':sunset?'the sunset':'the twilight sky');
  }
  for(const [detect,name,off,thing] of actions){
    if(!detect.test(text))continue;
    sample.html=sample.html.replace(new RegExp(name+'=(true|false)'),name+'='+!off.test(text));changed.push(thing);
  }
  if(changed.length){
    reply='Updated '+changed.join(' and ')+'.';
    codeView=false;
    const flags=Object.fromEntries(['sunset','aurora','extraStars','scarf'].map(k=>[k,sample.html.includes(k+'=true')]));
    postFlags(sample,flags);preview();
  }
  sample.messages.push({role:'user',text},{role:'assistant',text:reply});sample.messages=sample.messages.slice(-18);paint();mobile(false);
}
const protection='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; connect-src \'none\'; img-src data: blob:; media-src data: blob:; font-src data:; base-uri \'none\'; form-action \'none\'; frame-src \'none\'; object-src \'none\'; worker-src \'none\'">';
const frameSize=new ResizeObserver(([entry])=>{
  const {width,height}=entry.contentRect;
  $('dimensions').textContent=width&&height?Math.round(width)+' × '+Math.round(height):'';
});
let renderedHtml='',inkFrame=null,pendingPrint=null;
const demoFrames=new Map();
let bundledVault='';
// Pointer lock belongs to the packaged FPS only. A matching title, ID or
// copied source never grants it to an edit, remix or host-supplied project.
function isPackagedVault(item){
  if(item!==vault||!bundledVault)return false;
  let allowed=bundledVault;
  for(const [flag] of vault.options){
    const key=new RegExp('\\b'+flag+'=(true|false)\\b');
    const value=item.html.match(key);
    if(!value)return false;
    allowed=allowed.replace(key,value[0]);
  }
  return item.html===allowed;
}
function postFlags(demo,flags){
  const frame=demoFrames.get(demo);
  if(!frame||!isDemo(demo))return;
  const update={type:demo===ink?'kite-ink-prefs':'kite-demo-prefs',flags};
  frame.contentWindow?.postMessage(update,'*');
  if(frame.dataset.ready!=='true')frame.pendingFlags=update;
}
function requestPrint(){
  if(project!==ink||codeView||!inkFrame||inkFrame.hidden||pendingPrint)return;
  const from=inkFrame.contentWindow;
  pendingPrint={from,timer:setTimeout(()=>{
    pendingPrint=null;
    if(project===ink)toast('Drawing could not be saved. Try again.');
  },5000)};
  from.postMessage({type:'kite-ink-export'},'*');
}
window.addEventListener('message',event=>{
  if(project===ink&&inkFrame&&!inkFrame.hidden&&event.source===inkFrame.contentWindow&&event.data?.type==='kite-ink-changed'){
    for(const [index,[flag]] of ink.options.entries()){
      const value=event.data.flags?.[flag];
      if(typeof value!=='boolean')continue;
      ink.html=ink.html.replace(new RegExp(flag+'=(true|false)'),flag+'='+value);
      const toggle=$('ideas').children[index];
      toggle.setAttribute('aria-pressed',value);
      toggle.onclick=()=>changeDemo((value?'Turn off ':'Turn on ')+ink.options[index][1]);
    }
    renderedHtml=ink.html;return;
  }
  if(!pendingPrint||event.source!==pendingPrint.from||event.data?.type!=='kite-ink-png')return;
  clearTimeout(pendingPrint.timer);pendingPrint=null;
  if(project!==ink||event.source!==inkFrame?.contentWindow||inkFrame.hidden)return;
  try{
    const url=event.data.dataUrl;
    if(typeof url!=='string'||url.length>14_000_000||!url.startsWith('data:image/png;base64,iVBORw0KGgo'))throw Error();
    download(new Blob([Uint8Array.from(atob(url.slice(22)),c=>c.charCodeAt(0))],{type:'image/png'}),'.png');
  }catch{toast('Couldn’t save the drawing as a PNG.')}
});
function buildScene(){
  const scene=node('div','empty buildScene');
  // Small paper landscape. The progress copy below comes from the live job.
  scene.innerHTML='<svg viewBox="0 0 332 178" aria-hidden="true">'+
    '<g fill="none" stroke="currentColor" stroke-linecap="round">'+
    '<path opacity=".48" d="M30 133h57l37-36 26 28 50-62 67 70h36M108 113l14 2 4-8 8 7 4-2m31-10 23-12 8 12 8-12 19 3M62 149h204M104 160h125"/>'+
    '<path opacity=".48" d="m67 132 12-14 11 12m144-32 9-7 41 42M110 148l30-13 10-10 30 22m9 4 17-25 14 20M165 35h-41m-7 0h-9m131 16h41"/>'+
    '<path class="breeze" d="M46 75h59c14 0 14-16 3-16-5 0-6 3-6 5M72 82h69m119 2h34m-24 6h18"/>'+
    '</g><g class="string"><path d="M175 47C165 62 191 86 141 87Q125 86 115 95" fill="none" stroke="var(--tint)" stroke-width="1.6"/>'+
    '<path d="m163 77 9-2-5 9-2-6-5-4Zm-27 9 7-4v10l-6-5-7 4 1-9Z" fill="var(--tint)"/>'+
    '<g class="paperKite"><path d="m161 30 42-17 6 28-35 10Z" fill="#f56332"/><path d="m161 30 42-17-20 22Z" fill="#ffaf78"/>'+
    '<path d="m183 35 26 6-35 10Z" fill="#c44122"/><path d="M174 51 183 35 161 30Z" fill="#ff8352"/></g></g></svg>';
  scene.append(node('strong','',project.title),node('span','',project.status||'Building…'));
  return scene;
}
function preview(reload=false){
  updateTools();
  if(window.CSS?.highlights)CSS.highlights.delete('kite-match');
  frameSize.disconnect();$('dimensions').textContent='';
  const screen=$('screen');
  if(pendingPrint){clearTimeout(pendingPrint.timer);pendingPrint=null}
  // Keep only bundled demos alive across project changes. Each runs
  // in its own opaque origin. Generated projects always get a new frame.
  if(reload&&demoFrames.has(project)){
    demoFrames.get(project).remove();demoFrames.delete(project);
    if(project===ink)inkFrame=null;
  }
  for(const [demo,live] of demoFrames){
    if(project!==demo){
      live.hidden=true;
      if(screen.contains(live)&&document.body.moveBefore)document.body.moveBefore(live,null);
    }else if(!screen.contains(live))screen.moveBefore(live,null);
  }
  const frame=isDemo(project)?demoFrames.get(project):!reload&&renderedHtml===project.html&&screen.querySelector('iframe:not([data-demo])');
  for(const child of [...screen.children])if(child!==frame&&!child.hasAttribute('data-demo'))child.remove();
  if(frame)frame.hidden=codeView||artView;
  $('artTab').hidden=!project.images?.length;
  const selected=artView?'artTab':codeView?'source':'visual';
  for(const id of ['artTab','source','visual']){
    $(id).classList.toggle('selected',id===selected);
    $(id).setAttribute('aria-pressed',id===selected);
  }
  screen.dataset.view=selected;
  screen.dataset.opening=isDemo(project)?'Opening '+project.title+'…':'';
  $('phone').hidden=$('restart').hidden=codeView||artView||!project.html;
  $('guide').hidden=!isDemo(project);
  if(isDemo(project)){
    $('guide').title='How '+project.title+' works';
    $('guide').setAttribute('aria-label',$('guide').title);
    $('engine').textContent=project.lesson.engine;
  }
  $('capture').hidden=!isDemo(project)||codeView||artView||!project.html;
  $('fullscreen').hidden=!document.fullscreenEnabled||codeView||artView||!project.html;
  $('rotate').hidden=$('phone').hidden||!screen.classList.contains('compact');
  $('restart').hidden||=project===ink;
  $('restart').disabled=!project.html||codeView||artView;$('save').disabled=!project.html&&!artView&&!project.cpp;
  $('save').title=project===ink&&!codeView?'Save drawing as PNG':artView?'Save picture':project.cpp&&(codeView||!project.html)?'Save C++ source':'Save HTML';
  $('save').setAttribute('aria-label',$('save').title);
  if(artView){
    artworkViewer(screen,project.images[0]);
  }else if(codeView&&(project.cpp||project.html)){
    const raw=project.cpp||project.html;
    const bar=node('div','fileBar');
    bar.innerHTML=icon('code');
    const copy=button('Copy code','bare',async()=>{
      try{
        await navigator.clipboard.writeText(raw);
        copy.innerHTML=icon('check')+'Copied';
        setTimeout(()=>copy.innerHTML=icon('copy')+'Copy code',1900);
      }catch{
        window.getSelection().selectAllChildren(pre);
        if(document.execCommand('copy')){window.getSelection().removeAllRanges();toast('Code copied')}
        else toast('Code selected. Press Ctrl+C to copy.');
      }
    },'copy');
    const wrap=button('','bare icon wrapToggle',()=>{
      const on=pre.classList.toggle('wrap');
      wrap.setAttribute('aria-pressed',on);prefs.put('wrap',on?'on':'off');
      wrap.title=on?'Disable line wrapping':'Wrap long lines';
    },'wrap');
    wrap.title='Wrap long lines';wrap.setAttribute('aria-label',wrap.title);wrap.setAttribute('aria-pressed','false');
    bar.append(node('span','',project.cpp?'main.cpp':'index.html'),node('small','lines',raw.split('\n').length+' lines'),wrap,editButton(),copy);
    const pre=node('pre');pre.tabIndex=0;
    if(window.KiteSyntax)window.KiteSyntax.render(pre,raw,project.cpp?'cpp':'html');
    else pre.textContent=raw;
    screen.append(bar,pre);attachFind(screen,bar,pre,raw);
  }else if(project.html){
      if(frame){frameSize.observe(frame);return}
      const live=node('iframe');live.title='Game or app preview';
      live.sandbox=isPackagedVault(project)?'allow-scripts allow-pointer-lock':'allow-scripts';
      live.referrerPolicy='no-referrer';
      try{live.srcdoc=localPage(project.html)}catch(err){screen.append(node('div','empty',err.message));return}
      if(isDemo(project)){
        const game=project;
        live.srcdoc+='<script>('+installDemoSound.toString()+')('+demoSound+')<\/script>';
        // Only the bundled demos can forward the camera shortcut.
        live.srcdoc+='<script>addEventListener("keydown",e=>{if(e.isTrusted&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&e.key.toLowerCase()==="c")parent.postMessage({type:"kite-camera-key"},"*")})<\/script>';
        live.dataset.demo=project.id;
        demoFrames.set(project,live);
        if(project===ink)inkFrame=live;
        live.addEventListener('load',()=>{
          live.dataset.ready='true';
          live.contentWindow?.postMessage(demoRecord(game),'*');
          if(live.pendingFlags)live.contentWindow.postMessage(live.pendingFlags,'*');
          live.pendingFlags=null;
        },{once:true});
      }
      renderedHtml=project.html;screen.append(live);frameSize.observe(live);
  }else if(project.cpp){
    const box=node('div','empty');
    box.innerHTML=icon('cube');
    box.append(node('strong','','Native C++ project'),node('span','','C++ games build on the host PC. Ask for a Three.js version to play here.'),button('View code','outlined',()=>$('source').click(),'code'));
    screen.append(box);
  }else if(!codeView&&!project.messages.length&&!isTest&&!project.busy){
    const gallery=node('div','inspiration');
    gallery.append(node('strong','','Start with an idea'),node('p','','Choose a starter to fill in your first message.'));
    gallery.append(starterTray(i=>{
      mobile(true);window.KiteIdeas.chooseStarter(i);
    }));
    screen.append(gallery);
  }else if(project.busy)screen.append(buildScene());
  else{
    const box=node('div','empty');box.innerHTML=icon(codeView?'code':'cube');
    box.append(node('strong','',codeView?'No code yet':'Your canvas is ready'),node('span','','Send a message to start building your project.'));screen.append(box);
  }
}
function mobile(chat,guide=false){
  document.body.classList.toggle('chatOnly',chat);$('mobileChat').classList.toggle('selected',chat);$('mobilePreview').classList.toggle('selected',!chat);
  window.KitePlay?.mode(chat,guide);
  if(chat&&innerWidth<=775){
    resizePrompt();
    const list=$('messages');
    list.scrollTop=project.messages.length?list.scrollHeight:0;
  }
}
$('mobileChat').onclick=()=>mobile(true);$('mobilePreview').onclick=()=>mobile(false);
$('switch').onclick=$('history').onclick=choose;$('add').onclick=newProject;$('pair').onclick=pair;
$('close').onclick=()=>{if(!$('dialog').hasAttribute('aria-busy'))$('dialog').close()};
$('dialog').addEventListener('cancel',e=>{if($('dialog').hasAttribute('aria-busy'))e.preventDefault()});
$('restart').onclick=()=>preview(true);
$('phone').onclick=()=>{
  const phone=$('screen').classList.toggle('compact');
  $('phone').setAttribute('aria-pressed',phone);
  $('phone').title=phone?'Full width':'Phone preview';
  $('rotate').hidden=!phone;
  $('screen').classList.remove('landscape');
};
$('visual').onclick=()=>{if(codeView||artView){codeView=artView=false;preview()}};
$('source').onclick=()=>{if(!codeView){codeView=true;artView=false;preview()}};
$('artTab').onclick=()=>{if(project.images.length){codeView=false;artView=true;preview()}};
$('expand').onclick=()=>{
  const full=document.body.classList.toggle('expanded');
  $('expand').innerHTML=icon(full?'shrink':'expand');
  $('expand').title=full?'Restore workspace':'Expand preview';
  $('expand').setAttribute('aria-label',$('expand').title);
};
$('fullscreen').onclick=async()=>{
  if(codeView||artView||!project.html)return;
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else{
      await $('stage').requestFullscreen({navigationUI:'hide'});
      $('screen').querySelector('iframe:not([hidden])')?.focus();
    }
  }catch{toast('Full screen is unavailable here. Try Expand preview.')}
};
$('leaveFull').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen()};
window.addEventListener('keydown',e=>{
  if(e.key==='F11'&&!e.repeat&&!document.querySelector('dialog[open]')&&!$('fullscreen').hidden){
    e.preventDefault();$('fullscreen').click();
  }
});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!inspection?.open&&!$('dialog').open&&document.body.classList.contains('expanded'))$('expand').click()});
$('save').onclick=()=>{
  if(project===ink&&!codeView){requestPrint();return}
  if(artView){saveImage(project.images[0]);return}
  if(project.cpp&&(codeView||!project.html))exportSource(project.cpp,'cpp');
  else if(project.html)exportSource(project.html,'html');
};
function saveImage(asset){
  const [prefix,data]=asset.dataUrl.split(',');
  const mime=prefix.slice(5,-7);
  download(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:mime}),'.'+mime.slice(6));
}
// Android hands an isolated MessagePort to this top-level document. A sandbox
// frame has its own WindowProxy and can never introduce or obtain this port.
const saveDocument=(()=>{
  let port;
  window.addEventListener('message',e=>{
    if(port||!e.isTrusted||e.source!==null||e.data!=='kite-save-port-v1'||e.ports?.length!==1)return;
    port=e.ports[0];
  });
  return (file,name)=>{
    if(!port)return false;
    if(!file.size||file.size>10485760){toast('On Android, save files up to 10 MB.');return true}
    const reader=new FileReader();
    const failed=()=>toast('Couldn’t open the Android save dialog.');
    reader.onerror=failed;
    reader.onload=()=>{
      const base64=reader.result.slice(reader.result.indexOf(',')+1);
      try{port.postMessage('kite-save-v1\n'+name+'\n'+base64)}catch{failed()}
    };
    reader.readAsDataURL(file);
    return true;
  };
})();
function download(file,ext,title=project.title){
  const name=(Array.from(title.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>:"/\\|?*]+/gu,'-')).slice(0,48).join('').trim().replace(/^\.+/,'')||'Project')+ext;
  if(saveDocument(file,name))return;
  const url=URL.createObjectURL(file);const a=node('a');a.href=url;
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),20000);
}
$('prompt').addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&innerWidth>775){e.preventDefault();$('chat').requestSubmit()}
});
$('chat').onsubmit=async e=>{
  e.preventDefault();const id=project.id;const prompt=$('prompt').value.trim();
  if($('send').disabled)return;
  if(isDemo(project)){
    if(prompt){
      if(window.KiteIdeas?.planInstead(prompt))return;
      $('prompt').value='';changeDemo(prompt)
    }
    return;
  }
  if(!prompt&&!project.busy)return;
  $('send').disabled=$('thinking').disabled=true;
  try{
    if(project.busy)await api('projects/'+id+'/stop',{buildId:project.buildId});
    else await startBuild('send',prompt);
  }catch(ex){
    if(project.id===id&&project.busy&&ex.status===409){
      try{await load(id)}catch(e){toast(e.message);return}
    }
    toast(ex.message);
  }
  finally{$('send').disabled=$('thinking').disabled=false;}
};
async function start(){
  const browser=window.KitePages;
  if(!browser&&document.documentElement.dataset?.pages!==undefined){
    document.body.replaceChildren(node('p','empty','Kite Studio could not load. Check your connection and refresh this tab.'));
    return;
  }
  if(browser)browser.prepare();
  const loaders=Object.keys(engines).map(loadEngine);
  if(!browser&&location.hostname==='studio.kite.example'){
    try{const r=await fetch('connection.json',{cache:'no-store'});if(r.ok)preset=originOf((await r.json()).origin)}catch{}
  }else if(!browser&&location.protocol==='https:'){preset=location.origin}
  await Promise.all(demos.map(async demo=>{
    try{
      const response=await fetch(demo===sample?'starcatcher.html':demo.id+'.html');
      if(!response.ok)throw Error();
      demo.html=await response.text();
      if(demo===vault)bundledVault=demo.html;
    }catch{toast('Could not load '+demo.title+(browser?'. Check your connection and reload.':'. Extract the entire application folder.'))}
  }));
  await Promise.all(loaders);
  if(browser){browser.ready();return}
  show(vault.html?vault:sample);
  const savedDevice=saved();
  if(!savedDevice||(preset&&savedDevice.host!==preset)){if(preset)pair();return}
  try{
    host=originOf(savedDevice.host);token=savedDevice.token;isTest=!!savedDevice.isTest;
    await loadProjects();
    if(projects.length)await load(projects[0].id);else{paint();newProject()}
  }catch(e){linkDown=connected();paint();if(preset&&!connected())pair();toast(e.message)}
}
