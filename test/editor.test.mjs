import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source=readFileSync(new URL('../web/editor.js',import.meta.url),'utf8')
const syntax=readFileSync(new URL('../web/syntax.js',import.meta.url),'utf8')
const workbench=readFileSync(new URL('../web/workbench.js',import.meta.url),'utf8')

// Tiny local DOM with a deterministic timer queue. Exercise the exported API
// without accessing the Windows clipboard, filesystem or host application.
function fixture(initial,language='html',highlight=true){
  const log=[],timers=new Map(),commands=[],observers=[]
  let timer=0
  class Element{
    constructor(tag){
      this.tagName=tag.toUpperCase()
      this.childNodes=[];this.hidden=false;this.value='';this.content=''
      this.selectionStart=this.selectionEnd=this.scrollTop=this.scrollLeft=0
      this.clientHeight=320;this.clientWidth=600;this.offsetLeft=0;this.offsetWidth=14
      this.style={setProperty:(k,v)=>this.style[k]=v}
    }
    get ownerDocument(){return doc}
    get children(){return this.childNodes.filter(c=>c.tagName!=='#TEXT')}
    get firstChild(){return this.childNodes[0]}
    get firstElementChild(){return this.children[0]}
    set textContent(s){this.childNodes=[];this.content=String(s)}
    get textContent(){return this.content+this.childNodes.map(c=>c.textContent).join('')}
    append(...items){
      for(const c of items){
        if(c.tagName==='#FRAGMENT'){this.append(...c.childNodes);continue}
        if(c.parent)c.remove()
        c.parent=this;this.childNodes.push(c)
      }
    }
    replaceChildren(...items){this.textContent='';this.append(...items)}
    remove(){if(this.parent)this.parent.childNodes=this.parent.childNodes.filter(c=>c!==this)}
    setAttribute(k,v){this[k]=v}
    focus(){doc.activeElement=this}
    select(){this.setSelectionRange(0,this.value.length)}
    setSelectionRange(a,b,dir='none'){this.selectionStart=a;this.selectionEnd=b;this.selectionDirection=dir}
    setRangeText(s,a,b){this.value=this.value.slice(0,a)+s+this.value.slice(b);this.setSelectionRange(a+s.length,a+s.length)}
    lookup(id){
      if(this.id===id||this.className===id)return this
      for(const c of this.children){const result=c.lookup(id);if(result)return result}
    }
  }
  const screen=new Element('div'),frame=new Element('iframe'),sourcePanel=new Element('div')
  frame.hidden=true;screen.append(frame);screen.append(sourcePanel)
  const doc={createElement:tag=>new Element(tag),createDocumentFragment:()=>new Element('#fragment'),
    createTextNode(text){const node=new Element('#text');node.textContent=text;return node}}
  doc.execCommand=(cmd,_,content)=>{
    commands.push(cmd)
    if(cmd!=='insertText'&&cmd!=='delete')return true
    const field=doc.activeElement
    field.setRangeText(content,field.selectionStart,field.selectionEnd)
    field.oninput()
    return true
  }
  const clipboard={writeText:async s=>log.push(['copy',s])}
  const env={
    window:{},document:doc,navigator:{clipboard},
    setTimeout:f=>{timers.set(++timer,f);return timer},clearTimeout:id=>timers.delete(id),
    ResizeObserver:class{
      constructor(cb){this.resize=cb;observers.push(this)}
      observe(){}
      disconnect(){this.off=true}
    }
  }
  if(highlight)runInNewContext(syntax,env)
  runInNewContext(source,env)
  const open=s=>env.window.KiteEditor.open({
    screen,language,source:s,
    onChange:s=>log.push(['change',s]),onClose:s=>log.push(['close',s]),
    onPreview:s=>log.push(['run',s]),onExport:s=>log.push(['save',s])
  })
  const api=open(initial),get=id=>screen.lookup(id),root=get('kite-editor'),field=get('editSource'),query=get('editQuery')
  const enter=(s,input=field)=>{
    input.value=s;input.setSelectionRange(s.length,s.length)
    input.oninput()
  }
  const click=id=>get('edit'+id).onclick()
  const key=(key,opts={},target=field)=>{
    let handled=false,stopped=false
    root.onkeydown({key,target,preventDefault(){handled=true},stopPropagation(){stopped=true},...opts})
    assert.equal(handled,stopped)
    return handled
  }
  const flush=()=>{for(const [id,f] of timers){timers.delete(id);f()}}
  return {api,screen,field,query,get,open,frame,doc,log,commands,timers,flush,observers,clipboard,key,click,enter,env}
}

