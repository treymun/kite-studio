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
function openEditor(key,original,language){
  if(!window.KiteEditor)return toast('Editor unavailable. Open a complete copy of Kite Studio.');
  const {dialog,tools,inside}=workbench('playground','Local edit');
  const code=node('div','editSlot');
  const canvas=node('div','runSlot');
  const web=language==='html';
  const draft=scratch.get(key);
  let source=draft?.text??original;
  let editor;
  const change=value=>{
    source=value;
    if(value===original)scratch.delete(key);
    else scratch.set(key,{text:value,base:draft?.base??original});
    const launch=$('createRemix');
    if(launch)launch.disabled=!source.trim()||source.length>900000;
  };
  const render=value=>{
    try{
      const frame=previewFrame(value);
      canvas.replaceChildren(frame);
      dialog.classList.add('showRun');
      canvasToggle.setAttribute('aria-pressed','true');
    }catch(e){feedback(e.message)}
  };
  const reset=toolButton('undo','Reset local copy',()=>{
    const resetForm=modal('Reset local copy?','reset');
    resetForm.append(node('p','','This replaces your edits with the current project source.'));
    resetForm.append(button('Reset copy','primary',()=>{
      scratch.delete(key);$('dialog').close();dialog.close();openEditor(key,original,language);
    }));
    resetForm.append(button('Keep editing','bare',()=>$('dialog').close()));
  });
  reset.id='resetCopy';tools.append(reset);
  const canvasToggle=toolButton('preview','Show or hide preview',()=>{
    const shown=dialog.classList.toggle('showRun');
    canvasToggle.setAttribute('aria-pressed',shown);
    if(!shown)editor.focus();
    else if(!canvas.firstChild)render(source);
  });
  canvasToggle.id='toggleRun';canvasToggle.setAttribute('aria-pressed','false');
  if(web)tools.append(canvasToggle);
  if(canRemix()){
    const create=button('Remix','outlined',()=>remix({[language]:source}),'copy');
    create.id='createRemix';tools.append(create);
  }
  inside.append(code,canvas);
  editor=window.KiteEditor.open({
    screen:code,source,language,onChange:change,
    onClose:value=>{change(value);dialog.close()},
    onExport:value=>exportSource(value,language),
    onPreview:value=>{change(value);if(web)render(value)}
  });
  change(source);
  dialog.addEventListener('close',()=>{
    editor.destroy();
    if($('openCopy')&&key===project.id+'/'+(project.cpp?'cpp':'html')){
      $('openCopy').replaceWith(editButton());
    }
  });
  if(web&&innerWidth>=980)render(source);
  editor.focus();
  if(draft&&draft.base!==original)feedback('The project changed. Your earlier local edit is still open.');
}

// A single preview runs at a time. Older projects are only opened on demand.
$('versions').onclick=async()=>{
  if(project.busy||isDemo(project)||!project.versionCount)return;
  const current=project;
  const {dialog,inside,tools}=workbench('versions','Version history');
  const list=node('div','timeList');list.setAttribute('aria-label','Saved versions');
  const surface=node('div','timeDisplay');
  const controls=node('div','timeControls'),area=node('div','timeArea');
  surface.append(controls,area);inside.append(list,surface);
  let sequence=0;
  const active=()=>dialog.open&&project===current;
  const info=text=>area.replaceChildren(node('p','empty',text));
  const select=async(item,b)=>{
    const request=++sequence;
    for(const row of list.children)row.setAttribute('aria-pressed',row===b);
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
      const save=toolButton('download','Save a copy',()=>{});
      if(canRemix()&&(version.html||version.cpp))tools.append(button('Remix','outlined',()=>remix(version,current.title,version===current?null:version),'copy'));
      tools.append(save);
      for(const [title,kind] of views){
        const choice=button(title,'bare',()=>{
          for(const el of controls.children)el.setAttribute('aria-pressed',el===choice);
          area.replaceChildren();
          const image=version.images?.[0];
          if(kind==='preview'){
            try{area.append(previewFrame(version.html,version.images?.[0]??null))}catch(e){info(e.message)}
          }else if(kind==='image')artworkViewer(area,image);
          else{
            const pre=node('pre');pre.tabIndex=0;
            if(window.KiteSyntax)window.KiteSyntax.render(pre,version[kind],kind);
            else pre.textContent=version[kind];
            area.append(pre);
          }
          save.onclick=()=>kind==='image'?saveImage(image):exportSource(kind==='preview'?version.html:version[kind],kind,image??null);
        });
        controls.append(choice);
      }
      if(views.length)controls.firstElementChild.click();else info('This version has no preview.');
    }catch(e){if(active()&&request===sequence)info(e.message)}
  };
  const row=(item,index)=>{
    const b=button('','timeItem',()=>select(item,b));
    const when=new Date(item.modified).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
    const name=item===current?'Current':item.art&&!item.html&&!item.cpp?'Artwork':'Earlier build';
    b.append(node('small','',name+' · '+when),node('strong','',item.editLabel||item.label||'Version '+index));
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
