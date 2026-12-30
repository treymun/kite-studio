'use strict';
// Inspections are temporary and local. They never write to an existing project.
let inspection=null,remixAvailable=false;
const scratch=new Map();
function updateTools(){
  $('versions').hidden=!project.versionCount;
  $('remix').hidden=!canRemix()||!(project.html||project.cpp)||artView;
  $('versions').disabled=$('remix').disabled=!!project.busy;
}
function canRemix(){return connected()&&remixAvailable&&!isTest}
function endInspection(){
  if(inspection?.open)inspection.close();
  inspection=null;
}
function resetLocalWork(){
  endInspection();scratch.clear();remixAvailable=false;
}
function editButton(){
  const language=project.cpp?'cpp':'html';
  const key=project.id+'/'+language;
  const label=scratch.has(key)?'Resume edit':'Edit a copy';
  const edit=button('','bare editCopy',()=>openEditor(key,project[language],language),'edit');
  edit.id='openCopy';edit.title=label;edit.setAttribute('aria-label',label);
  edit.append(node('span','',label));edit.disabled=project.busy;
  return edit;
}
function exportSource(source,language,artwork=project.images?.[0]){
  if(language==='cpp'){
    download(new Blob([source],{type:'text/plain;charset=utf-8'}),'.cpp');
    return;
  }
  try{download(htmlExport(source,artwork),'.html')}catch(ex){feedback(ex.message)}
}
function feedback(message){
  if(!inspection?.open)return toast(message);
  const detail=inspection.querySelector('.deskNotice');
  detail.textContent=message;detail.hidden=false;
  clearTimeout(detail.timer);
  detail.timer=setTimeout(()=>detail.hidden=true,4600);
}
function htmlExport(source,artwork) {
  const frame=previewFrame(source,artwork);
  const outer='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kite project</title><style>body{margin:0}iframe{width:100%;height:100dvh;display:block;border:0}</style>'+frame.outerHTML;
  return new Blob([outer],{type:'text/html'});
}
function previewFrame(source,artwork){
  const frame=node('iframe');
  frame.title='Local preview';frame.sandbox='allow-scripts';frame.referrerPolicy='no-referrer';
  frame.addEventListener('load',()=>{frame.dataset.ready='true'},{once:true});
  frame.srcdoc=localPage(source,artwork);
  return frame;
}
function remix({html='',cpp=''},title=project.title,version){
  if(!canRemix()||(!html&&!cpp))return;
  const artFrom=html.includes('KITE_ART')&&(version||project).images?.length
    ? {project:project.id,revision:project.revision,...(version&&{version:version.id})}
    : null;
  const f=modal('Remix project','remix');
  const input=field(f,'Project name','New project',title.slice(0,49)+' copy',56);
  f.append(node('p','',artFrom?'Copy the source and its picture to a new project. Your original stays as it is. This uses no model credits.':'Save the source in a new project on the host. The original, chat, and build files stay where they are. No model request is made.'));
  submit(f,'Create copy',async()=>{
    const copy=await api('remix',{title:input.value,html,cpp,...(artFrom&&{artFrom})});
    endInspection();$('dialog').close();
    projects.unshift(copy);show(copy);mobile(false);
  });
  input.focus();input.select();
}
$('remix').onclick=()=>remix(project);

