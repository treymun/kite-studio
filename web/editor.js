// Local scratchpad. The textarea owns all edits, selection and undo history.
;(()=>{
  'use strict'
  const mounted=new WeakMap()
  const paths={
    done:'M10 5l-7 7 7 7M4 12h17', undo:'M9 4L3 10l6 6M4 10h10a6 6 0 0 1 6 6v3',
    redo:'M15 4l6 6-6 6M20 10H10a6 6 0 0 0-6 6v3',
    find:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0zm-2 5.5 5 5',
    save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    copy:'M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM3 15V5a2 2 0 0 1 2-2h11',
    run:'M6 4l13 8-13 8Z',prev:'M5 15l7-7 7 7',next:'M5 9l7 7 7-7',hide:'M6 6l12 12M6 18 18 6',
    local:'M3 4h18v13H3ZM9 21h6m-3-4v4'
  }
  function icon(key){
    return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[key]+'"/></svg>'
  }
  function node(parent,tag,name='',text=''){
    const n=document.createElement(tag)
    n.className=name;n.textContent=text;parent.append(n)
    return n
  }
  // Find the first entry greater than a given offset in a sorted index.
  function after(list,offset){
    let l=0,r=list.length
    while(l<r){const mid=(l+r)>>>1;if(list[mid]<=offset)l=mid+1;else r=mid}
    return l
  }
  function open({screen,source='',language='html',onPreview,onExport,onClose,onChange,guide,viewport}){
    mounted.get(screen)?.destroy()
    for(const child of [...screen.children])if(!child.hidden)child.remove()
    const html=/^(?:html?|text\/html|index\.html)$/i.test(language)
    const root=node(screen,'div','kite-editor')
    root.setAttribute('role','region');root.setAttribute('aria-label','Local code editor')
    const tools=node(root,'div','ke-tools')
    function button(parent,key,label,action,shortcut='',text=''){
      const b=node(parent,'button','ke-action')
      b.type='button';b.id='edit'+key[0].toUpperCase()+key.slice(1)
      b.setAttribute('aria-label',label)
      b.title=label+(shortcut?' ('+shortcut.replace('Control','Ctrl')+')':'')
      if(shortcut)b.setAttribute('aria-keyshortcuts',shortcut)
      b.innerHTML=icon(key)
      if(text)node(b,'span','',text)
      b.onclick=action
      return b
    }
    button(tools,'done','Done editing',()=>onClose?onClose(field.value):destroy(),'','Done')
    node(tools,'span','ke-filename',html?'index.html':'main.cpp')
    node(tools,'div','ke-spacer')
    for(const key of ['undo','redo']){
      button(tools,key,key==='undo'?'Undo':'Redo',()=>{
        field.focus();document.execCommand?.(key)
      },key==='undo'?'Control+Z':'Control+Y')
    }
    const find=button(tools,'find','Find in copy',()=>toggleFind(search.hidden),'Control+F')
    find.setAttribute('aria-expanded','false')
    button(tools,'copy','Copy code',copy)
    if(onExport)button(tools,'save','Save a file',save,'Control+S','Save')
    if(html&&onPreview)button(tools,'run','Run preview',()=>onPreview(field.value),'Control+Enter','Run')
    if(guide)root.append(guide)

    const search=node(root,'div','ke-search')
    search.hidden=true
    const query=node(search,'input')
    query.id='editQuery';query.placeholder='Find in this copy';query.autocomplete='off';query.spellcheck=false
    query.setAttribute('aria-label','Find in this copy')
    const total=node(search,'span','ke-results')
    total.setAttribute('role','status')
    const prev=button(search,'prev','Previous match',()=>move(-1),'Shift+F3')
    const next=button(search,'next','Next match',()=>move(1),'F3')
    button(search,'hide','Close find',()=>toggleFind(false),'Escape')

    const body=node(root,'div','ke-body')
    const rail=node(body,'div','ke-rail')
    rail.setAttribute('aria-hidden','true')
    const lines=node(rail,'div','ke-lines')
    const active=node(rail,'div','ke-active')
    const pane=node(body,'div','ke-pane')
    const layer=node(pane,'div','ke-layer')
    layer.hidden=true;layer.setAttribute('aria-hidden','true')
    const mirror=node(layer,'div','ke-colors')
    // Only the selected match gets a background when the search field has
    // focus. Measure the real font, including tabs and non-Latin characters.
    const marker=node(pane,'div','ke-marker')
    marker.hidden=true;marker.setAttribute('aria-hidden','true')
    const prefix=node(marker,'span'),hit=node(marker,'span','ke-hit')
    const field=node(pane,'textarea')
    field.id='editSource';field.wrap='off';field.spellcheck=false;field.autocomplete='off'
    field.setAttribute('autocapitalize','off');field.setAttribute('autocorrect','off')
    field.setAttribute('aria-label',(html?'HTML':'C++')+' local copy')
    field.setAttribute('aria-describedby','editInstructions')
    field.value=String(source??'').replace(/\r\n?/g,'\n')
    const foot=node(root,'div','ke-foot')
    const local=node(foot,'div','ke-local')
    local.innerHTML=icon('local')
    node(local,'span','ke-short','Save to keep')
    node(local,'span','ke-full','Local draft · Save before closing')
    const notice=node(foot,'span','ke-notice')
    notice.setAttribute('role','status')
    const position=node(foot,'span','ke-position')
    const hint=node(root,'div','ke-sr','Tab indents two spaces. Shift+Tab outdents. Press Escape then Tab to leave the editor. Control+F finds text. Save the local draft before closing.')
    hint.id='editInstructions'

    let value=field.value,starts=[],results=[],index=-1,matchLine=0,anchor=0
    let lastView=viewport
    let tabOut=false,timer,disposed=false,observer,searchTimer,needsSearch=false
    let colored=null,colorTimer,composing=false,longest=0,firstRow=-1,endRow=-1
    const rowHeight=21,padding=11
    body.style.setProperty('--ke-row',rowHeight+'px')
    body.style.setProperty('--ke-pad',padding+'px')
    function measure(){
      starts=[0];longest=0
      let at=-1
      while((at=value.indexOf('\n',at+1))!==-1){
        longest=Math.max(longest,at-starts[starts.length-1])
        starts.push(at+1)
      }
      longest=Math.max(longest,value.length-starts[starts.length-1])
      rail.style.width=(Math.max(2,String(starts.length).length)+2.6)+'ch'
    }
    function plain(){
      layer.hidden=true;mirror.textContent='';colored=null;firstRow=-1
    }
    function aligned(){
      if(typeof getComputedStyle!=='function')return true
      const a=getComputedStyle(field),b=getComputedStyle(mirror)
      return parseFloat(a.lineHeight)===rowHeight&&parseFloat(a.paddingLeft)===padding&&
        parseFloat(a.paddingTop)===padding&&['fontFamily','fontSize','fontWeight','fontStyle',
          'lineHeight','letterSpacing','tabSize'].every(key=>a[key]===b[key])
    }
    // Tokenize once after a typing burst, keeping the full tree offscreen.
    // Project only visible rows and a small scroll buffer into the editor.
    function colorize(now=false){
      clearTimeout(colorTimer);firstRow=-1
      if(disposed||composing||!window.KiteSyntax?.render||!value||value.length>210000||
         starts.length>4600||longest>8192||/[\u0590-\u08ff\u202a-\u202e\u2066-\u2069]/.test(value)){
        plain();return
      }
      if(!now){colorTimer=setTimeout(()=>colorize(true),160);return}
      try{
        const view=document.createElement('div')
        window.KiteSyntax.render(view,value,html?'html':'cpp')
        if(view.textContent!==value||view.children.length!==starts.length||!aligned()){plain();return}
        colored=Array.from(view.children)
        paint()
      }catch{plain()}
    }
    function project(first,last,top,height,width){
      if(!colored||!width||!height){layer.hidden=true;return}
      if(firstRow<0||first<firstRow||last>endRow){
        firstRow=Math.max(0,first-8);endRow=Math.min(last+8,starts.length)
        const block=document.createDocumentFragment()
        for(let i=firstRow;i<endRow;i++){
          const s=value.slice(starts[i],starts[i+1]===undefined?value.length:starts[i+1]-1)
          // During a burst, changed lines remain plain until the next pass.
          const row=colored[i]
          block.append(row?.textContent===s?row:document.createTextNode(s))
          if(i+1<endRow)block.append(document.createTextNode('\n'))
        }
        mirror.replaceChildren(block)
      }
      layer.style.width=width+'px';layer.style.height=height+'px'
      mirror.style.top=(padding+firstRow*rowHeight-top)+'px'
      mirror.style.left=(padding-field.scrollLeft)+'px'
      layer.hidden=false
    }
    function paint(){
      if(disposed)return
      const cursor=field.selectionDirection==='backward'?field.selectionStart:field.selectionEnd
      const line=after(starts,cursor)-1,top=field.scrollTop
      const height=field.clientHeight,width=field.clientWidth
      // The phone preview temporarily hides the editor. Do not replace the
      // last visible position with zeroes when its dimensions collapse.
      if(width&&height)lastView={top,left:field.scrollLeft,start:field.selectionStart,
        end:field.selectionEnd,direction:field.selectionDirection}
      const first=Math.min(starts.length-1,Math.max(0,Math.floor((top-padding)/rowHeight)))
      const last=Math.min(starts.length,first+Math.ceil(height/rowHeight)+2)
      const y=i=>(padding+i*rowHeight-top)+'px'
      let list=''
      for(let i=first;i<last;i++)list+=(i===line?'':i+1)+'\n'
      if(lines.textContent!==list)lines.textContent=list
      rail.style.height=height+'px'
      lines.style.top=y(first);active.style.top=y(line);active.textContent=line+1
      pane.style.setProperty('--ke-y',y(line))
      position.textContent='Ln '+(line+1)+', Col '+(cursor-starts[line]+1)+'  /  '+starts.length+(starts.length===1?' line':' lines')
      project(first,last,top,height,width)
      if(!marker.hidden){
        marker.style.top=y(matchLine)
        marker.style.left=(padding-field.scrollLeft)+'px'
      }
    }
    function announce(text){
      if(disposed)return
      clearTimeout(timer)
      notice.textContent=text;local.hidden=true
      timer=setTimeout(()=>{notice.textContent='';local.hidden=false},2600)
    }
    async function copy(){
      try{
        await navigator.clipboard.writeText(field.value);announce('Code copied')
      }catch{
        if(disposed)return
        field.focus();field.select();announce('Select Copy or press Ctrl+C')
      }
    }
    async function save(){
      try{await onExport(field.value)}
      catch{announce('Couldn’t save this file')}
    }
    function changed(){
      if(disposed||value===field.value)return
      value=field.value
      measure();colorize();marker.hidden=true
      if(!search.hidden){
        anchor=field.selectionStart
        scheduleSearch(false)
      }
      paint()
      onChange?.(value)
    }

    function reveal(start,end){
      matchLine=after(starts,start)-1
      prefix.textContent=value.slice(starts[matchLine],start)
      hit.textContent=value.slice(start,end)
      field.setSelectionRange(start,end)
      const y=padding+matchLine*rowHeight
      if(y<field.scrollTop+padding||y+rowHeight>field.scrollTop+field.clientHeight-padding){
        field.scrollTop=Math.max(0,y-field.clientHeight*.43)
      }
      const x=hit.offsetLeft+padding
      if(x<field.scrollLeft+padding||x+hit.offsetWidth>field.scrollLeft+field.clientWidth-padding){
        field.scrollLeft=Math.max(0,x-field.clientWidth*.18)
      }
      paint()
    }
    // Lessons select the actual code and use the same undo history as typing.
    function selectRange(start,end,replacement){
      if(disposed||start<0||end>value.length||start>=end||composing)return false
      if(!search.hidden)toggleFind(false)
      field.focus()
      marker.hidden=false
      reveal(start,end)
      marker.hidden=true
      if(replacement!==undefined){
        insert(replacement,start,end)
        changed()
        marker.hidden=false
        reveal(start,start+replacement.length)
        marker.hidden=true
      }
      return true
    }
    function show(i){
      const count=results.length
      index=i<0||!count?-1:i%count
      prev.disabled=next.disabled=!count
      total.textContent=!query.value?'':!count?'No results':(index<0?'':(index+1)+' / ')+count
      marker.hidden=index<0
      if(index<0)return
      const start=results[index]
      reveal(start,start+query.value.length)
    }
    function match(jump){
      clearTimeout(searchTimer);needsSearch=false;results=[]
      // Literal search. The native match offsets preserve the source index
      // even when a Unicode character would change length when lowercased.
      if(query.value){
        const re=new RegExp(query.value.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&'),'giu')
        let m
        while((m=re.exec(value)))results.push(m.index)
      }
      show(jump?after(results,anchor-1):-1)
    }
    function scheduleSearch(jump){
      clearTimeout(searchTimer)
      if(value.length<120000||!query.value){match(jump);return}
      needsSearch=true;marker.hidden=true
      searchTimer=setTimeout(()=>match(jump),90)
    }
    function move(dir){
      if(needsSearch)match(false)
      if(!results.length)return
      const start=field.selectionStart,count=results.length
      const i=index>=0&&start===results[index]?index+dir:
        dir>0?after(results,start-1):after(results,start-1)-1
      show((i+count)%count)
    }
    function toggleFind(open){
      search.hidden=!open;find.setAttribute('aria-expanded',String(open))
      if(open){
        anchor=field.selectionStart
        const chosen=value.slice(anchor,Math.min(anchor+129,field.selectionEnd))
        if(chosen&&chosen.length<=128&&!chosen.includes('\n'))query.value=chosen
        query.focus();query.select();match(true)
      }else{
        clearTimeout(searchTimer);needsSearch=false;results=[];marker.hidden=true
        prefix.textContent=hit.textContent=''
        field.focus()
      }
      paint()
    }

    function insert(text,start,end){
      // WebView2 records a single edit in the native Ctrl+Z history.
      if(!document.execCommand?.(text?'insertText':'delete',false,text)){
        field.setRangeText(text,start,end,'end')
      }
    }
    function indent(outdent){
      const a=field.selectionStart,b=field.selectionEnd,direction=field.selectionDirection
      let start=a,end=b,text='  ',left=a+2,right=a+2
      if(a!==b||outdent){
        const first=after(starts,a)-1,last=after(starts,Math.max(a,b-1))-1
        start=starts[first];end=starts[last+1]===undefined?value.length:starts[last+1]-1
        let delta=0
        const block=value.slice(start,end)
        text=block.split('\n').map((s,i)=>{
          const next=outdent?s.replace(/^(?:\t| {1,2})/,''):'  '+s
          const offset=starts[i+first]+delta
          delta+=next.length-s.length
          if(!i)left=Math.max(offset,a+delta)
          if(i+first===last)right=Math.max(offset,b+delta)
          return next
        }).join('\n')
        if(text===block)return
      }
      const x=field.scrollLeft,y=field.scrollTop
      field.setSelectionRange(start,end)
      insert(text,start,end)
      field.setSelectionRange(left,right,direction)
      if(a!==b){field.scrollLeft=x;field.scrollTop=y}
      changed();paint()
    }
    query.oninput=()=>scheduleSearch(true)
    field.oninput=changed
    field.oncompositionstart=()=>{composing=true;clearTimeout(colorTimer);plain()}
    field.oncompositionend=()=>{composing=false;colorize()}
    field.onscroll=field.onkeyup=field.onclick=field.onselect=field.onselectionchange=paint
    field.onblur=()=>{tabOut=false}
    root.onkeydown=e=>{
      if(e.isComposing||e.altKey||e.key==='Shift'||e.key==='Control'||e.key==='Meta')return
      const key=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey
      const pass=tabOut;tabOut=false
      let action
      if(ctrl&&key==='f')action=()=>toggleFind(true)
      else if(ctrl&&key==='s'&&onExport)action=save
      else if(ctrl&&key==='enter'&&html&&onPreview)action=()=>onPreview(field.value)
      else if(key==='escape'&&!search.hidden)action=()=>toggleFind(false)
      else if(key==='f3'||ctrl&&key==='g'){
        action=()=>search.hidden?toggleFind(true):move(e.shiftKey?-1:1)
      }else if(e.target===query&&key==='enter')action=()=>move(e.shiftKey?-1:1)
      else if(e.target===field&&!ctrl&&key==='escape'){
        action=()=>{tabOut=true;announce('Tab now moves focus')}
      }else if(e.target===field&&!ctrl&&key==='tab'&&!pass)action=()=>indent(e.shiftKey)
      if(action){e.preventDefault();e.stopPropagation();action()}
    }
    function destroy(){
      if(disposed)return
      disposed=true;clearTimeout(timer);clearTimeout(searchTimer);clearTimeout(colorTimer);plain()
      observer?.disconnect();root.remove();mounted.delete(screen)
    }
    if(typeof ResizeObserver==='function'){
      observer=new ResizeObserver(()=>{if(colored&&!aligned())plain();paint()})
      observer.observe(field)
    }
    const touch=window.matchMedia?.('(pointer:coarse)').matches
    const focus=()=>{if(!touch)field.focus({preventScroll:true})}
    const api={destroy,focus,getSource:()=>field.value,selectRange,getViewport:()=>lastView}
    mounted.set(screen,api)
    measure()
    field.setSelectionRange(viewport?.start??0,viewport?.end??0,viewport?.direction)
    focus()
    if(viewport){field.scrollTop=viewport.top;field.scrollLeft=viewport.left}
    paint();colorize(true)
    return api
  }
  window.KiteEditor={open}
})()