function deskFixture(html,width=1200){
  const g=fixture('')
  g.api.destroy()
  const {env,doc}=g
  const node=(tag,cls='',text='')=>{
    const el=doc.createElement(tag)
    el.className=cls;el.textContent=text
    const classes=new Set(cls.split(' ')),handlers={}
    el.classList={add:key=>classes.add(key),remove:key=>classes.delete(key),contains:key=>classes.has(key)}
    el.addEventListener=(key,fn)=>(handlers[key]??=[]).push(fn)
    el.showModal=()=>{el.open=true}
    el.close=()=>{el.open=false;for(const fn of handlers.close||[])fn()}
    el.click=()=>{if(!el.disabled)return el.onclick?.()}
    el.querySelector=selector=>el.lookup(selector.slice(1))
    return el
  }
  const button=(text,cls,action)=>Object.assign(node('button',cls,text),{onclick:action})
  const project={id:'fixture',title:'Project',html,versionCount:1}
  doc.body=node('body')
  const byId=id=>doc.body.lookup(id)
  for(const id of ['versions','remix'])doc.body.append(Object.assign(node('button'),{id}))
  Object.assign(env,{
    node,button,$:byId,project,innerWidth:width,connected:()=>false,isDemo:()=>false,
    toolButton:(_,label,fn)=>button(label,'icon',fn),localPage:text=>'sandbox '+text
  })
  const watchers=new Set()
  env.window.addEventListener=(_,fn)=>watchers.add(fn)
  env.window.removeEventListener=(_,fn)=>watchers.delete(fn)
  const desk=runInNewContext(workbench+'\n;({openEditor,scratch,demoSwitch,endInspection})',env)
  return {...g,...desk,watchers,project,byId,openCopy:()=>desk.openEditor('fixture/html',project.html,'html')}
}

test('the narrow editor preserves a running preview until a change and reopens the newest draft',()=>{
  const g=deskFixture('one\r\ntwo',380)
  const $=g.byId
  g.openCopy()
  const flip=$('toggleRun'),canvas=$('runSlot')
  assert.equal(flip.textContent,'Preview')
  assert.equal(g.scratch.size,0)
  flip.click()
  const frame=canvas.firstChild
  assert.equal(frame.srcdoc,'sandbox one\ntwo')
  assert.equal(frame.sandbox,'allow-scripts')
  assert.equal(flip.textContent,'Edit code')
  flip.click();flip.click()
  assert.equal(canvas.firstChild,frame)
  flip.click()
  g.enter('edited',$('editSource'))
  flip.click()
  assert.equal(canvas.firstChild.srcdoc,'sandbox edited')
  assert.equal(g.project.html,'one\r\ntwo')
  g.endInspection()
  assert.equal(g.watchers.size,0)
  g.openCopy()
  assert.equal($('editSource').value,'edited')
  g.enter('one\ntwo',$('editSource'))
  assert.equal(g.scratch.size,0)
  assert.equal($('resetCopy').disabled,true)
})