function workbench(kind,label){
  endInspection();
  const dialog=node('dialog','desk '+kind);
  dialog.setAttribute('aria-label',label);
  const header=node('div','deskHeader');
  const name=node('strong','',project.title);
  name.title=project.title;
  const close=toolButton('close','Back to project',()=>dialog.close());
  close.id='deskClose';
  const tools=node('div','deskTools');
  header.append(name,node('span','deskLabel',label),node('div','grow'),tools,close);
  const inside=node('div','deskInside');
  const note=node('div','deskNotice');note.setAttribute('role','status');note.hidden=true;
  dialog.append(header,inside,note);
  dialog.addEventListener('close',()=>{
    clearTimeout(note.timer);
    if(inspection===dialog)inspection=null;
    dialog.remove();
  });
  document.body.append(dialog);dialog.showModal();inspection=dialog;
  return {dialog,tools,inside};
}
// Only offer switches declared by the packaged demo. Re-read the declaration
// on every edit because earlier changes can move it or replace it altogether.
function demoSwitch(text,name){
  const declaration=new RegExp('^[ \\t]*let[ \\t]+(?:\\w+[ \\t]*=[ \\t]*(?:true|false)[ \\t]*,[ \\t]*)*'+name+'[ \\t]*=[ \\t]*(true|false)(?=[ \\t]*(?:[,;]|$))','m');
  const match=declaration.exec(text);
  if(!match)return null;
  const end=match.index+match[0].length;
  return {start:end-match[1].length,end,enabled:match[1]==='true'};
}
function editLesson(item,editor,run){
  const bar=node('div','editLesson');
  const list=node('select');
  list.setAttribute('aria-label','Choose a game feature');
  const options=item.options||[['scarf','Fox scarf'],['extraStars','Extra stars'],['aurora','Aurora']];
  for(const [key,title] of options){
    const option=node('option','',title);option.value=key;list.append(option);
  }
  const mechanic=node('option','',item.lesson.mechanic);
  mechanic.value='';list.append(mechanic);
  const jump=button('Show code','bare',()=>{
    const api=editor(),text=api.getSource(),needle=item.lesson.find;
    if(list.value){
      const flag=demoSwitch(text,list.value);
      if(flag)return api.selectRange(flag.start,flag.end);
    }else{
      const start=text.indexOf(needle);
      if(start>=0)return api.selectRange(start,start+needle.length);
    }
    feedback('This part of the code has changed. Use Find to locate it.');
  });
  const toggle=button('','bare',()=>{
    const api=editor(),flag=demoSwitch(api.getSource(),list.value);
    if(flag&&api.selectRange(flag.start,flag.end,String(!flag.enabled)))run(api.getSource());
  });
  function update(text){
    const flag=list.value&&demoSwitch(text,list.value);
    toggle.hidden=!flag;
    jump.title=list.value?'Find this switch in your copy':item.lesson.mechanic;
    if(!flag)return;
    toggle.textContent=flag.enabled?'Turn off & run':'Turn on & run';
    const tip=options.find(([key])=>key===list.value)?.[3];
    toggle.title=(tip?tip+' ':'')+'Changes '+list.value+' to '+!flag.enabled+' and restarts the preview.';
  }
  list.onchange=()=>update(editor().getSource());
  bar.append(list,jump,toggle);
  return {bar,update};
}
function openEditor(key,original,language){
  if(!window.KiteEditor)return toast('Editor unavailable. Open a complete copy of Kite Studio.');
  original=original.replace(/\r\n?/g,'\n');
  const {dialog,tools,inside}=workbench('playground','Local edit');
  const code=node('div','editSlot');
  const canvas=node('div','runSlot');
  const web=language==='html';
  const draft=scratch.get(key);
  let source=draft?.text??original;
  let editor,lastRun=null,create;
  const pending=node('div','runPending');
  const rerun=button('Run changes','bare',()=>render(source));
  pending.append(rerun);pending.hidden=true;
  const refresh=()=>{
    const shown=dialog.classList.contains('showRun');
    canvasToggle.setAttribute('aria-pressed',String(shown));
    canvasToggle.textContent=shown?(innerWidth<980?'Edit code':'Hide preview'):'Preview';
    canvasToggle.title=shown?'Return to the code':'Open the preview with your latest changes';
    pending.hidden=!shown||source===lastRun;
  };
  const change=value=>{
    source=value;
    if(value===original)scratch.delete(key);
    else scratch.set(key,{text:value,base:draft?.base??original});
    if(create)create.disabled=!source.trim()||source.length>900000;
    reset.disabled=value===original;
    lesson?.update(value);
    refresh();
  };
  const render=value=>{
    try{
      const frame=previewFrame(value);
      canvas.replaceChildren(frame,pending);lastRun=value;
      dialog.classList.add('showRun');
      refresh();
      if(innerWidth<980)canvasToggle.focus();
    }catch(e){feedback(e.message)}
  };
  const reset=toolButton('undo','Reset local copy',()=>{
    const resetForm=modal('Reset local copy?','reset');
    resetForm.append(node('p','','This replaces your edits with the current project source.'));
    resetForm.append(button('Reset copy','primary',()=>{
      scratch.delete(key);$('dialog').close();dialog.close();dialog.remove();openEditor(key,original,language);
    }));
    resetForm.append(button('Keep editing','bare',()=>$('dialog').close()));
  });
  reset.id='resetCopy';tools.append(reset);
  const canvasToggle=button('Preview','bare previewSwitch',()=>{
    if(dialog.classList.contains('showRun')){
      dialog.classList.remove('showRun');refresh();editor.focus();
    }else if(source!==lastRun)render(source);
    else{dialog.classList.add('showRun');refresh()}
  });
  canvasToggle.id='toggleRun';canvasToggle.setAttribute('aria-pressed','false');
  if(web)tools.append(canvasToggle);
  if(canRemix()){
    create=button('Remix','outlined',()=>remix({[language]:source}),'copy');
    create.id='createRemix';tools.append(create);
  }
  inside.append(code,canvas);
  const lesson=web&&isDemo(project)&&project.lesson?editLesson(project,()=>editor,render):null;
  editor=window.KiteEditor.open({
    screen:code,source,language,onChange:change,guide:lesson?.bar,viewport:draft?.viewport,
    onClose:value=>{change(value);dialog.close()},
    onExport:value=>exportSource(value,language),
    onPreview:value=>{change(value);if(web)render(value)}
  });
  change(source);
  window.addEventListener('resize',refresh);
  dialog.addEventListener('close',()=>{
    window.removeEventListener('resize',refresh);
    const kept=scratch.get(key);
    if(kept&&kept.text===source)kept.viewport=editor.getViewport();
    editor.destroy();
    const previous=$('openCopy');
    if(previous&&key===project.id+'/'+(project.cpp?'cpp':'html')){
      const focused=document.activeElement===previous;
      const next=editButton();
      previous.replaceWith(next);
      if(focused)next.focus({preventScroll:true});
    }
  });
  if(web&&innerWidth>=980)render(source);
  if(draft&&draft.base!==original)feedback('The project changed. Your earlier local edit is still open.');
}

