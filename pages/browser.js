'use strict';
// This file is loaded only by the static website. The installed clients
// retain their own startup and device storage behavior.
window.KitePages=(()=>{
  const repo='https://github.com/treymun/kite-studio';
  let loaded=false,opened=false,ended=false;
  const transientCovers=new Map();
  function link(label,url){
    const a=node('a','',label);
    a.href=url;a.target='_blank';a.rel='noreferrer noopener';
    return a;
  }
  function welcome(){
    const form=modal('Kite Studio','connect launch');
    drawScenes($('sceneDock'));
    const intro=node('p','intro','Pick a game to play, change the code and save your own version.');
    const grid=node('div','gameShelf');
    for(const game of demos){
      const tile=button('','shelfGame',()=>play(game));
      tile.dataset.game=game.id;
      tile.title=game.title+' · '+game.lesson.genre;
      const art=node('img');art.alt='';art.src=game.id+'.jpg';
      tile.append(art,node('span','',game.title));
      grid.append(tile);
    }
    const actions=node('div','browserActions');
    actions.append(button('Connect to host','primary',pair,'link'),button('Plan a project','bare explore',newProject,'add'));
    const links=node('div','siteLinks');
    links.append(link('Download apps',repo+'/releases/latest'),link('How it works',repo+'#readme'),link('GitHub',repo));
    const loading=node('p','loadNote','Loading games…');loading.setAttribute('role','status');
    form.append(intro,grid,actions,loading,links);
    if(!loaded){
      for(const b of form.querySelectorAll('button'))b.disabled=true;
    }else enableMenu();
    document.title='Kite Studio';
  }
  function available(game){
    const engine=engineKey(game.html||'');
    return Boolean(game.html&&(!engine||bundles.has(engine)));
  }
  function enableMenu(){
    const menu=document.querySelector('.launch #dialogForm');
    if(!menu)return;
    const note=menu.querySelector('.loadNote');
    note.hidden=true;
    for(const b of menu.querySelectorAll('button')){
      b.disabled=false;
      if(!b.dataset.game||available(demos.find(g=>g.id===b.dataset.game)))continue;
      b.disabled=true;
      note.hidden=false;note.textContent='Some games didn’t load. ';
      note.append(button('Try again','bare',()=>location.reload()));
    }
  }
  function play(game){
    if(!loaded||!available(game))return;
    show(game);mobile(false);
    $('dialog').close();
    $('screen').querySelector('iframe:not([hidden])')?.focus();
  }
  const requested=()=>demos.find(item=>location.hash==='#game='+item.id);
  function prepare(){
    $('home').onclick=()=>connected()?choose():welcome();
    $('home').title='Kite Studio';$('home').setAttribute('aria-label','Kite Studio home');
    $('dialog').addEventListener('cancel',e=>{if(!loaded)e.preventDefault()});
    $('dialog').addEventListener('close',()=>{
      if(!opened&&loaded)show(demos.find(available)||vault);
      if(!connected())for(const input of document.querySelectorAll('.connect #dialogForm input'))input.value='';
    });
    window.addEventListener('hashchange',()=>{
      const game=requested();
      if(game&&!$('dialog').hasAttribute('aria-busy')&&!connected())play(game);
    });
    // This site shares its origin with other repositories. Keep access in
    // this document alone, including during a back-forward cache restore.
    window.addEventListener('pagehide',()=>{
      if(!connected())return;
      fetch(host+'/api/disconnect',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:'{}',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',keepalive:true}).catch(()=>{});
      token='';host='';ended=true;
    });
    window.addEventListener('pageshow',e=>{if(e.persisted&&ended)location.reload()});
    welcome();
  }
  function ready(){
    loaded=true;
    const game=requested();
    if(game&&available(game)){play(game);return}
    enableMenu();
  }
  function view(item){
    opened=true;
    // Only shipped example names are safe to use in a shareable link.
    const hash=isDemo(item)?'#game='+item.id:'';
    if(location.hash!==hash)history.replaceState(null,'',location.pathname+hash);
    document.title=isDemo(item)?item.title+' · Kite Studio':'Kite Studio';
  }
  function canPair(){
    if(self===top&&location.origin==='https://treymun.github.io')return true;
    const form=modal('Open Kite Studio to connect');
    form.append(node('p','','For live projects, open the official site in its own tab.'),link('Open Kite Studio','https://treymun.github.io/kite-studio/'));
    return false;
  }
  function address(value){
    const invalid=()=>Error('Use the private HTTPS address copied from Kite Host.');
    let url;
    try{url=new URL(originOf(value))}catch{throw invalid()}
    if(url.protocol!=='https:'||/(^|\.)github\.io\.?$/i.test(url.hostname))throw invalid();
    return url.origin;
  }
  return {prepare,ready,view,welcome,canPair,address,transientCovers};
})();
