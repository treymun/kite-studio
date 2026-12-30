import { createServer } from 'node:http';
import { randomBytes, randomUUID, timingSafeEqual,createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, renameSync, existsSync, lstatSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';
import { createVersions, previousVersion, validImage } from './versions.mjs';
import { remixProject } from './remix.mjs';

const appOrigin = 'https://studio.kite.example';
const pagesOrigin = 'https://treymun.github.io';
const browserLifetime = 8 * 60 * 60 * 1000;
const maxActiveProjects=16, maxStoredProjects=64;
const uuidPattern='[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}';
const uuid=new RegExp('^'+uuidPattern+'$');
const projectRoute=new RegExp('^/api/projects/('+uuidPattern+')(?:/(send|stop|status|draw|rename|archive|restore|versions(?:/('+uuidPattern+'))?))?$');
const web = new URL('../web/',import.meta.url);
const publicFiles = new Map([
  'index.html','style.css','studio.css','editor.css','workbench.css','photos.css','ideas.css','ideas.js','app.js','studio.js','editor.js','workbench.js','photos.js','syntax.js','starcatcher.html','ink.html','orbit.html','vault.html','vault.jpg',
  'kite.svg','dusk.png','aurora.png','dawn.png','covers.svg','skies.svg','app.webmanifest','three.min.js','three-license.txt',
  'ridge.html','signal.html','ember.html','wreck.html','farm.html',
  'ridge.jpg','signal.jpg','sample.jpg','ink.jpg','orbit.jpg','ember.jpg','wreck.jpg','farm.jpg',
  'babylon.min.js','rot.min.js','phaser.min.js','matter.min.js','svg.min.js',
  'babylon-license.txt','rot-license.txt','phaser-license.txt','matter-license.txt','svg-license.txt'
].map(name => ['/'+name, name]));
const types = {html:'text/html',css:'text/css',js:'application/javascript',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',webmanifest:'application/manifest+json',txt:'text/plain'};
const key = n => randomBytes(n).toString('base64url');
const safeCompare = (a,b) => {
  const first=Buffer.from(a || ''), second=Buffer.from(b || '');
  return first.length === second.length && timingSafeEqual(first,second);
};
class Fault extends Error {
  constructor(code,message){ super(message); this.code=code; }
}
async function input(req,allowEmpty=false,maxBytes=32000){
  const json=/^application\/json(?:;|$)/i.test(req.headers['content-type']||'');
  if(!json && !allowEmpty)throw new Fault(415,'Send JSON.');
  const chunks=[]; let bytes=0;
  for await (const chunk of req.iterator({destroyOnReturn:false})){
    if((bytes+=chunk.length)>maxBytes){
      // Let the HTTP response reach the client even for a chunked upload.
      req.resume();
      throw new Fault(413,'Try a shorter message.');
    }
    chunks.push(chunk);
  }
  if(allowEmpty && bytes===0)return {};
  if(!json)throw new Fault(415,'Send JSON.');
  try {
    const data=JSON.parse(Buffer.concat(chunks).toString());
    if(data && typeof data==='object' && !Array.isArray(data)) return data;
  } catch {}
  throw new Fault(400,'Invalid request.');
}
function validText(value,limit){
  if(typeof value !== 'string' || !value.trim() || value.trim().length>limit) throw new Fault(400,'Use between 1 and '+limit+' characters.');
  return value.trim();
}
function projectTitle(value){
  const title=validText(value,56);
  if(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(title) || !/[^\s\p{Cf}]/u.test(title)){
    throw new Fault(400,'Use a visible, single-line project name.');
  }
  return title;
}
function checkRevision(project,body){
  if(!Object.hasOwn(body,'expectedRevision'))return;
  if(!Number.isSafeInteger(body.expectedRevision) || body.expectedRevision<0)throw new Fault(400,'Invalid project revision.');
  if(project.revision!==body.expectedRevision)throw new Fault(409,'This project has changed. Refresh it before sending your message.');
}
const history=(p,...messages)=>[...p.messages,...messages].slice(-50);
const message=(role,text)=>({role,text});
function failureText(error,draw){
  // Keep host paths, commands and provider responses out of the client chat.
  if(draw){
    if(error?.status===429)return 'The daily picture limit has been reached. Try again after midnight UTC.';
    if(error?.status===504)return 'The picture took too long to finish. Please try again later.';
    if(error?.status===400)return 'The picture request was declined. Try a different idea.';
    return 'The picture couldn’t be made. Check the image quota or try a different idea.';
  }
  if(error?.message==='The host declined the shell command.')return 'The host didn’t approve a command. Ask the host owner to review the build.';
  if(error?.message?.startsWith?.('OpenCode took too long.'))return 'The build timed out. Try asking for a smaller change.';
  return 'The build couldn’t finish. Ask the host owner to check OpenCode and the model connection.';
}
// Explicit "Disconnect all" from the Windows host covers previous providers too.
// Keep provider-specific conversations and project data completely separate.
export function revokeProfiles(root,activeDir){
  for(const folder of readdirSync(root,{withFileTypes:true})){
    if(!folder.isDirectory()||folder.isSymbolicLink()||!/^studio-[a-f0-9]{14}$/.test(folder.name))continue;
    const dir=join(root,folder.name);
    if(dir===activeDir)continue;
    const file=join(dir,'devices.json');
    const info=lstatSync(file,{throwIfNoEntry:false});
    if(!info)continue;
    if(!info.isFile())throw Error('An inactive device store could not be cleared.');
    const next=join(dir,'.devices-'+randomUUID()+'.tmp');
    writeFileSync(next,'[]',{mode:0o600,flag:'wx'});
    renameSync(next,file);
  }
}
export function createStudio({dir,agent,art,publicOrigin,now=Date.now,onDevices=()=>{},persist=false,apiOnly=false}) {
  if(!isAbsolute(dir)) throw new Error('Use an absolute data directory.');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const entries = new Map();
  const versions=createVersions(dir);
  const canRemix=typeof agent.remix==='function';
  const file=join(dir,'projects.json');
  const save=(next)=>{
    const snapshot=new Map(entries);
    if(next)snapshot.set(next.id,next);
    const body=JSON.stringify([...snapshot.values()]);
    if(body.length>96*1024*1024) throw new Fault(507,'The host reached its saved project size limit. Archived projects also use storage.');
    writeFileSync(file+'.tmp',body,{mode:0o600}); renameSync(file+'.tmp',file);
  };
  if(existsSync(file)){
    let recovered=false;
    for(const p of JSON.parse(readFileSync(file,'utf8'))){
      // Stores predating cross-device edits begin at zero. Revision tracks
      // durable project changes, not the clock or transient progress messages.
      p.revision??=0;
      if(p.busy){
        p.busy=false;p.status='';p.revision++;
        p.messages=history(p,message('error','The host restarted. Please try again.'));
        recovered=true;
      }
      entries.set(p.id,p);
    }
    if(recovered)save();
  }
  let pairing,active,expiryTimer;
  const accessFile=join(dir,'devices.json');
  const digest=value=>createHash('sha256').update(value).digest('hex');
  const devices=new Map(persist&&existsSync(accessFile)?JSON.parse(readFileSync(accessFile,'utf8')).filter(([k,v])=>v>now()&&/^[0-9a-f]{64}$/.test(k)):[]);
  // Browser grants expire when this process closes, even when regular
  // devices are remembered. Never serialize them into devices.json.
  const browserDevices=new Map();
  const stores=[devices,browserDevices];
  const deviceCount=()=>devices.size+browserDevices.size;
  function pruneDevices(){
    const timestamp=now();
    for(const store of stores)for(const [key,expires] of store)if(expires<=timestamp)store.delete(key);
  }
  // Update the Windows count even if a device has been offline for a week.
  // Only the next expiry needs a timer, including after a host restart.
  function watchDevices(){
    clearTimeout(expiryTimer);
    if(!deviceCount())return;
    let next=Infinity;
    for(const store of stores)for(const expiry of store.values())next=Math.min(next,expiry);
    expiryTimer=setTimeout(()=>{
      const count=deviceCount();
      pruneDevices();
      watchDevices();
      if(deviceCount()!==count)notifyDevices(false);
    },Math.min(7*86400000,Math.max(1,next-now())));
    expiryTimer.unref();
  }
  function notifyDevices(clearCode){
    // A disconnected controller cannot undo a durable pairing or strand its
    // token on disk by interrupting the response to the client.
    try{onDevices(deviceCount(),clearCode);}
    catch{console.warn('Could not update the paired device count.');}
  }
  watchDevices();
  function saveDevices(usedCode=false,changedStore=devices){
    pruneDevices();
    if(persist && changedStore===devices){
      writeFileSync(accessFile+'.tmp',JSON.stringify([...devices]),{mode:0o600});
      renameSync(accessFile+'.tmp',accessFile);
    }
    if(usedCode)pairing=null;
    watchDevices();
    notifyDevices(usedCode);
  }
  const issueCode=()=>{
    const code=randomBytes(8).toString('hex').toUpperCase().match(/.{4}/g).join('-');
    pairing={code,expires:now()+10*60000,tries:0};
    return code;
  };
  const revoke=()=>{
    devices.clear();browserDevices.clear();pairing=null;
    cancel();
    saveDevices(true);
  };
  const summary=({id,title,modified,busy,revision})=>({
    id,title,modified,busy,revision,
    ...(busy && active?.id===id && {buildId:active.buildId})
  });
  const view=p=>({...summary(p),messages:p.messages,status:p.status,html:p.html,cpp:p.cpp||'',images:p.images,artEnabled:!!art,artMode:p.artMode||false,
    versionCount:versions.count(p.id),editLabel:p.editLabel});
  // A missing flag denotes an active project in stores written before archiving.
  // Only the library metadata changes. The project UUID and session stay intact.
  const library=archived=>[...entries.values()].filter(p=>(p.archived===true)===archived);
  function requireRoom(){
    if(library(false).length>=maxActiveProjects)throw new Fault(409,'You have 16 active projects. Archive one to make room.');
  }
  function requireActive(p){
    if(p.archived===true)throw new Fault(409,'This project is archived. Restore it to open it.');
  }
  function remixPicture(ref,html){
    if(typeof html!=='string' || !html.includes('KITE_ART'))throw new Fault(400,'Use KITE_ART in your HTML to include a saved picture.');
    if(!ref || typeof ref!=='object' || Array.isArray(ref) ||
        Object.keys(ref).some(k=>!['project','revision','version'].includes(k)) ||
        typeof ref.project!=='string' || !uuid.test(ref.project) ||
        !Number.isSafeInteger(ref.revision) || ref.revision<0 ||
        (Object.hasOwn(ref,'version') && (typeof ref.version!=='string' || !uuid.test(ref.version)))){
      throw new Fault(400,'Invalid saved picture reference.');
    }
    const source=entries.get(ref.project);
    if(!source)throw new Fault(404,'Project not found.');
    requireActive(source);
    if(source.busy)throw new Fault(409,'Finish or stop this build first.');
    if(source.revision!==ref.revision)throw new Fault(409,'The source project changed. Refresh it before making a copy.');
    const snapshot=ref.version ? versions.get(source.id,ref.version) : source;
    if(!snapshot)throw new Fault(404,'Version not found.');
    const image=Array.isArray(snapshot.images) && snapshot.images[0];
    if(!validImage(image?.dataUrl,4300000) || typeof image.name!=='string' || image.name.length>80){
      throw new Fault(409,'This project or version has no available picture.');
    }
    if(html.includes(image.dataUrl))throw new Fault(400,'Use KITE_ART instead of embedding the saved picture.');
    return {name:image.name,dataUrl:image.dataUrl};
  }
  function manage(p,action,data){
    if(p.busy)throw new Fault(409,'Finish or stop this build first.');
    const next={...p,modified:now(),revision:p.revision+1};
    if(action==='rename'){
      if(Object.keys(data).length!==1 || !Object.hasOwn(data,'title'))throw new Fault(400,'Send only a project name.');
      next.title=projectTitle(data.title);
    }else{
      if(Object.keys(data).length)throw new Fault(400,'Send an empty JSON object.');
      if(action==='archive'){
        requireActive(p);
        next.archived=true;
      }else{
        if(p.archived!==true)throw new Fault(409,'This project is already active.');
        requireRoom();
        delete next.archived;
      }
    }
    save(next);
    // Requests waiting for a body hold the same object. Update it in place
    // only after the new state is durable, so they can recheck the archive.
    Object.assign(p,next);
    if(action==='restore')delete p.archived;
    return summary(p);
  }
  function cancel(){
    if(!active || active.abort.signal.aborted)return;
    entries.get(active.id).status='Stopping…';
    active.abort.abort();
  }
  function finish(p,abort,changes){
    // Once a host closes, a pending agent may still settle. It must never
    // overwrite work saved by a restarted host using the same directory.
    if(active?.abort!==abort)return;
    const priorModified=active.priorModified;
    active=null;
    const idle={status:'',busy:false,modified:now(),revision:p.revision+1};
    if(abort.signal.aborted)changes={messages:history(p,message('error','Build stopped.'))};
    const next={...p,...changes,...idle};
    const previous=previousVersion(p,next,priorModified);
    try{
      save(next);
    }catch(error){
      if(error instanceof Fault && error.code===507){
        // An oversized result cannot become the basis for future saves.
        Object.assign(p,idle,{messages:history(p,message('error','The saved project size limit was reached. Your previous version was kept. Try a smaller change.'))});
        try{save();return;}catch{}
      }else Object.assign(p,next);
      p.messages=history(p,message('error','The host couldn’t save this update. Save a copy before closing the host and check its storage.'));
      console.warn('Failed to save project. Check host storage.');
      return;
    }
    // Commit the active project first. A history write cannot prevent a build
    // from saving, nor can a rejected build displace a valid earlier version.
    if(previous){
      try{versions.remember(next,previous);}
      catch{
        next.messages=history(next,message('error','Your update was saved, but the previous version couldn’t be added to history. Check host storage.'));
        try{save(next);}catch{}
        console.warn('Project version history unavailable. Check host storage.');
      }
    }
    Object.assign(p,next);
  }
  async function run(p,prompt,abort,draw,effort){
    const signal=abort.signal;
    let changes;
    try {
      if(draw){
        const image=await art({prompt,signal});
        signal.throwIfAborted();
        if(!validImage(image?.dataUrl,4300000) || !image.dataUrl.startsWith('data:image/png;'))throw new Error('Invalid image');
        changes={images:[{name:'Art.png',dataUrl:image.dataUrl}],artMode:true,
          messages:history(p,message('art','Your picture is ready. Save it before making another one.'))};
      }else{
        const result=await agent.run({id:p.id,prompt,sessionId:p.sessionId,signal,
          ...(effort && {effort}),
          ...(p.images?.[0]?.dataUrl && {hasArtwork:true}),
          ...(agent.test && {previousHtml:p.html}),
          onUpdate(update){
            if(signal.aborted || active?.abort!==abort)return;
            if(update.sessionId && update.sessionId!==p.sessionId){
              save({...p,sessionId:update.sessionId});
              p.sessionId=update.sessionId;
            }
            if(update.status)p.status=String(update.status).slice(0,140);
          }});
        signal.throwIfAborted();
        changes={sessionId:result.sessionId||p.sessionId,artMode:false,
          messages:history(p,message('assistant',String(result.text||'Your project is ready.').slice(0,18000)))};
        const {html='',cpp=''}=result;
        if(typeof html!=='string'||typeof cpp!=='string'||html.length>900000||cpp.length>900000){
          changes={sessionId:changes.sessionId,messages:history(p,message('error','The preview could not be loaded. Ask for a single file of at most 900,000 characters.'))};
        }else{
          if(html.trim() || cpp.trim())Object.assign(changes,{html,cpp});
          const image=Array.isArray(result.images) && result.images.find(img=>validImage(img?.dataUrl,1100000));
          if(image)changes.images=[{name:String(image.name||'Artwork').slice(0,80),dataUrl:image.dataUrl}];
        }
      }
    }catch(err){
      changes={messages:history(p,message('error',failureText(err,draw)))};
      if(!signal.aborted)console.warn('Build failed.',err?.name,String(err?.message).replace(/[A-Za-z0-9_-]{20,}/g,'[hidden]').slice(0,170));
    }
    finish(p,abort,changes);
  }
  const server=createServer(async (req,res)=>{
    const reply=(status,body)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(body));
    };
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), usb=(), payment=()');
    try{
      const localHost='127.0.0.1:'+server.address().port;
      const publicHost=publicOrigin && new URL(publicOrigin).host;
      const host=req.headers.host;
      if(host!==localHost && !(publicHost && host===publicHost))throw new Fault(403,'Unrecognized host.');
      const origin=req.headers.origin;
      const browser=origin===pagesOrigin;
      // GitHub Pages shares an origin across repositories. Only permit the
      // configured HTTPS relay, never the loopback listener or a local build.
      const allowed=browser
        ? apiOnly && publicOrigin?.startsWith('https://') && host===publicHost && host!==localHost
        : origin==='http://'+localHost || origin===appOrigin || origin===publicOrigin;
      if(origin && !allowed)throw new Fault(403,'Unknown client.');
      if(origin){
        res.setHeader('Access-Control-Allow-Origin',origin);
        res.setHeader('Vary','Origin');
        res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
      }
      if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
      const path=req.url==='/'?'/index.html':req.url;
      if(!apiOnly && publicFiles.has(path) && req.method==='GET'){
        const data=readFileSync(new URL(publicFiles.get(path),web));
        res.writeHead(200,{'Content-Type':types[path.split('.').pop()]+'; charset=utf-8'});res.end(data);return;
      }
      const grants=browser?browserDevices:devices;
      if(path==='/api/pair' && req.method==='POST'){
        const offered=pairing;
        const body=await input(req);
        const invalid=()=>new Fault(403,'Code invalid or expired. Ask for a new code.');
        // A slow upload for a replaced code must not spend a new code's tries.
        if(!pairing || pairing!==offered)throw invalid();
        const expired=pairing.expires<=now();
        if(expired || typeof body.code!=='string' || !safeCompare(pairing.code,body.code.toUpperCase().trim())){
          if(expired || ++pairing.tries>=6){
            pairing=null;
            pruneDevices();notifyDevices(true);
          }
          throw invalid();
        }
        const token=key(32),hash=digest(token);
        grants.set(hash,now()+(browser?browserLifetime:86400000*7));
        try{saveDevices(true,grants);}catch(error){grants.delete(hash);throw error;}
        return reply(200,agent.test?{token,test:true}:{token});
      }
      const token=req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1];
      const checkDevice=()=>{
        const expiry=token && grants.get(digest(token));
        if(expiry>now())return;
        if(expiry!==undefined){
          pruneDevices();
          notifyDevices(false);
        }
        throw new Fault(401,'Connect again using a new pairing code.');
      };
      checkDevice();
      if(path==='/api/disconnect' && req.method==='POST'){grants.delete(digest(token));saveDevices(false,grants);return reply(200,{});}
      if(req.method==='GET' && (path==='/api/projects' || path==='/api/projects/archived')){
        const projects=library(path==='/api/projects/archived').sort((a,b)=>b.modified-a.modified).map(summary);
        return reply(200,{projects,...(canRemix && path==='/api/projects' && {canRemix:true}),
          ...(agent.reasoning && path==='/api/projects' && {reasoning:agent.reasoning})});
      }
      if(req.method==='POST' && (path==='/api/projects' || (path==='/api/remix' && canRemix))){
        const remix=path==='/api/remix';
        const data=remix ? await input(req,false,4*1024*1024) : await input(req);
        checkDevice();
        if(entries.size>=maxStoredProjects)throw new Fault(409,'You have 64 saved projects. Continue or restore an existing project.');
        requireRoom();
        const title=projectTitle(data.title);
        let p;
        if(remix){
          // Dereference only host-owned images, after awaiting and authorizing
          // the full request. Neither the reference nor the bytes reach OpenCode.
          const {artFrom,...source}=data;
          const image=Object.hasOwn(data,'artFrom') && remixPicture(artFrom,source.html);
          try{p=remixProject({...source,title},agent,now());}
          catch(error){
            if(error instanceof TypeError)throw new Fault(400,'Use a self-contained HTML or C++ file up to 900,000 characters.');
            throw error;
          }
          if(image){p.images=[image];p.artEdit=p.sourceEdit;}
        }else p={id:randomUUID(),title,modified:now(),revision:1,messages:[],html:'',images:[],busy:false,status:''};
        try{save(p);}catch(error){p.rollback?.();throw error;}
        delete p.rollback;
        entries.set(p.id,p);
        return reply(201,view(p));
      }
      const pathMatch=path.match(projectRoute);
      const p=entries.get(pathMatch?.[1]);
      if(!p)throw new Fault(404,'Project not found.');
      if(['rename','archive','restore'].includes(pathMatch[2])){
        if(req.method!=='POST')throw new Fault(405,'Use POST for project changes.');
        const data=await input(req);checkDevice();
        return reply(200,manage(p,pathMatch[2],data));
      }
      requireActive(p);
      if(pathMatch[2]?.startsWith('versions')){
        if(req.method!=='GET')throw new Fault(405,'Versions are read-only.');
        if(!pathMatch[3])return reply(200,{versions:versions.list(p.id)});
        const version=versions.get(p.id,pathMatch[3]);
        if(!version)throw new Fault(404,'Version not found.');
        return reply(200,version);
      }
      if(req.method==='GET' && !pathMatch[2])return reply(200,view(p));
      if(req.method==='GET' && pathMatch[2]==='status')return reply(200,{...summary(p),status:p.status});
      if(req.method==='POST' && pathMatch[2]==='stop'){
        // Even an old client sending {} can span a job boundary while the
        // request body is in flight. Never retarget that stop to the next job.
        const started=active?.id===p.id ? active : null;
        const body=await input(req,true);checkDevice();requireActive(p);
        if(Object.keys(body).length){
          if(Object.keys(body).length!==1 || typeof body.buildId!=='string' ||
              !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(body.buildId))throw new Fault(400,'Invalid build ID.');
          if(active?.id!==p.id || active.buildId!==body.buildId)throw new Fault(409,'This build is no longer running. Refresh the project.');
          cancel();
        }else if(started && active===started)cancel();
        return reply(200,{ok:true});
      }
      if(req.method==='POST' && ['send','draw'].includes(pathMatch[2])){
        const body=await input(req);checkDevice();requireActive(p);
        checkRevision(p,body);
        const draw=pathMatch[2]==='draw';
        if(Object.hasOwn(body,'effort') && (draw || typeof body.effort!=='string' ||
            !agent.reasoning?.choices.includes(body.effort))){
          throw new Fault(400,'This thinking level is unavailable. Refresh projects or use the host setting.');
        }
        if(draw && !art)throw new Fault(403,'Image generation is off on this host.');
        const prompt=validText(body.prompt,draw?1000:5000);
        if(active)throw new Fault(409,'A build is already running. Finish or stop it first.');
        const pending={...p,messages:history(p,message('user',prompt)),busy:true,revision:p.revision+1,
          status:draw?'Drawing your picture…':'Working on your idea…',modified:now()};
        const priorModified=p.modified;
        save(pending);Object.assign(p,pending);
        active={id:p.id,buildId:randomUUID(),abort:new AbortController(),priorModified};
        // The sender already has the previous preview at this revision. Avoid
        // uploading a large PNG and all the code again just to acknowledge a job.
        const accepted=body.compact===true && Object.hasOwn(body,'expectedRevision')
          ? {...summary(p),compact:true,status:p.status,message:p.messages.at(-1)}
          : view(p);
        reply(202,accepted);void run(p,prompt,active.abort,draw,body.effort);return;
      }
      throw new Fault(405,'Unknown action.');
    }catch(e){if(!res.headersSent)reply(e instanceof Fault ? e.code : 500,{error:e instanceof Fault?e.message:'Host unavailable. Check storage and settings.'});}
  });
  // A remote copy can carry several megabytes of source. Allow the same
  // minute as the client while keeping the header deadline short.
  server.requestTimeout=60000;
  server.headersTimeout=15000;
  server.maxConnections=40;
  server.on('close',()=>{
    clearTimeout(expiryTimer);
    if(active){
      cancel();
      finish(entries.get(active.id),active.abort);
    }
    devices.clear();browserDevices.clear();pairing=null;
  });
  return {server,issueCode,revoke,paired:()=>[...devices.values(),...browserDevices.values()].filter(expires=>expires>now()).length};
}