test('the desktop preview shows pending edits and runs only on request',()=>{
  const g=deskFixture('first'),$=g.byId
  g.openCopy()
  const canvas=$('runSlot'),pending=$('runPending')
  g.enter('next',$('editSource'))
  assert.equal(canvas.firstChild.srcdoc,'sandbox first')
  assert.equal(pending.hidden,false)
  pending.firstChild.click()
  assert.equal(canvas.firstChild.srcdoc,'sandbox next')
  assert.equal(pending.hidden,true)
  assert.equal(g.project.html,'first')
})

test('saving exports the latest edit before Run and uses the selected revision’s own artwork',async()=>{
  const g=deskFixture('first'),$=g.byId,exports=[]
  g.project.images=[{name:'current'}]
  g.env.download=(file,ext)=>exports.push([file.source,file.art?.name,ext])
  // The operating system's save dialog and Blob serialization are outside this fixture.
  runInNewContext('htmlExport=(source,art)=>({source,art})',g.env)
  g.openCopy()
  g.enter('unsaved changes',$('editSource'))
  await $('editSave').onclick()
  assert.deepEqual(exports,[['unsaved changes','current','.html']])
  assert.equal($('runSlot').firstChild.srcdoc,'sandbox first')
  g.endInspection()
  g.env.api=path=>path.endsWith('versions')?{versions:[{id:'v1'}]}:{html:'older',images:[{name:'old'}]}
  await $('versions').click()
  await Promise.resolve()
  $('deskTools').firstChild.click()
  assert.deepEqual(exports[1],['older','old','.html'])
})

test('resume restores selection and scroll even after a phone hides the editor',()=>{
  const g=deskFixture('first',360),$=g.byId
  g.env.window.matchMedia=()=>({matches:true})
  g.openCopy()
  const field=$('editSource')
  assert.notEqual(g.doc.activeElement,field,'opening a demo on touch should leave the keyboard closed')
  g.enter('0123456789'.repeat(80)+'\nhello',field)
  field.setSelectionRange(570,575,'backward')
  field.scrollLeft=4000;field.scrollTop=13
  field.onscroll()
  $('toggleRun').click()
  field.clientHeight=field.clientWidth=field.scrollTop=field.scrollLeft=0
  field.onscroll()
  g.endInspection()
  g.openCopy()
  const restored=$('editSource')
  assert.equal(restored.selectionStart,570)
  assert.equal(restored.selectionEnd,575)
  assert.equal(restored.selectionDirection,'backward')
  assert.equal(restored.scrollLeft,4000)
  assert.equal(restored.scrollTop,13)
})

test('all nine lessons jump to mechanics and change exactly one boolean with native undo',()=>{
  const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8')
  const demos=runInNewContext(app.slice(app.indexOf('const vault='),app.indexOf('const isDemo='))+'\n;demos')
  assert.equal(demos.length,9)
  for(const item of demos){
    const file=item.id==='sample'?'starcatcher':item.id
    const source=readFileSync(new URL('../web/'+file+'.html',import.meta.url),'utf8').replaceAll('\r\n','\n')
    const g=deskFixture(source),$=g.byId
    g.env.isDemo=()=>true
    Object.assign(g.project,{options:item.options,lesson:item.lesson})
    g.openCopy()
    const [list,jump,toggle]=$('editLesson').children,field=$('editSource')
    assert.equal(list.children.length,4,file)
    for(const option of list.children){
      list.value=option.value;list.onchange()
      jump.click()
      const found=field.value.slice(field.selectionStart,field.selectionEnd)
      if(!option.value){
        assert.equal(found,item.lesson.find,file)
        assert.equal(toggle.hidden,true)
        continue
      }
      assert.match(found,/^(true|false)$/,file)
      const original=field.value
      const changed=original.replace(option.value+'='+found,option.value+'='+(found==='false'))
      assert.notEqual(changed,original,file)
      toggle.click()
      assert.equal(g.commands.at(-1),'insertText')
      assert.equal(field.value,changed,file)
      assert.equal($('runSlot').firstChild.srcdoc,'sandbox '+changed)
      assert.equal(g.project.html,source)
    }
    g.endInspection()
  }
})

