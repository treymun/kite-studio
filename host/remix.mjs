import { randomUUID } from 'node:crypto'
import { mkdirSync,writeFileSync,unlinkSync,rmdirSync,lstatSync } from 'node:fs'
import { isAbsolute,join } from 'node:path'

// Only a new empty directory chosen by the host may receive initial source.
// A remix never replaces a build or imports instructions, binaries or a session.
export function seedFolder(root) {
  if (!isAbsolute(root)) throw Error('Use an absolute project root.')
  return (id, {html,cpp}) => {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) throw Error('Invalid project ID.')
    if (!lstatSync(root).isDirectory()) throw Error('Project root unavailable.')
    const dir=join(root,id)
    mkdirSync(dir,{mode:0o700})
    const created=[]
    const rollback=()=>{
      // Only files created by this one attempt are eligible for removal.
      try{
        if (!lstatSync(dir).isDirectory()) return
        for (const entry of created) unlinkSync(entry)
        rmdirSync(dir)
      }catch{}
    }
    try{
      for(const [name,value] of [['index.html',html],['main.cpp',cpp]]){
        if(!value)continue
        const file=join(dir,name)
        writeFileSync(file,value,{flag:'wx',mode:0o600})
        created.push(file)
      }
      return rollback
    }catch(error){rollback();throw error}
  }
}

export function remixProject(body,agent,modified=Date.now()) {
  const {title,html='',cpp=''}=body
  if(typeof title!=='string'||!title.trim()||title.length>56||
    Object.keys(body).some(k=>!['title','html','cpp'].includes(k))||
    [html,cpp].some(source=>typeof source!=='string'||source.length>900000||source.includes('\0')||!source.isWellFormed())||
    (!html.trim()&&!cpp.trim()))throw new TypeError('Invalid source.')
  // A copy starts with real source. Preserve its original title and date in
  // history even if it is renamed or archived before the first edit.
  const p={id:randomUUID(),title,revision:1,modified,sourceEdit:{label:title,modified},
    html,cpp,images:[],busy:false,status:'',
    messages:[{role:'assistant',text:'Your copy is ready. What would you like to change?'}]}
  const rollback=agent.remix(p.id,{html,cpp})
  Object.defineProperty(p,'rollback',{value:rollback,configurable:true})
  return p
}
