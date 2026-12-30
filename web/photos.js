'use strict';
// Only local, bundled game frames can satisfy a photo request. Photo data is
// kept outside project state and is never included in a prompt or a remix.
const photographs=(()=>{
  let database;
  function open(){
    if(database)return database;
    database=new Promise((resolve,reject)=>{
      const request=indexedDB.open('kite-demo-photos',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('photos',{keyPath:'id'});
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result;
        db.onversionchange=()=>{db.close();database=null};
        resolve(db);
      };
    }).catch(error=>{database=null;throw error});
    return database;
  }
  async function run(action,argument){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const write=action==='add'||action==='delete';
      const tx=db.transaction('photos',write?'readwrite':'readonly');
      const store=tx.objectStore('photos');
      let request;
      tx.onabort=()=>reject(tx.error);
      tx.oncomplete=()=>resolve(request?.result);
      if(action==='add'){
        const count=store.count();
        count.onsuccess=()=>{
          if(count.result>=48){reject(Error('full'));tx.abort();return}
          request=store.add(argument);
        };
      }else request=store[action](argument);
    });
  }
  return {
    add:photo=>run('add',photo),get:id=>run('get',id),remove:id=>run('delete',id),
    list:async()=> (await run('getAll')).sort((a,b)=>b.time-a.time)
  };
})();
const titleOfPhoto=shot=>demos.find(item=>item.id===shot.game)?.title||'Demo';
const coverKey=shot=>'photo-cover-'+shot.game;
const isCover=shot=>prefs.get(coverKey(shot))===shot.id;
async function applyPhotoCover(item,art){
  const key=prefs.get('photo-cover-'+item.id);
  if(!key)return;
  try{
    const shot=await photographs.get(key);
    if(!shot||shot.game!==item.id||!isCover(shot))return;
    const img=node('img','myCover');
    img.alt='';img.src=shot.thumb;
    art.prepend(img);
  }catch{} // The illustrated cover remains the fallback.
}
let photoRequest,noticeTimer;
const shotNotice=$('shotNotice');
function photoNotice(shot){
  clearTimeout(noticeTimer);
  shotNotice.replaceChildren();
  const thumb=node('img');thumb.alt='';thumb.src=shot.thumb;
  const label=node('span');label.append(node('strong','',shot.sketch?'Drawing saved':'Photo saved'),node('small','',shot.sketch?'Reopen in Photos':'View in Photos'));
  shotNotice.append(thumb,label);shotNotice.hidden=false;
  shotNotice.onclick=async()=>{
    shotNotice.hidden=true;
    if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});
    openPhotos(shot.id);
  };
  noticeTimer=setTimeout(()=>{shotNotice.hidden=true;shotNotice.onclick=null;shotNotice.replaceChildren()},3600);
}
function takePhoto(){
  const frame=demoFrames.get(project);
  if(photoRequest||!frame?.contentWindow||frame.hidden||!frame.getClientRects().length||!isDemo(project)||document.querySelector('dialog[open]'))return;
  const id=crypto.randomUUID();
  const timeout=setTimeout(()=>{finishPhoto();toast('The demo didn’t respond. Try again when it’s visible.')},12000);
  photoRequest={id,timeout,game:project,from:frame.contentWindow};
  $('capture').setAttribute('aria-busy','true');
  frame.contentWindow.postMessage({type:'kite-photo',id},'*');
}
function finishPhoto(){
  clearTimeout(photoRequest?.timeout);photoRequest=null;
  $('capture').removeAttribute('aria-busy');
}
$('capture').onclick=()=>{
  takePhoto();
  // Keep arrow controls working after a pointer click on the camera.
  demoFrames.get(project)?.focus({preventScroll:true});
};
window.addEventListener('keydown',e=>{
  if(e.isTrusted&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.isComposing&&e.key.toLowerCase()==='c'
    &&!e.target.closest('input,textarea,[contenteditable]')&&!$('capture').hidden)takePhoto();
});
window.addEventListener('message',async e=>{
  if(!e.source||!isDemo(project)||demoFrames.get(project)?.contentWindow!==e.source)return;
  if(e.data?.type==='kite-camera-key'){takePhoto();return}
  const pending=photoRequest;
  if(!pending||pending.game!==project||pending.from!==e.source||e.data?.type!=='kite-photo'||pending.id!==e.data.id||pending.processing)return;
  const {blob}=e.data;
  pending.processing=true;clearTimeout(pending.timeout);
  try{
    if(!(blob instanceof Blob)||blob.type!=='image/png'||!blob.size||blob.size>24*1024*1024)throw Error();
    const image=await createImageBitmap(blob);
    const {width,height}=image;
    const canvas=node('canvas');
    const scale=Math.min(1,500/Math.max(width,height));
    canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
    const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
    try{ctx.drawImage(image,0,0,canvas.width,canvas.height)}finally{image.close()}
    const shot={id:pending.id,time:Date.now(),game:pending.game.id,blob,width,height,thumb:canvas.toDataURL('image/webp',.92)};
    if(pending.game===ink && isSketch(e.data.sketch))shot.sketch=e.data.sketch;
    try{
      await photographs.add(shot);
      photoNotice(shot);
    }catch(error){
      download(blob,'.png',titleOfPhoto(shot));
      toast(error?.message==='full'?'Photos is full. Downloading a PNG instead. Remove a photo to make room.':'Photos is unavailable. Downloading a PNG instead.');
    }
  }catch{toast('That frame couldn’t be saved. Try again.')}
  finally{if(photoRequest===pending)finishPhoto()}
});