test('guide switches ignore unrelated assignments and manual expressions',()=>{
  const {demoSwitch}=deskFixture('')
  for(const text of ['// let scarf=false','scarf=false','let scarf=true && allowed','let scarf=trueish','let other_scarf=false']){
    assert.equal(demoSwitch(text,'scarf'),null)
  }
})

test('history keeps the game and code position across tabs and ignores an older request',async()=>{
  const g=deskFixture('current'),$=g.byId
  let resolve
  g.env.api=path=>path.endsWith('versions')?{versions:[{id:'v1',label:'First'}]}:new Promise(r=>{resolve=r})
  await $('versions').click()
  const picker=$('timePicker')
  assert.equal(picker.selectedIndex,1)
  picker.selectedIndex=0;picker.onchange()
  resolve({html:'stale'})
  await Promise.resolve()
  const area=$('timeArea'),[preview,code]=area.children
  assert.equal(preview.firstChild.srcdoc,'sandbox current')
  const frame=preview.firstChild
  $('timeControls').children[1].click()
  code.firstChild.scrollTop=220
  assert.equal(preview.hidden,true)
  $('timeControls').children[0].click()
  assert.equal(preview.firstChild,frame)
  assert.equal(preview.hidden,false)
  $('timeControls').children[1].click()
  assert.equal(code.firstChild.scrollTop,220)
})

test('draft edits stay local, dispatch once and leave the parked preview intact',async()=>{
  const text='<script>throw new Error("fixture")</script>\n<style>.app{}</style>'
  const g=fixture(text)
  assert.equal(g.field.value,text)
  assert.equal(g.doc.activeElement,g.field)
  assert.equal(g.screen.children[0],g.frame)
  assert.equal(g.screen.children.length,2)
  assert.equal(g.get('ke-position').textContent,'Ln 1, Col 1  /  2 lines')
  const value=text+'\n<title>New</title>'
  g.enter(value);g.field.oninput()
  assert.equal(g.api.getSource(),value)
  assert.deepEqual(g.log,[['change',value]])
  assert.equal(g.key('Enter',{ctrlKey:true}),true)
  assert.equal(g.key('s',{metaKey:true}),true)
  await g.click('Copy')
  g.click('Done')
  assert.deepEqual(g.log.slice(1),['run','save','copy','close'].map(event=>[event,value]))
  assert.ok(g.timers.size)
  g.api.destroy();g.api.destroy()
  assert.equal(g.observers[0].off,true)
  assert.equal(g.timers.size,0)
  assert.deepEqual(g.screen.children,[g.frame])
})

test('a C++ copy can be saved and copied but never run in the browser',async()=>{
  const g=fixture('int main(){}','C++')
  assert.equal(g.get('editRun'),undefined)
  assert.equal(g.key('Enter',{ctrlKey:true}),false)
  await g.click('Save')
  g.clipboard.writeText=async()=>{throw Error('blocked')}
  await g.click('Copy')
  assert.equal(g.field.selectionEnd,g.field.value.length)
  assert.match(g.get('ke-notice').textContent,/Ctrl\+C/)
  assert.deepEqual(g.log,[['save','int main(){}']])
  g.open('int i;')
  assert.equal(g.observers[0].off,true)
  assert.equal(g.timers.size,0)
  assert.equal(g.screen.children.length,2)
})