async function main(){
  const env=process.env;
  const port=Number(env.KITE_PORT||7473);
  const origin=env.KITE_PUBLIC_ORIGIN;
  if(origin && (!origin.startsWith('https://') || new URL(origin).origin!==origin))throw new Error('Set KITE_PUBLIC_ORIGIN to the exact private HTTPS origin without a trailing slash.');
  let agent,art;
  if(process.argv.includes('--demo')){
    if(origin) throw new Error('The demo is loopback only. Unset KITE_PUBLIC_ORIGIN.');
    const {ExampleAgent}=await import('./example.mjs');
    agent=new ExampleAgent();
    console.log('LOCAL TEST ONLY. Example replies, no OpenCode or API usage.');
  } else {
    for (const field of ['KITE_OPENCODE_URL','KITE_OPENCODE_PASSWORD','KITE_MODEL']) if(!env[field])throw new Error('Missing '+field+'. See README.md. Use --demo for local testing.');
    const {OpenCode}=await import('./opencode.mjs');
    agent=new OpenCode({url:env.KITE_OPENCODE_URL,password:env.KITE_OPENCODE_PASSWORD,root:env.KITE_ROOT||'/srv/kite/projects',model:env.KITE_MODEL,provider:'kite',timeoutMs:180000});
    await agent.check();
    if(env.KITE_ART_KEY){
      const {createArt}=await import('./art.mjs');
      art=createArt(env);
      console.log('Optional OpenAI image generation enabled.');
    }
  }
  const base=join(homedir(),'.kite-studio',process.argv.includes('--demo')?'test-projects':'projects');
  const {server,issueCode,revoke}=createStudio({agent,art,dir:base,publicOrigin:origin});
  server.listen(port,'127.0.0.1',()=>{
    console.log('Kite Studio host is ready at '+(origin||'http://127.0.0.1:'+port));
    const printCode=()=>console.log('One device, 10 minutes. Pairing code  '+issueCode());
    printCode();
    console.log('Type pair for another code, revoke to disconnect everyone, or stop to quit.');
    const rl=createInterface({input:process.stdin,output:process.stdout});
    rl.on('line',line=>{
      switch(line.trim().toLowerCase()){
        case 'pair':printCode();break;
        case 'revoke':revoke();console.log('All devices disconnected.');break;
        case 'stop':revoke();server.close();server.closeAllConnections();rl.close();process.stdin.unref?.();break;
      }
    });
  });
}
if(import.meta.main)main().catch(e=>{console.error('Cannot start Kite Studio. '+e.message);process.exitCode=1;});
