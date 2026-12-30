import {create, OpenTunnelStorage, publicUrl} from '@opentunnel/client';
import {mkdirSync,existsSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
// Public/local builds have their own project files, demo, device grants,
// OpenCode profile and usage ledgers. A configured build keeps its original
// root even with the tunnel switched off. Direct execution of this module
// registers the configured host during an explicit -RemoteSetup build.
const localOnly=!import.meta.main&&(process.env.KITE_HOST_SCOPE==='local-only'||
  existsSync(join(import.meta.dirname,'..','local-only.txt')));
export const dataRoot=join(process.env.LOCALAPPDATA,'Kite Studio',localOnly?'LocalHost':'Host');
const profile='kite-home';
export async function relay(progress=()=>{}){
  if(localOnly)throw Error('This build supports local access only.');
  const root=join(dataRoot,'relay');
  mkdirSync(root,{recursive:true});
  const file=join(root,'route');
  if(!existsSync(file))writeFileSync(file,'kite-'+randomBytes(16).toString('hex'),{flag:'wx',mode:0o600});
  const label=readFileSync(file,'utf8').trim();
  if(!/^kite-[a-f0-9]{32}$/.test(label))throw Error('Invalid local route configuration');
  const client=create({api:'https://opentunnel.xyz',store:OpenTunnelStorage.xdg({env:{XDG_DATA_HOME:root},home:root})});
  try {
    const {hostname}=await client.tunnel.ensure({profile,onProgress:progress});
    const origin=publicUrl(label,hostname);
    let tunnel;
    return {origin,
      async attach(server,onEvent){
        const {address,port}=server.address();
        if(address!=='127.0.0.1')throw Error('Expected a local listener');
        tunnel=await client.tunnel.connect({profile,routes:{[label]:'127.0.0.1:'+port},onRouteConflict:'fail',onEvent,signal:undefined});
        if(tunnel.urls[label]!==origin)throw Error('Route has changed');
        return tunnel;
      },
      async close(){try{await tunnel?.close()}finally{await client.dispose()}}
    }
  }catch(e){await client.dispose();throw e}
}
if(import.meta.main){
 const timeout=setTimeout(()=>{console.error('Timed out waiting for OpenTunnel.');process.exit(1)},115000);
 try{
   const host=await relay(phase=>console.log(phase));
   writeFileSync(join(dataRoot,'connection.json'),JSON.stringify({origin:host.origin}));
   console.log('Saved the HTTPS address. No routes opened.');
   await host.close();
 }catch(e){console.error(e.name,e.code, String(e.message).slice(0,160).replace(/[a-zA-Z0-9_-]{17,}/g,'...'));process.exitCode=1}
 finally{clearTimeout(timeout)}
}