// A single preview runs at a time. Older projects are only opened on demand.
$('versions').onclick=async()=>{
  if(project.busy||isDemo(project)||!project.versionCount)return;
  const current=project;
  const {dialog,inside,tools}=workbench('versions','Version history');
  const list=node('div','timeList');list.setAttribute('aria-label','Saved versions');
  const picker=node('select','timePicker');
  picker.setAttribute('aria-label','Choose a saved version');
  picker.hidden=true;
  picker.onchange=()=>list.children[picker.selectedIndex]?.click();
  const surface=node('div','timeDisplay');
  const controls=node('div','timeControls'),area=node('div','timeArea');
  surface.append(controls,area);inside.append(list,picker,surface);
  let sequence=0;
  const active=()=>dialog.open&&project===current;
  const info=text=>area.replaceChildren(node('p','empty',text));
  const select=async(item,b)=>{
    const request=++sequence;
    for(const row of list.children)row.setAttribute('aria-pressed',row===b);
    picker.selectedIndex=[...list.children].indexOf(b);
    controls.replaceChildren();tools.replaceChildren();
    info('Opening…');
    try{
      const version=item===current?current:await api('projects/'+current.id+'/versions/'+item.id);
      if(!active()||request!==sequence)return;
      const views=[];
      if(version.html)views.push(['Preview','preview']);
      if(version.html)views.push([version.cpp?'HTML':'Code','html']);
      if(version.cpp)views.push(['C++','cpp']);
      if(version.images?.length)views.push(['Art','image']);
      if(!views.length){info('This version has no preview.');return}
      const save=toolButton('download','Save a copy',()=>{});
      if(canRemix()&&(version.html||version.cpp))tools.append(button('Remix','outlined',()=>remix(version,current.title,version===current?null:version),'copy'));
      tools.append(save);
      area.replaceChildren();
      const image=version.images?.[0];
      for(const [title,kind] of views){
        const panel=node('div','timePanel');
        panel.hidden=true;area.append(panel);
        const choice=button(title,'bare',()=>{
          for(const el of controls.children)el.setAttribute('aria-pressed',el===choice);
          // Keep the active game and code scroll position while inspecting a build.
          for(const el of area.children)el.hidden=el!==panel;
          const label=kind==='image'?'Save picture':kind==='cpp'?'Save C++ source':'Save HTML';
          save.title=label;save.setAttribute('aria-label',label);
          save.onclick=()=>kind==='image'?saveImage(image):exportSource(kind==='preview'?version.html:version[kind],kind,image??null);
          if(panel.firstChild)return;
          if(kind==='preview'){
            try{panel.append(previewFrame(version.html,image??null))}
            catch(e){panel.append(node('p','empty',e.message))}
          }else if(kind==='image')artworkViewer(panel,image);
          else{
            const pre=node('pre');pre.tabIndex=0;
            if(window.KiteSyntax)window.KiteSyntax.render(pre,version[kind],kind);
            else pre.textContent=version[kind];
            panel.append(pre);
          }
        });
        controls.append(choice);
      }
      controls.firstElementChild.click();
    }catch(e){if(active()&&request===sequence)info(e.message)}
  };
  const row=(item,index)=>{
    const b=button('','timeItem',()=>select(item,b));
    const when=new Date(item.modified).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
    const name=item===current?'Current':item.art&&!item.html&&!item.cpp?'Artwork':'Earlier build';
    const title=item.editLabel||item.label||'Version '+index;
    b.title=title;
    picker.append(node('option','',name+' · '+when+' · '+title));picker.hidden=false;
    b.append(node('small','',name+' · '+when),node('strong','',title));
    b.setAttribute('aria-pressed',false);list.append(b);
  };
  info('Loading versions…');
  try{
    const {versions}=await api('projects/'+current.id+'/versions');
    if(!active())return;
    row(current,versions.length+1);
    versions.forEach((v,i)=>row(v,versions.length-i));
    (list.children[1]||list.children[0]).click();
  }catch(e){if(active())info(e.message)}
};