test('indentation uses one native command, keeps selection direction, and skips a trailing line boundary',()=>{
  const g=fixture('one\ntwo\nthree')
  g.field.setSelectionRange(0,8,'backward')
  g.key('Tab')
  assert.equal(g.field.value,'  one\n  two\nthree')
  assert.deepEqual(g.commands,['insertText'])
  assert.equal(g.log.length,1)
  assert.equal(g.field.selectionDirection,'backward')
  assert.equal(g.field.selectionStart,2)
  assert.equal(g.field.selectionEnd,12)
  g.key('Tab',{shiftKey:true})
  assert.equal(g.field.value,'one\ntwo\nthree')
  assert.equal(g.field.selectionStart,0)
  assert.equal(g.field.selectionEnd,8)
  assert.equal(g.key('z',{ctrlKey:true}),false)
  assert.equal(g.key('y',{ctrlKey:true}),false)
  g.click('Undo');g.click('Redo')
  assert.deepEqual(g.commands.slice(-2),['undo','redo'])
  g.doc.execCommand=undefined
  g.field.setSelectionRange(2,2);g.key('Tab')
  assert.equal(g.field.value,'on  e\ntwo\nthree')
  assert.equal(g.field.selectionStart,4)
  assert.equal(g.log.length,3)
  g.enter('\tfoo\n bar')
  g.field.select();g.key('Tab',{shiftKey:true})
  assert.equal(g.field.value,'foo\nbar')
})

test('Escape exits find before releasing Tab, and IME composition is never intercepted',()=>{
  const g=fixture('alpha')
  assert.equal(g.key('Tab',{isComposing:true}),false)
  assert.equal(g.key('Enter',{ctrlKey:true,isComposing:true}),false)
  assert.equal(g.key('s',{ctrlKey:true,altKey:true}),false)
  g.key('f',{ctrlKey:true})
  assert.equal(g.doc.activeElement,g.query)
  g.key('Escape',{},g.query)
  assert.equal(g.doc.activeElement,g.field)
  g.key('Escape')
  assert.equal(g.key('Tab'),false)
  g.key('Escape');g.key('Shift',{shiftKey:true})
  assert.equal(g.key('Tab',{shiftKey:true}),false)
  assert.equal(g.field.value,'alpha')
  assert.equal(g.key('Tab'),true)
})

test('find is literal, offset-safe, case insensitive, cyclic and does not edit the document',()=>{
  const needle='[.*+?^$()|{}\\]'
  const value='İ_test\n'+needle+'\nAlpha\nalpha\n'+needle
  const g=fixture(value)
  g.click('Find');g.enter(needle,g.query)
  assert.equal(g.get('ke-results').textContent,'1 / 2')
  assert.equal(g.field.selectionStart,value.indexOf(needle))
  g.key('Enter',{shiftKey:true},g.query)
  assert.equal(g.field.selectionStart,value.lastIndexOf(needle))
  g.key('F3')
  assert.equal(g.field.selectionStart,value.indexOf(needle))
  g.enter('ALPHA',g.query);g.click('Next')
  assert.equal(g.field.selectionStart,value.indexOf('alpha'))
  g.enter('missing',g.query)
  assert.equal(g.get('ke-results').textContent,'No results')
  assert.equal(g.get('editPrev').disabled,true)
  assert.deepEqual(g.log,[])
})

test('large files render only visible line numbers, debounce searches and drop stale work on close',()=>{
  const g=fixture('abc\n'.repeat(45000)+'needle')
  assert.equal(g.get('ke-layer').hidden,true)
  g.field.scrollTop=45000*21
  g.field.onscroll()
  assert.match(g.get('ke-lines').textContent,/45001/)
  assert.ok(g.get('ke-lines').textContent.length<160)
  g.click('Find');g.enter('abc',g.query);g.enter('needle',g.query)
  assert.equal(g.timers.size,1)
  g.flush()
  assert.equal(g.field.selectionStart,180000)
  assert.match(g.get('ke-position').textContent,/Ln 45001, Col 7/)
  g.enter('different',g.query)
  g.api.destroy()
  assert.equal(g.timers.size,0)
})