$('allPhotos').onclick=()=>openPhotos();
function isSketch(value){
  return typeof value==='string' && value.length>0 && value.length<=750000;
}
function openDrawing(sketch){
  // Send only to the bundled Ink Garden, never a project or code preview.
  $('dialog').close();show(ink);mobile(false);
  const frame=demoFrames.get(ink);
  if(!frame?.contentWindow){toast('Open Ink Garden and try again.');return}
  const id=crypto.randomUUID(),target=frame.contentWindow;
  const current=()=>project===ink && frame===inkFrame && target===frame.contentWindow && !frame.hidden;
  const timeout=setTimeout(()=>finish(false),8000);
  function finish(ok){
    clearTimeout(timeout);
    frame.removeEventListener('load',send);
    window.removeEventListener('message',result);
    if(current())toast(ok?'Drawing opened. Undo restores your canvas.':'Can’t reopen this drawing. The PNG is still in Photos.','sketch');
  }
  function result(e){
    if(e.source===target && e.data?.type==='kite-sketch-result' && e.data.id===id)finish(e.data.ok===true);
  }
  function send(){
    if(!current()){finish(false);return}
    target.postMessage({type:'kite-open-sketch',id,sketch},'*');
    frame.focus({preventScroll:true});
  }
  window.addEventListener('message',result);
  if(frame.dataset.ready==='true')send();
  else frame.addEventListener('load',send,{once:true});
}
let albumURL;
function releasePhoto(){
  if(albumURL)URL.revokeObjectURL(albumURL);
  albumURL=null;
}
$('dialog').addEventListener('close',()=>{
  if($('dialog').open)return;
  releasePhoto();
  if($('dialog').classList.contains('album')){
    $('dialogForm').onkeydown=null;
    $('dialogForm').replaceChildren();
  }
});
async function openPhotos(id){
  shotNotice.hidden=true;
  releasePhoto();
  const form=modal('Photos','album');
  form.onkeydown=null;
  const loading=node('p','','Opening photos…');
  form.append(loading);
  let photos;
  try{photos=await photographs.list()}catch{loading.textContent='Can’t open the local photo album on this device.';return}
  if(!loading.isConnected||!$('dialog').open)return;
  let selected=photos.findIndex(p=>p.id===id);
  const back=button('Projects','bare albumBack',()=>{releasePhoto();choose()},'next');
  const tools=node('div','albumTools');
  tools.append(back,node('span','',photos.length+' / 48 on this device'));
  form.replaceChildren(tools);
  if(!photos.length){
    const empty=node('div','photoEmpty');
    empty.innerHTML=icon('camera');
    empty.append(node('strong','','Capture a moment'),node('span','','Open a demo and click the camera or press C. Photos stay on this device.'));
    form.append(empty);
    return;
  }
  const grid=node('div','photoGrid');
  const detail=node('div','photoDetail');
  form.append(grid,detail);
  function thumbnail(shot,i){
    const b=button('','photoThumb',()=>{selected=i;view()});
    const name=titleOfPhoto(shot),img=node('img');
    img.alt='';img.src=shot.thumb;img.loading='lazy';img.decoding='async';
    b.append(img,node('span','',name));
    b.title=name+' · '+new Date(shot.time).toLocaleString();
    if(isCover(shot))b.insertAdjacentHTML('beforeend',icon('check'));
    return b;
  }
  function overview(){
    const prior=selected;selected=-1;
    releasePhoto();
    detail.hidden=true;detail.replaceChildren();grid.hidden=false;
    grid.replaceChildren(...photos.map(thumbnail));
    back.innerHTML=icon('next')+'Projects';back.onclick=()=>{form.onkeydown=null;choose()};
    grid.children[Math.max(0,prior)]?.focus({preventScroll:true});
    if(prior>=0)grid.children[prior]?.scrollIntoView({block:'nearest'});
  }
  function step(n){selected=(selected+n+photos.length)%photos.length;view()}
  function view(){
    releasePhoto();grid.hidden=true;detail.hidden=false;
    const shot=photos[selected];
    back.innerHTML=icon('next')+'All photos';back.onclick=overview;
    const frame=node('div','photoFrame');
    const prev=toolButton('next','Previous photo',()=>step(-1)),next=toolButton('next','Next photo',()=>step(1));
    prev.hidden=next.hidden=photos.length===1;
    const art=node('img');art.src=albumURL=URL.createObjectURL(shot.blob);
    art.alt=titleOfPhoto(shot)+' · '+new Date(shot.time).toLocaleString();
    if(shot.game===sample.id)art.className='pixels';
    frame.append(prev,art,next);
    const row=node('div','photoActions');
    const caption=node('div','photoCaption');
    const date=new Date(shot.time).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
    caption.append(node('strong','',titleOfPhoto(shot)),node('span','',date+'  ·  '+shot.width+' × '+shot.height));
    const set=button(isCover(shot)?'Reset cover':'Use as cover','bare',()=>{
      const on=isCover(shot);
      prefs.put(coverKey(shot),on?'':shot.id);
      if(isCover(shot)===on){status.textContent='Couldn’t update the cover.';return}
      view();detail.querySelector('.setCover')?.focus();
    },isCover(shot)?'check':'image');
    set.classList.add('setCover');
    const save=button('Save PNG','primary',()=>download(shot.blob,'.png',titleOfPhoto(shot)+' '+shot.time),'download');
    const remove=toolButton('trash','Delete photo',()=>{
      const cancel=button('Cancel','bare',view);
      const confirm=button('Delete','outlined danger',async()=>{
        confirm.disabled=cancel.disabled=true;
        try{
          await photographs.remove(shot.id);
          if(isCover(shot))prefs.put(coverKey(shot),'');
          if(form.contains(confirm)&&$('dialog').open)openPhotos();
        }catch{confirm.disabled=cancel.disabled=false;status.textContent='Couldn’t delete this photo.'}
      });
      row.replaceChildren(node('strong','','Delete this photo from this device?'),cancel,confirm);
      cancel.focus();
    });
    const status=node('div','photoStatus');
    status.setAttribute('role','status');
    row.append(caption,remove,set);
    if(shot.game===ink.id && isSketch(shot.sketch)){
      const edit=button('Open drawing','primary openDrawing',()=>openDrawing(shot.sketch),'edit');
      edit.title='Continue drawing in Ink Garden';
      save.className='bare icon';save.title='Save PNG';save.setAttribute('aria-label',save.title);
      save.innerHTML=icon('download');
      row.append(save,edit);
    }else row.append(save);
    detail.replaceChildren(frame,row,status);
    frame.tabIndex=-1;frame.focus({preventScroll:true});
  }
  form.onkeydown=e=>{
    if(!detail.isConnected||selected<0||e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}
    else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();overview()}
  };
  if(selected>=0)view();else overview();
}
