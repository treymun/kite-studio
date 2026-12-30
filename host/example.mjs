import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
const html=readFileSync(new URL('../web/starcatcher.html',import.meta.url),'utf8');
export class ExampleAgent {
  test = true;
  async run({id,prompt,signal,onUpdate,previousHtml=''}){
    onUpdate({status:'Loading the sample game…'});await delay(800,null,{signal});
    // Restore the per-project choices, but always use the current bundled game.
    const flags={};
    const reset=/\breset\b/i.test(prompt);
    for(const name of ['sunset','aurora','extraStars','scarf']){
      flags[name]=!reset && previousHtml.includes(name+'=true');
    }
    if(/\b(sky|night|twilight|sunset|pink|dusk|aurora|northern lights)\b/i.test(prompt)){
      flags.aurora=/aurora|northern lights/i.test(prompt);
      flags.sunset=!flags.aurora && !/night|twilight|reset/i.test(prompt);
    }
    if(/\bstars?\b/i.test(prompt))flags.extraStars=!/fewer|less|reset/i.test(prompt);
    if(/\bscarf\b/i.test(prompt))flags.scarf=!/\b(off|remove|reset)\b/i.test(prompt);
    const page=html.replace(/\b(sunset|aurora|extraStars|scarf)=(true|false)/g,(_,name)=>name+'='+flags[name]);
    return {sessionId:'example-'+id,html:page,text:'Example host reply. Try “sunset sky”, “aurora”, “more stars” or “add a scarf” to update Starcatcher. No model is connected.'};
  }
}