test('HTML and C++ highlighting normalize newlines without interpreting pasted source',()=>{
  const g=fixture('<h1>Hello</h1>\r\n<style>h1{color:#aff}</style>\r</script>\r\n')
  assert.equal(g.field.value,'<h1>Hello</h1>\n<style>h1{color:#aff}</style>\n</script>\n')
  assert.equal(g.get('ke-colors').textContent,g.field.value)
  assert.equal(g.get('ke-layer').hidden,false)
  assert.equal(g.get('tok-tag').textContent,'<h1')
  assert.equal(g.get('tok-attr').textContent,'color')
  assert.equal(g.get('ke-full').textContent,'Local draft · Save before closing')
  g.enter('<h1>Edited with 🐈</h1>\n<script>alert(1)</script>')
  assert.equal(g.get('ke-colors').textContent,g.field.value)
  g.flush()
  assert.equal(g.get('ke-colors').textContent,g.field.value)
  assert.equal(g.get('tok-fn').textContent,'alert')
  assert.equal(g.log.length,1)
  const cpp=fixture('int main() {\n  return 42;\n}','cpp')
  assert.equal(cpp.get('ke-colors').textContent,cpp.field.value)
  assert.equal(cpp.get('tok-type').textContent,'int')
  assert.equal(cpp.get('tok-keyword').textContent,'return')
})

test('every bundled game opens highlighted in the live editor without copying all lines into the visible layer',()=>{
  for(const file of ['starcatcher','ink','orbit','vault','ridge','signal','farm','wreck','ember']){
    const source=readFileSync(new URL('../web/'+file+'.html',import.meta.url),'utf8').replaceAll('\r\n','\n')
    const g=fixture(source)
    assert.equal(g.get('ke-layer').hidden,false,file)
    assert.ok(g.get('ke-colors').textContent.split('\n').length<40)
    assert.equal(g.api.getSource(),source)
  }
})

test('color window tracks scroll, edits and resize without rebuilding an entire document',()=>{
  const rows=Array.from({length:160},(_,i)=>'<p>Row '+i+'</p>')
  const g=fixture(rows.join('\n')),mirror=g.get('ke-colors')
  g.field.scrollTop=21*100+11
  g.field.scrollLeft=56;g.field.onscroll()
  assert.equal(mirror.style.left,'-45px')
  assert.equal(g.get('ke-lines').style.top,'0px')
  assert.equal(mirror.style.top,'-168px')
  assert.equal(mirror.textContent.split('\n')[8],rows[100])
  assert.ok(mirror.textContent.split('\n').length<40)
  g.field.clientWidth=324;g.field.clientHeight=81;g.observers[0].resize()
  assert.equal(g.get('ke-layer').style.width,'324px')
  assert.equal(g.get('ke-rail').style.height,'81px')
  g.enter(['<div>Before</div>',...rows].join('\n'))
  assert.equal(mirror.textContent.split('\n')[8],rows[99])
  g.flush()
  assert.equal(mirror.textContent.split('\n')[8],rows[99])
})

test('composition, pathological lines and missing or mismatched renderers use the native text',()=>{
  const g=fixture('<a>link</a>')
  g.field.oncompositionstart()
  assert.equal(g.get('ke-layer').hidden,true)
  g.enter('<a>新</a>');g.flush()
  assert.equal(g.get('ke-layer').hidden,true)
  g.field.oncompositionend();g.flush()
  assert.equal(g.get('ke-colors').textContent,g.field.value)
  g.env.getComputedStyle=el=>({lineHeight:'21px',paddingLeft:'11px',paddingTop:'11px',fontSize:el===g.field?'14px':'12px'})
  g.observers[0].resize()
  assert.equal(g.get('ke-layer').hidden,true)
  delete g.env.getComputedStyle
  g.enter('<p>'+'.'.repeat(9000)+'</p>');g.flush()
  assert.equal(g.get('ke-layer').hidden,true)
  g.env.window.KiteSyntax={render(el){el.textContent='incorrect'}}
  g.enter('<p>new</p>');g.flush()
  assert.equal(g.get('ke-layer').hidden,true)
  assert.equal(g.api.getSource(),'<p>new</p>')
  const plain=fixture('int n;','cpp',false)
  assert.equal(plain.get('ke-layer').hidden,true)
  assert.equal(plain.field.value,'int n;')
})
