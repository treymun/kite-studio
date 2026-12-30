// A small source viewer, not a parser. Only fixed span classes are emitted.
// Raw source is always inserted into text nodes, never interpreted as markup.
(() => {
  'use strict'
  const maxChars = 131072, maxLines = 3000, maxLine = 12288, maxRanges = 16384
  const words = s => new Set(s.split(' '))
  const keywords = words('alignas alignof asm async auto await break case catch class concept const consteval constexpr constinit const_cast continue debugger default delete do dynamic_cast else enum explicit export extends extern false final for friend from function get goto if import in inline instanceof let mutable namespace new noexcept null nullptr of operator override private protected public register reinterpret_cast requires return set sizeof static static_assert static_cast struct super switch template this thread_local throw true try typedef typename typeof undefined union using var virtual volatile while yield co_await co_return co_yield')
  const types = words('bool char char8_t char16_t char32_t decltype double float int long short signed size_t std string uint8_t uint16_t uint32_t uint64_t unsigned vector void wchar_t window document canvas console Math THREE Array Map Set String Number Boolean Object Promise Date JSON Infinity NaN')
  const at = (re, source, i) => {
    re.lastIndex = i
    return re.exec(source)?.[0]
  }
  function quoteEnd(s,i,html=false) {
    const quote=s[i++]
    while (i<s.length) {
      const c=s[i]
      if(c===quote)return i+1
      if(!html && c==='\\'){ i+=2;continue }
      if(!html && quote!=='`' && (c==='\r'||c==='\n'))break
      i++
    }
    return Math.min(s.length,i)
  }
  function closing(s,marker,i) {
    const j=s.indexOf(marker,i)
    return j<0?s.length:j+marker.length
  }
  function lex(s,language,offset,add) {
    const css=language==='css',cpp=language==='cpp'
    let i=0,level=0
    const token=(end,kind)=>{
      if(kind)add(offset+i,offset+end,kind)
      i=end
    }
    while(i<s.length) {
      const c=s[i]
      if(/\s/.test(c)){ i++;continue }
      if(s.startsWith('/*',i)){token(closing(s,'*/',i+2),'comment');continue}
      if(!css && s.startsWith('//',i)){
        let j=i+2
        while(j<s.length&&s[j]!=='\n'&&s[j]!=='\r')j++
        token(j,'comment')
        continue
      }
      if(c==='"'||c==="'"||(!cpp&&!css&&c==='`')){token(quoteEnd(s,i),'string');continue}
      if(cpp && s.startsWith('R"',i)){
        const raw=at(/R"[^()\\\s]{0,16}\(/y,s,i)
        if(raw){
          token(closing(s,')'+raw.slice(2,-1)+'"',i+raw.length),'string')
          continue
        }
      }
      if(cpp && c==='#'){
        const directive=at(/#[ \t]*[a-zA-Z_]\w*/y,s,i)
        if(directive){
          token(i+directive.length,'keyword')
          if(directive.endsWith('include')){
            const header=at(/[ \t]*<[^>\r\n]{1,512}>/y,s,i)
            if(header)token(i+header.length,'string')
          }
          continue
        }
      }
      if(css && (c==='#'||(c==='.'&&!/\d/.test(s[i+1]))||c==='@')){
        const id=at(/[#.@][\w-]+/y,s,i)
        if(id){
          const color=level>0 && /^#[0-9a-fA-F]{3,8}$/.test(id)
          token(i+id.length,color?'number':c==='@'?'keyword':'tag')
          continue
        }
      }
      const numeric=at(/(?:0[xX][\da-fA-F]+|0[bB][01]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/y,s,i)
      if(numeric){
        const end=i+numeric.length
        const suffix=at(css?/[a-zA-Z%]+/y:/[ulfULFn]+\b/y,s,end)
        token(end+(suffix?.length||0),'number')
        continue
      }
      const word=at(css?/[A-Za-z_-][\w-]*/y:/[A-Za-z_$][\w$]*/y,s,i)
      if(word){
        let after=i+word.length
        while(after<s.length && /\s/.test(s[after]))after++
        let kind
        if(css){
          if(!level)kind='tag'
          else if(s[after]===':')kind='attr'
          else if(s[after]==='(')kind='fn'
        }else if(keywords.has(word))kind='keyword'
        else if(types.has(word))kind='type'
        else if(s[after]==='(')kind='fn'
        else if(/^[A-Z]/.test(word))kind='type'
        token(i+word.length,kind)
        continue
      }
      if(c==='{')level++
      if(c==='}'&&level>0)level--
      const op=at(/(?:\/=?|\.|[!%&*+\-:<=>?^|~]{1,3})/y,s,i)
      // Property dots and CSS separators read naturally in the base color.
      // Skipping these spans also keeps larger projects within the DOM budget.
      if(op==='.'||css&&op===':')i++
      else if(op)token(i+op.length,'op')
      else i++
    }
  }
  function markup(s,add) {
    let i=0
    while(i<s.length){
      if(s.startsWith('<!--',i)){
        const end=closing(s,'-->',i+4)
        add(i,end,'comment')
        i=end
        continue
      }
      if(s.startsWith('<!',i)){
        const end=closing(s,'>',i+2)
        add(i,end,'keyword')
        i=end
        continue
      }
      const tag=s[i]==='<' && at(/<\/?[A-Za-z][\w.:-]*/y,s,i)
      if(!tag){i++;continue}
      add(i,i+tag.length,'tag')
      i+=tag.length
      while(i<s.length&&s[i]!=='>') {
        const c=s[i]
        if(c==='"'||c==="'"){
          const end=quoteEnd(s,i,true)
          add(i,end,'string')
          i=end
          continue
        }
        if(c==='='){
          add(i,i+1,'op')
          i++
          while(i<s.length&&/\s/.test(s[i]))i++
          const value=at(/[^\s"'`=<>]+/y,s,i)
          if(value){add(i,i+value.length,'string');i+=value.length}
          continue
        }
        const name=at(/[A-Za-z_:@][\w:.-]*/y,s,i)
        if(name){add(i,i+name.length,'attr');i+=name.length}
        else i++
      }
      if(i===s.length)return
      add(i,i+1,'tag')
      i++
      const which=tag.toLowerCase()
      if(which==='<script'||which==='<style'){
        const js=which==='<script'
        const stop=js?/<\/script(?=[\s/>])/ig:/<\/style(?=[\s/>])/ig
        stop.lastIndex=i
        const end=stop.exec(s)?.index??s.length
        lex(s.slice(i,end),js?'js':'css',i,add)
        i=end
      }
    }
  }
  function render(pre,source,language){
    const s=String(source??'')
    const plain=()=>{pre.textContent=s}
    if(!['html','cpp'].includes(language)||s.length>maxChars)return plain()
    const lines=[]
    let start=0
    for(const match of s.matchAll(/\r\n|[\r\n]/g)){
      if(lines.length>=maxLines-1 || match.index-start>maxLine)return plain()
      lines.push([start,match.index,match[0]])
      start=match.index+match[0].length
    }
    if(s.length-start>maxLine)return plain()
    lines.push([start,s.length,''])
    const ranges=[]
    const tooDense={}
    const add=(from,to,className)=>{
      if(ranges.length>=maxRanges)throw tooDense
      ranges.push({from,to,className})
    }
    try {
      if(language==='cpp')lex(s,'cpp',0,add)
      else markup(s,add)
    }catch(e){
      if(e===tooDense)return plain()
      throw e
    }
    const doc=pre.ownerDocument
    const fragment=doc.createDocumentFragment()
    let index=0
    for(const [from,to,separator] of lines){
      const line=doc.createElement('span')
      line.className='code-line'
      let i=from
      while(i<to){
        while(index<ranges.length&&ranges[index].to<=i)index++
        const range=ranges[index]
        if(!range||range.from>i) {
          const end=Math.min(range?.from??to,to)
          line.append(doc.createTextNode(s.slice(i,end)))
          i=end
        }else{
          const end=Math.min(range.to,to)
          const part=doc.createElement('span')
          part.className='tok-'+range.className
          part.textContent=s.slice(i,end)
          line.append(part)
          i=end
        }
      }
      fragment.append(line)
      if(separator)fragment.append(doc.createTextNode(separator))
    }
    pre.replaceChildren(fragment)
  }
  window.KiteSyntax=Object.freeze({render})
})()
