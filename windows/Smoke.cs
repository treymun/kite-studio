using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

// Compiled into the test executable only. It uses a private test profile.
internal static class Smoke
{
    private static bool Extended { get { return Environment.GetEnvironmentVariable("KITE_EXTENDED_VERIFY")=="1"; } }
    // Send pointer input to this test WebView alone. Never move the Windows cursor.
    private static async Task Pointer(CoreWebView2 view, string type, string xy) {
        var pos=await view.ExecuteScriptAsync("(()=>{const r=$('screen').querySelector('iframe').getBoundingClientRect(),[x,y]="+xy+";return [r.left+x,r.top+y]})()");
        var parts=pos.Trim('[',']').Split(',');
        if(parts.Length!=2) throw new Exception("Invalid view coordinates");
        string held=type=="mouseReleased"?"0":"1";
        await view.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent","{\"type\":\""+type+"\",\"button\":\"left\",\"buttons\":"+held+",\"clickCount\":1,\"x\":"+parts[0]+",\"y\":"+parts[1]+"}");
    }

    private static async Task MeteorRound(CoreWebView2 view,CoreWebView2Frame fox,string[] args) {
        // Drive the same arrow keys a player uses, without changing the simulation.
        await fox.ExecuteScriptAsync(@"(()=>{
            const send=(key,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{key,bubbles:true}));
            let prev=null;
            const pilot=setInterval(()=>{
              if(!playing){clearInterval(pilot);if(prev)send(prev,false);return}
              const p=stars.filter(a=>a.y>0&&a.y<lawn&&a.kind!=='meteor').sort((a,b)=>(lawn-a.y)/a.v-(lawn-b.y)/b.v)[0];
              const key=!p||Math.abs(p.x-x)<unit*5?null:p.x<x?'ArrowLeft':'ArrowRight';
              if(key!==prev){if(prev)send(prev,false);if(key)send(key,true);prev=key}
              if(!cooldown&&stars.some(a=>Math.hypot(a.x-x,a.y-(lawn-unit*9))<Math.min(W*.31,H*.53))){
                send('ArrowUp',true);send('ArrowUp',false);
              }
            },110);
        })()");
        bool companion=false;
        for(int i=0;i<270;i++){
            if(await fox.ExecuteScriptAsync("!playing")=="true")break;
            if(!companion && await fox.ExecuteScriptAsync("caught>=18")=="true"){
                await Snapshot(view,args,"companion");companion=true;
            }
            await Task.Delay(200);
        }
        await FrameReady(fox,"!playing && caught>=18 && points>=18");
        await Require(view,"demoRecord(sample).rush>=18 && demoRecord(sample).unlocked");
        await Snapshot(view,args,"rush-result");
        await fox.ExecuteScriptAsync(@"(()=>{
            document.getElementById('ride').click();
            const send=(key,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{key,bubbles:true}));
            let direction=null;
            const follow=setInterval(()=>{
                if(!flight){clearInterval(follow);if(direction)send(direction,false);return}
                const next=flight.rows.flat().find(item=>!item.hit&&item.at>rideTime-clock-.075);
                const key=!next||Math.abs(next.y-flight.y)<.033?null:next.y<flight.y?'ArrowUp':'ArrowDown';
                if(key!==direction){if(direction)send(direction,false);if(key)send(key,true);direction=key}
            },65)
        })()");
        await FrameReady(fox,"!!flight");
        await view.ExecuteScriptAsync("$('skyPicker').children[1].click()");
        await Task.Delay(3800);
        await Snapshot(view,args,"sky-ride");
        await TakePhoto(view);
        await view.ExecuteScriptAsync("$('skyPicker').children[2].click()");
        await Task.Delay(650);
        await Snapshot(view,args,"sky-aurora");
        await view.ExecuteScriptAsync("$('skyPicker').children[0].click()");
        await Task.Delay(650);
        await Snapshot(view,args,"sky-moon");
        for(int i=0;i<180;i++){
            if(await fox.ExecuteScriptAsync("!playing")=="true")break;
            await Task.Delay(200);
        }
        await Require(view,"demoRecord(sample).ride>0");
        await Snapshot(view,args,"sky-landing");
    }
    private static async Task TakePhoto(CoreWebView2 view) {
        await view.ExecuteScriptAsync("$('shotNotice').hidden=true;$('capture').click()");
        Exception error=null;
        try { await Require(view,"!$('shotNotice').hidden&&$('shotNotice').querySelector('img')?.naturalWidth>20",145); }
        catch(Exception ex) {error=ex;}
        if(error!=null){
            var diagnostic=await view.ExecuteScriptAsync("({toast:$('toast').textContent,demo:project.id,pending:!!photoRequest,dialog:$('dialog').open,ready:demoFrames.get(project)?.dataset.ready})");
            throw new Exception("Photo diagnostics: "+diagnostic,error);
        }
        await view.ExecuteScriptAsync("$('shotNotice').hidden=true");
    }
    private static async Task TestSound(CoreWebView2 view,CoreWebView2Frame frame) {
        // Render the sound effects into an offline buffer. No audio device
        // is opened, even when the preference is switched on during the test.
        await frame.ExecuteScriptAsync(@"(()=>{
            window.soundResult='waiting';
            const offline=new OfflineAudioContext(1,24000,48000);
            window.AudioContext=function(){
                window.soundResult='initialized';
                return new Proxy(offline,{get:(base,name)=>{
                    if(name==='state')return 'running';
                    if(name==='suspend'||name==='close')return ()=>Promise.resolve();
                    const member=base[name];
                    return typeof member==='function'?member.bind(base):member;
                }});
            };
            window.triggerSound=()=>{
                dispatchEvent(new KeyboardEvent('keydown',{key:'Shift'}));
            };
            window.renderSound=()=>{
                triggerSound();
                for(const event of ['trace','scan','sweep','gate','star','thrust','lantern','burst','leaf','clear','bump'])window.kiteFX(event);
                offline.startRendering().then(buffer=>{
                    const peak=buffer.getChannelData(0).reduce((m,n)=>Math.max(m,Math.abs(n)),0);
                    window.soundResult=peak>.01&&peak<.75?'ok':'bad';
                });
            };
            triggerSound();
        })()");
        await FrameReady(frame,"window.soundResult==='waiting' && typeof window.kiteFX==='function'");
        await view.ExecuteScriptAsync("$('appearance').click();document.querySelectorAll('.appearance [role=switch]')[2].click()");
        await Require(view,"demoSound && prefs.get('demo-audio')==='on'");
        // The preference travels via postMessage. A change in the parent
        // does not mean the visible frame has received it yet. Never render
        // the one-shot offline buffer before the input handler unlocks it.
        await view.ExecuteScriptAsync("$('close').click()");
        await FrameReady(frame,"!document.hidden && innerWidth>0 && innerHeight>0 && (window.triggerSound(),window.soundResult==='initialized')");
        await frame.ExecuteScriptAsync("window.renderSound()");
        await FrameReady(frame,"window.soundResult==='ok'");
        await view.ExecuteScriptAsync("$('appearance').click();document.querySelectorAll('.appearance [role=switch]')[2].click();$('close').click()");
        await Require(view,"!demoSound && prefs.get('demo-audio')==='off'");
    }

    private static async Task Require(CoreWebView2 view, string expression, int attempts=60) {
        for (int n=0;n<attempts;n++) {
            if(await view.ExecuteScriptAsync("Boolean(" + expression + ")") == "true") return;
            await Task.Delay(100);
        }
        throw new Exception("Integration check failed: " + expression + ". App status: " +
            await view.ExecuteScriptAsync("document.body.innerText.slice(-300)"));
    }

    private static async Task Snapshot(CoreWebView2 view, string[] args, string name) {
        if (args.Length<=2) return;
        await Task.Delay(425);
        string path=Path.Combine(Path.GetDirectoryName(args[2]),name+".png");
        using(var output=File.Create(path)) await view.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
    }
    private static async Task FrameReady(CoreWebView2Frame frame, string test,int attempts=65) {
        if(frame==null)throw new Exception("Expected a new preview frame.");
        for(int n=0; n<attempts; n++){
            if(await frame.ExecuteScriptAsync("Boolean("+test+")")=="true")return;
            await Task.Delay(100);
        }
        var observed=await frame.ExecuteScriptAsync("({title:document.title,visibility:document.visibilityState,w:innerWidth,h:innerHeight,hero:typeof hero,state:typeof state==='string'?state:'',sleep:typeof sleep==='boolean'?sleep:'',three:typeof THREE})");
        throw new Exception("Demo integration failed: "+test+" "+observed);
    }
    private static async Task TestIdeas(CoreWebView2 view,string[] args){
        await view.ExecuteScriptAsync("KiteIdeas.policy({model:'gpt-5.4-mini',mode:'effort',level:'medium',choices:['default','none','low','medium','high','xhigh']});setDraft('Make a tiny ice world.');$('options').click()");
        await Require(view,"$('ideaDraft')?.value==='Make a tiny ice world.' && !$('addView').disabled");
        foreach(var key in new[]{"side","maze","walk","race","chase"}){
            await view.ExecuteScriptAsync("document.querySelector('[data-style="+key+"]').click()");
            await Snapshot(view,args,"idea-"+key);
            // Complete each one-button sample with the visible controls.
            int finish=key=="maze"?7:3;
            if(key=="maze")await view.ExecuteScriptAsync("$('tryStyle').click()");
            for(int step=1;step<=finish;step++){
                await view.ExecuteScriptAsync("$('tryStyle').dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}))");
                string expected=step==finish?"Play again":step+" / "+finish;
                await Require(view,"document.querySelector('.tryCue').textContent==='"+expected+"' && $('ideaDraft').value==='Make a tiny ice world.'");
            }
            await view.ExecuteScriptAsync("document.querySelector('[data-style="+key+"]').click()");
        }
        await view.ExecuteScriptAsync("$('addView').click();document.querySelector('[data-tab=\"2\"]').click();document.querySelector('[data-choice=phone]').click()");
        await Snapshot(view,args,"idea-extras");
        await Require(view,"$('ideaDraft').value.includes('touch controls') && $('ideaDraft').value.includes('Three.js') && !project.busy");
        await view.ExecuteScriptAsync("$('ideaApply').click();$('thinking').click()");
        await Require(view,"$('prompt').value.includes('ice world') && document.querySelector('[data-effort=medium]')?.getAttribute('aria-pressed')==='true'");
        await Snapshot(view,args,"thinking");
        await view.ExecuteScriptAsync("document.querySelector('[data-effort=high]').click()");
        await Require(view,"KiteIdeas.override()==='high' && !$('dialog').open");
        await Snapshot(view,args,"idea-composed");
        await view.ExecuteScriptAsync("$('options').click();document.querySelector('[data-style=maze]').click();$('addView').click()");
        await Require(view,"!$('ideaDraft').value.includes('Three.js') && $('ideaDraft').value.includes('touch controls') && $('ideaDraft').value.includes('ice world')");
        await view.ExecuteScriptAsync("$('close').click();$('theme').click();$('options').click();document.querySelector('[data-tab=\"1\"]').click()");
        await Snapshot(view,args,"idea-apps");
        await view.ExecuteScriptAsync("$('close').click();$('theme').click();setDraft('Make a game in C++');$('options').click();document.querySelector('[data-tab=\"0\"]').click();document.querySelector('[data-style=walk]').click()");
        await Require(view,"$('addView').disabled && $('threeQuick').hidden");
        await view.ExecuteScriptAsync("$('close').click();setDraft('A'.repeat(4989));$('threeQuick').click()");
        await Require(view,"$('prompt').value.length===4989 && !project.busy");
        await view.ExecuteScriptAsync("$('toast').hidden=true;setDraft('Make a castle.');$('threeQuick').click();$('options').click();document.querySelector('[data-style=race]').click();$('addView').click();$('ideaApply').click()");
        await Require(view,"$('prompt').value.match(/Three.js/g).length===1 && $('prompt').value.includes('castle')");
        await view.ExecuteScriptAsync("KiteIdeas.policy({model:'kimi-k3',level:'default',choices:[],mode:'automatic'});$('thinking').click()");
        await Require(view,"!KiteIdeas.override() && document.querySelector('[data-effort=default]')?.disabled");
        await view.ExecuteScriptAsync("$('close').click();setDraft('');KiteIdeas.policy(null);paint()");
    }
    private static async Task TestClient(StudioWindow window, CoreWebView2 view, string[] args) {
        // Keep the automated input target focused inside the invisible
        // WebView. Never request foreground focus from the user's desktop.
        await view.CallDevToolsProtocolMethodAsync("Emulation.setFocusEmulationEnabled","{\"enabled\":true}");
        CoreWebView2Frame latestFrame=null;
        view.FrameCreated+=(sender,e)=>latestFrame=e.Frame;
        await Require(view,"$('screen').querySelector('iframe')?.srcdoc.includes('makeArsenal')");
        await Require(view,"preset ? ($('dialog').open && $('dialogForm').querySelectorAll('input').length===1) : true");
        await view.ExecuteScriptAsync("if(!preset)pair()");
        await Require(view,"document.querySelectorAll('#sceneDock button').length===3");
        await Snapshot(view,args,"pairing");
        await view.ExecuteScriptAsync("$('sceneDock').children[1].click()");
        await Require(view,"document.documentElement.dataset.scene==='aurora'");
        await Snapshot(view,args,"northern-lights");
        await view.ExecuteScriptAsync("$('sceneDock').children[2].click()");
        await Require(view,"document.documentElement.dataset.scene==='dawn'");
        await Snapshot(view,args,"cherry-dawn");
        await view.ExecuteScriptAsync("$('sceneDock').children[0].click()");
        await view.ExecuteScriptAsync("document.querySelector('.explore').click()");
        await Require(view,"document.querySelectorAll('.projectTile').length===9");
        foreach(var query in new[]{"three js","3d","physics",""}){
            await view.ExecuteScriptAsync("(()=>{const input=document.querySelector('.libraryTools input');input.value='"+query+"';input.dispatchEvent(new Event('input'))})()");
            var matches=query=="three js"?2:query=="3d"?3:query=="physics"?1:9;
            await Require(view,"document.querySelectorAll('.projectTile').length==="+matches);
        }
        await view.ExecuteScriptAsync("document.querySelector('.gameFilters button:nth-child(2)').click()");
        await Require(view,"document.querySelectorAll('.projectTile').length===3");
        await view.ExecuteScriptAsync("document.querySelector('.gameFilters button:last-of-type').click()");
        await Require(view,"!!document.querySelector('.projectGrid .missing button')");
        await view.ExecuteScriptAsync("document.querySelector('.projectGrid .missing button').click();document.querySelector('.projectTile').dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'ArrowRight'}))");
        await Require(view,"document.activeElement.title==='Sunset Ridge'");
        await view.ExecuteScriptAsync("document.querySelector('.projectTile[aria-current]').click()");
        await Require(view,"!$('dialog').open && !$('playGuide').hidden && $('messages').hidden");
        await view.ExecuteScriptAsync("document.querySelector('.playEngine').click();$('talkTab').click()");
        await Require(view,"$('playGuide').hidden && !$('messages').hidden && !$('chat').hidden");
        await view.ExecuteScriptAsync("$('playTab').click();document.querySelector('.playEngine').click();$('quickPlan').click()");
        await Require(view,"$('ideaDraft').value===project.lesson.prompt && !!document.querySelector('[data-choice=three]')");
        await view.ExecuteScriptAsync("$('close').click()");
        await Require(view,"!$('playGuide').hidden");
        await view.ExecuteScriptAsync("$('restart').click()");
        await Require(view,"$('screen').querySelector('iframe')?.dataset.ready==='true'");
        var fighter=latestFrame;
        await Snapshot(view,args,"restart-vault");
        await Require(view,"project===vault && demoFrames.get(vault).sandbox.contains('allow-pointer-lock')");
        await FrameReady(fighter,"typeof hero!=='undefined' && hero && state==='intro' && !sleep && !document.hidden");
        await Task.Delay(500);
        await Snapshot(view,args,"vault");
        await view.ExecuteScriptAsync("changeDemo('Turn on Low gravity')");
        await FrameReady(fighter,"lightJump && assist && !overdrive");
        await view.ExecuteScriptAsync("changeDemo('Turn off Low gravity')");
        await FrameReady(fighter,"!lightJump && assist && !overdrive");
        await fighter.ExecuteScriptAsync("$('primary').click()");
        await FrameReady(fighter,"state==='play' && arenaTime>.12 && actors.length===3");
        await Snapshot(view,args,"vault-run");
        await fighter.ExecuteScriptAsync("for(const key of ['q','w','f'])dispatchEvent(new KeyboardEvent('keydown',{key}))");
        await FrameReady(fighter,"hero.gun===1 && hero.ammo[1]<24 && hero.z<16");
        await fighter.ExecuteScriptAsync("for(const key of ['q','w','f'])dispatchEvent(new KeyboardEvent('keyup',{key}))");
        await fighter.ExecuteScriptAsync("$('pause').click()");
        await FrameReady(fighter,"state==='pause' && !keys.size && !input.fire");
        await TakePhoto(view);
        await fighter.ExecuteScriptAsync("$('quit').click()");
        await view.ExecuteScriptAsync("show(sample)");
        await Require(view,"demoFrames.get(sample)?.dataset.ready==='true'");
        var fox=latestFrame;
        await FrameReady(fox,"document.getElementById('start')");
        await Task.Delay(800);
        await Snapshot(view,args,"preview");
        await TakePhoto(view);
        await TestSound(view,fox);
        await FrameReady(fox,"innerWidth>0 && innerHeight>0 && W>0 && !document.hidden");
        await fox.ExecuteScriptAsync("el('start').click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))");
        await FrameReady(fox,"playing && trail && trail.vx>0");
        await fox.ExecuteScriptAsync("el('jump').click()");
        await Task.Delay(200);
        await Snapshot(view,args,"stormbreak");
        await fox.ExecuteScriptAsync("document.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowRight',bubbles:true}));if(!paused)el('pause').click();el('home').click()");
        await fox.ExecuteScriptAsync("el('routeName').click();el('rushPlay').click();el('start').click()");
        // Windows can deactivate a hidden verifier while another application
        // receives focus. Respect the game's auto-pause and resume normally.
        await fox.ExecuteScriptAsync("if(paused)document.getElementById('resume').click()");
        await FrameReady(fox,"!document.getElementById('hud').hidden");
        await Task.Delay(2000);
        await Snapshot(view,args,"meteor");
        if(Extended) await MeteorRound(view,fox,args);
        else await fox.ExecuteScriptAsync("document.dispatchEvent(new KeyboardEvent('keydown',{key:'p',code:'KeyP',bubbles:true}));document.getElementById('home').click()");
        await FrameReady(fox,"!document.getElementById('start').hidden");
        await fox.ExecuteScriptAsync("document.getElementById('prior').click()");
        await fox.ExecuteScriptAsync("el('routeName').click()");
        await FrameReady(fox,"!el('routes').hidden");
        await Snapshot(view,args,"routes");
        await fox.ExecuteScriptAsync("el('dragonPlay').click();el('start').click()");
        await FrameReady(fox,"dragon && playing");
        await fox.ExecuteScriptAsync(@"window.dragonTest=setInterval(()=>{
            if(!dragon||dragon.lit>=5&&dragon.phase==='carry'){clearInterval(window.dragonTest);return}
            if(paused)el('resume').click();el('pulse').click()
        },180)");
        await FrameReady(fox,"dragon.lit>=5 && dragon.phase==='carry'",350);
        await Snapshot(view,args,"dragon");
        await fox.ExecuteScriptAsync("window.lastStars=setInterval(()=>{if(!dragon||dragon.lit===9){clearInterval(window.lastStars);return}if(paused)el('resume').click();el('pulse').click()},180)");
        await FrameReady(fox,"dragon?.phase==='awake'",300);
        await Snapshot(view,args,"dragon-awake");
        await FrameReady(fox,"!playing && !el('start').hidden");
        await fox.ExecuteScriptAsync("chooseRoute(0)");
        await view.ExecuteScriptAsync("$('appearance').click();document.querySelector('.sceneChoices button:nth-child(2)').click()");
        await Snapshot(view,args,"appearance");
        await view.ExecuteScriptAsync("$('close').click();$('home').click()");
        await Snapshot(view,args,"home");
        await Require(view,"document.querySelectorAll('.projectTile').length===9");
        await view.ExecuteScriptAsync("document.querySelector('.projectTile[title=\"Orbit Garden\"]').click()");
        await Require(view,"project===orbit && $('screen').querySelector('iframe')?.srcdoc.includes('THREE.')");
        await Task.Delay(1400);
        await Snapshot(view,args,"orbit");
        await TakePhoto(view);
        var solar=latestFrame;
        await FrameReady(solar,"document.getElementById('fly')");
        await solar.ExecuteScriptAsync("el('whales').click()");
        await FrameReady(solar,"mission?.sea && !el('shoal').hidden");
        await Snapshot(view,args,"whale");
        await solar.ExecuteScriptAsync("window.lastPearl=-1;window.whaleTest=setInterval(()=>{if(!mission?.sea||mission.done){clearInterval(window.whaleTest);return} if(mission.sea.count!==window.lastPearl){window.lastPearl=mission.sea.count;const {x,y}=mission.sea.pearl;aim(x,y)}},65)");
        await FrameReady(solar,"mission.sea.count>=4",170);
        await Snapshot(view,args,"whale-swim");
        await FrameReady(solar,"mission.done && !el('pod').hidden && (mission.victory>1 || reduced.matches)",240);
        await Snapshot(view,args,"whale-pod");
        await solar.ExecuteScriptAsync("el('moonflight').click()");
        await FrameReady(solar,"mission?.sea?.night && !el('shoal').hidden");
        await Snapshot(view,args,"whale-night");
        await solar.ExecuteScriptAsync("el('back').click()");
        await solar.ExecuteScriptAsync("document.getElementById('fly').click()");
        await FrameReady(solar,"!document.getElementById('flight').hidden");
        await solar.ExecuteScriptAsync("document.getElementById('stage').dispatchEvent(new KeyboardEvent('keydown',{key:'5',code:'Digit5',bubbles:true}))");
        await Task.Delay(250);
        await Snapshot(view,args,"flight");
        // Exercise a full survey with exactly the same keyboard controls as a player.
        int scanned=0;
        foreach(var digit in new[] {5, 2, 1, 3, 6, 4}){
            await solar.ExecuteScriptAsync("document.getElementById('stage').dispatchEvent(new KeyboardEvent('keydown',{key:'"+digit+"',bubbles:true}))");
            scanned++;
            if(scanned<6) await FrameReady(solar,"parseInt(document.getElementById('progress').textContent)>="+scanned);
        }
        await FrameReady(solar,"!document.getElementById('reward').hidden");
        await Require(view,"demoRecord(orbit).seconds>0");
        await Snapshot(view,args,"expedition");
        await solar.ExecuteScriptAsync("document.getElementById('race').click()");
        await FrameReady(solar,"mission.trial && !document.getElementById('returnSurvey').hidden");
        await Snapshot(view,args,"rings");
        await TakePhoto(view);
        if(Extended){
            for(int gate=1;gate<=8;gate++){
                var target=await solar.ExecuteScriptAsync("mission.trial.gates.slice(0,1).flatMap(g=>[g.x,g.y])");
                await Pointer(view,"mousePressed",target);
                await Pointer(view,"mouseReleased",target);
                if(gate==2)await Snapshot(view,args,"warp");
                Exception failure=null;
                try {
                    // A deactivated WebView cancels the active target on blur.
                    // Tap again only if Windows cleared the destination while
                    // the ship is still approaching this same ring.
                    int taps=1;
                    for(int tick=0;tick<60;tick++){
                        await Task.Delay(100);
                        string status=await solar.ExecuteScriptAsync("mission.trial.index>="+gate+"?1:!mission.goal&&mission.finger==null&&!mission.done?2:0");
                        if(status=="1")break;
                        if(status=="2"&&taps<3){
                            await Pointer(view,"mousePressed",target);
                            await Pointer(view,"mouseReleased",target);
                            taps++;
                        }
                    }
                    await FrameReady(solar,"mission.trial.index>="+gate);
                }
                catch(Exception ex) {failure=ex;}
                if(failure!=null) {
                    await Snapshot(view,args,"gate-failure");
                    throw new Exception("Ring diagnostics "+await solar.ExecuteScriptAsync("({x:mission.x,y:mission.y,goal:mission.goal,misses:mission.trial.misses,finger:mission.finger,elapsed:mission.elapsed,playing,gate:mission.trial.gates[0]})"),failure);
                }
                if(gate==3)await Snapshot(view,args,"racing");
            }
            await FrameReady(solar,"mission.trial.won && !document.getElementById('trialResult').hidden");
            await Require(view,"demoRecord(orbit).race>0");
            await Snapshot(view,args,"rings-result");
            if(await solar.ExecuteScriptAsync("mission.trial.misses===0")=="true"){
                await FrameReady(solar,"!document.getElementById('ghost').hidden");
                await solar.ExecuteScriptAsync("document.getElementById('ghost').click();dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}))");
                await FrameReady(solar,"mission.trial.ghost && mission.elapsed>.34");
                await solar.ExecuteScriptAsync("dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowRight'}))");
                await Snapshot(view,args,"ghost");
            }
        }
        await solar.ExecuteScriptAsync("document.getElementById('returnSurvey').click()");
        await FrameReady(solar,"!document.getElementById('reward').hidden");
        await solar.ExecuteScriptAsync("document.getElementById('explore').click()");
        await view.ExecuteScriptAsync("$('ideas').children[1].click()");
        await Require(view,"orbit.html.includes('comets=true') && !connected()");
        await view.ExecuteScriptAsync("choose();document.querySelector('.projectTile[title=\"Ink Garden\"]').click()");
        await Require(view,"project===ink && inkFrame && inkFrame.srcdoc.includes('symmetry=false') && $('save').title.includes('PNG')");
        await Snapshot(view,args,"ink");
        var garden=latestFrame;
        await FrameReady(garden,"document.getElementById('mode')");
        await garden.ExecuteScriptAsync("byId('tide').click();byId('art').dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}))");
        await FrameReady(garden,"!!tide && tide.foes.length>0");
        await Task.Delay(1500);
        await Snapshot(view,args,"tide");
        await garden.ExecuteScriptAsync("byId('mode').click()");
        await FrameReady(garden,"!tide");
        await garden.ExecuteScriptAsync("byId('fly').click()");
        await FrameReady(garden,"flight && !byId('flightDock').hidden");
        await Snapshot(view,args,"butterfly");
        for(int n=0;n<5;n++){
            await garden.ExecuteScriptAsync("byId('art').dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}))");
            await Task.Delay(165);
        }
        await FrameReady(garden,"flight?.done && !byId('keepWings').hidden",120);
        await Snapshot(view,args,"butterfly-finish");
        await garden.ExecuteScriptAsync("byId('keepWings').click()");
        await Snapshot(view,args,"wings");
        await garden.ExecuteScriptAsync("byId('undo').click()");
        await garden.ExecuteScriptAsync("document.getElementById('watch').click()");
        await FrameReady(garden,"document.body.classList.contains('watching')");
        await Task.Delay(2900);
        await Snapshot(view,args,"growing");
        await TakePhoto(view);
        await garden.ExecuteScriptAsync("if(document.body.classList.contains('watching'))document.getElementById('watch').click()");
        await garden.ExecuteScriptAsync("document.getElementById('mode').click()");
        await FrameReady(garden,"!document.getElementById('bloom').hidden");
        await Snapshot(view,args,"bloom");
        int stageNumber=0;
        foreach(var total in new[]{8,9,12}){
            if(stageNumber++>0)await garden.ExecuteScriptAsync("document.getElementById('advance').click()");
            await garden.ExecuteScriptAsync("for(let i=0;i<"+total+";i++)document.getElementById('art').dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}))");
            await FrameReady(garden,"!document.getElementById('advance').hidden");
        }
        await Task.Delay(900);
        await Require(view,"demoRecord(ink).stage===3");
        await Snapshot(view,args,"garden");
        await TakePhoto(view);
        await view.ExecuteScriptAsync("choose();$('allPhotos').click()");
        await Require(view,"document.querySelectorAll('.photoThumb').length>=5");
        await Snapshot(view,args,"album");
        await view.ExecuteScriptAsync("document.querySelector('.photoThumb').click()");
        await Require(view,"document.querySelector('.photoFrame img')?.naturalWidth>20");
        await Snapshot(view,args,"photo");
        await view.ExecuteScriptAsync("document.querySelector('.photoFrame button:last-child').click()");
        await Require(view,"document.querySelector('.photoFrame img')?.naturalWidth>20");
        await view.ExecuteScriptAsync("document.querySelector('.photoFrame button:first-child').click()");
        await Require(view,"document.querySelector('.photoCaption strong').textContent==='Ink Garden'");
        await view.ExecuteScriptAsync("document.querySelector('.setCover').click();$('close').click();choose()");
        await Require(view,"document.querySelector('.projectTile[title=\"Ink Garden\"] .myCover')?.naturalWidth>0");
        await Snapshot(view,args,"my-cover");
        await view.ExecuteScriptAsync("$('allPhotos').click()");
        await Require(view,"document.querySelector('.photoThumb')");
        await view.ExecuteScriptAsync("document.querySelector('.photoThumb').click();document.querySelector('.photoActions [title=\"Delete photo\"]').click();document.querySelector('.photoActions .danger').click()");
        await Require(view,"document.querySelector('.photoThumb') && !prefs.get('photo-cover-ink')");
        await view.ExecuteScriptAsync("$('close').click()");
        await garden.ExecuteScriptAsync("document.getElementById('mode').click()");
        await garden.ExecuteScriptAsync("byId('clear').click();byId('vine').click();byId('fold').click();byId('counts').lastElementChild.click()");
        await FrameReady(garden,"radial && slices===8 && !byId('folds').hidden");
        await Snapshot(view,args,"kaleidoscope");
        await garden.ExecuteScriptAsync("byId('fold').click()");
        if(Extended){
            for(int petal=0;petal<3;petal++){
                for(int i=0;i<=32;i++){
                    string xy=await garden.ExecuteScriptAsync("(()=>{const t="+i+"/32,r=innerHeight*(.065+.30*t),a="+petal+"*.21+.24*Math.sin(t*Math.PI*2);return [innerWidth*.5+Math.sin(a)*r,innerHeight*.5-Math.cos(a)*r]})()");
                    await Pointer(view,i==0?"mousePressed":i==32?"mouseReleased":"mouseMoved",xy);
                }
            }
            await FrameReady(garden,"past.at(-1)?.copies?.length===8 && !pending");
            await garden.ExecuteScriptAsync("byId('undo').click();byId('redo').click()");
            await Snapshot(view,args,"prism");
        }
        await garden.ExecuteScriptAsync("byId('foldOff').click()");
        await view.ExecuteScriptAsync("const sketch=inkFrame.contentWindow,oldDownload=download;download=(blob,ext)=>window.testPNG=blob.size>100&&blob.type==='image/png'&&ext==='.png';$('ideas').firstElementChild.click();$('save').click()");
        await Require(view,"ink.html.includes('symmetry=true') && window.testPNG===true");
        await view.ExecuteScriptAsync("download=oldDownload;setDraft('pink ink');show(sample);show(ink);$('source').click();$('visual').click()");
        await Require(view,"(!document.body.moveBefore||inkFrame.contentWindow===sketch)&&!inkFrame.hidden && $('prompt').value==='pink ink'");
        if(Extended){
            await garden.ExecuteScriptAsync("window.photoEvents=[];addEventListener('error',e=>photoEvents.push(e.message));addEventListener('message',e=>photoEvents.push(e.data.type));requestAnimationFrame(()=>{window.canvasReady=!!saveSketch()})");
            await FrameReady(garden,"window.canvasReady && !document.hidden && art.clientWidth>0");
            await view.ExecuteScriptAsync("window.shotReply=[];addEventListener('message',e=>shotReply.push([e.data.type,e.source===inkFrame?.contentWindow,e.data.blob?.size,e.data.sketch?.length]))");
            Exception issue=null;
            try { await TakePhoto(view); }
            catch(Exception ex) { issue=ex; }
            if(issue!=null){
                var state=await garden.ExecuteScriptAsync("({photoEvents,w:art.width,h:art.height,s:saveSketch()?.length,hidden:document.hidden})");
                var receipt=await view.ExecuteScriptAsync("shotReply");
                throw new Exception("Ink photo request "+state+" and reply "+receipt,issue);
            }
        }
        await view.ExecuteScriptAsync("show(sample);setScene('dusk')");
        await view.ExecuteScriptAsync("const firstPreview = $('screen').firstElementChild; $('phone').click()");
        await Require(view,"$('screen').firstElementChild===firstPreview && $('phone').getAttribute('aria-pressed')==='true' && (innerWidth<=775||firstPreview.clientWidth<=390)");
        await Snapshot(view,args,"phone");
        await view.ExecuteScriptAsync("$('rotate').click()");
        await Require(view,"$('screen').classList.contains('landscape') && firstPreview.clientHeight<=390");
        await view.ExecuteScriptAsync("$('phone').click();$('source').click()");
        await Require(view,"$('screen').querySelector('pre')?.textContent===project.html && document.querySelector('.tok-tag') && $('screen').querySelector('.code-line')");
        await Snapshot(view,args,"code");
        await view.ExecuteScriptAsync("$('openCopy').click()");
        await Require(view,"$('editSource')?.value===project.html && $('editRun')");
        await Require(view,"document.querySelector('.ke-layer')?.hidden===false && document.querySelector('.ke-colors .tok-tag')");
        await Task.Delay(1200);
        await Snapshot(view,args,"editor");
        await view.ExecuteScriptAsync("const newCode='<h1>My own game</h1>'; $('editSource').value=newCode; $('editSource').dispatchEvent(new Event('input')); $('editRun').click()");
        await Require(view,"document.querySelector('.runSlot iframe')?.srcdoc.includes(newCode)&&document.querySelector('.runSlot iframe').sandbox.value==='allow-scripts' && !project.html.includes(newCode)");
        await view.ExecuteScriptAsync("$('deskClose').click()");
        await Require(view,"!document.querySelector('.desk') && $('openCopy').title==='Resume edit'");
        await view.ExecuteScriptAsync("$('openCopy').click()");
        await Require(view,"$('editSource')?.value===newCode");
        await view.ExecuteScriptAsync("$('resetCopy').click();document.querySelector('.reset .primary').click()");
        await Require(view,"$('editSource')?.value===project.html");
        await view.ExecuteScriptAsync("$('deskClose').click()");
        await Require(view,"!document.querySelector('.desk')");
        // Keep the user's clipboard completely out of the test.
        await view.ExecuteScriptAsync("$('findSource').click();const findBox=document.querySelector('.findBar input');findBox.value='canvas';findBox.dispatchEvent(new Event('input'))");
        await Require(view,"CSS.highlights.has('kite-match') && !document.querySelector('.findBar .icon').disabled");
        await Snapshot(view,args,"find");
        await view.ExecuteScriptAsync("findBox.value='[';findBox.dispatchEvent(new Event('input'));$('findSource').click();document.querySelector('.fileBar .wrapToggle').click()");
        await Require(view,"document.querySelector('pre.wrap').textContent===project.html");
        await view.ExecuteScriptAsync("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>window.testCopy=value}});document.querySelector('.fileBar button:last-child').click()");
        await Require(view,"window.testCopy===project.html && document.querySelector('.fileBar button:last-child').textContent==='Copied'");
        await view.ExecuteScriptAsync("delete navigator.clipboard;delete window.testCopy");
        await view.ExecuteScriptAsync("$('visual').click();$('theme').click()");
        await Require(view,"firstPreview===$('screen').querySelector('iframe') && !firstPreview.hidden");
        await Require(view,"document.documentElement.dataset.theme==='light'");
        await Snapshot(view,args,"light");
        await view.ExecuteScriptAsync("$('theme').click();$('expand').click()");
        await Require(view,"!$('conversation').offsetWidth && $('screen').offsetWidth");
        await view.ExecuteScriptAsync("$('expand').click()");
        var originalBounds=window.Bounds;
        var originalMin=window.MinimumSize;
        var scale=double.Parse(await view.ExecuteScriptAsync("devicePixelRatio"),System.Globalization.CultureInfo.InvariantCulture);
        window.MinimumSize=System.Drawing.Size.Empty;
        window.ClientSize=new System.Drawing.Size((int)(390*scale),(int)(615*scale));
        await Require(view,"innerWidth<420 && $('mobile').offsetWidth && !$('conversation').offsetWidth");
        await Snapshot(view,args,"narrow");
        await fox.ExecuteScriptAsync("el('routeName').click()");
        await Snapshot(view,args,"narrow-routes");
        await fox.ExecuteScriptAsync("el('dragonPlay').click();el('start').click();el('pulse').click()");
        await FrameReady(fox,"dragon && playing");
        await Snapshot(view,args,"narrow-dragon");
        await fox.ExecuteScriptAsync("if(!paused)el('pause').click();el('home').click();chooseRoute(0)");
        await view.ExecuteScriptAsync("show(orbit)");
        await Task.Delay(650);
        await Snapshot(view,args,"narrow-orbit");
        await solar.ExecuteScriptAsync("el('whales').click()");
        await FrameReady(solar,"mission?.sea && !el('shoal').hidden");
        await Snapshot(view,args,"narrow-whale");
        await solar.ExecuteScriptAsync("el('back').click()");
        await view.ExecuteScriptAsync("show(ink)");
        await Snapshot(view,args,"narrow-ink");
        await garden.ExecuteScriptAsync("byId('fly').click()");
        await FrameReady(garden,"flight && !byId('flightDock').hidden");
        await Snapshot(view,args,"narrow-butterfly");
        await view.ExecuteScriptAsync("show(vault)");
        await FrameReady(fighter,"state==='intro' && !sleep && innerWidth>0");
        await Snapshot(view,args,"narrow-vault");
        await garden.ExecuteScriptAsync("byId('mode').click()");
        await view.ExecuteScriptAsync("show(sample)");
        await view.ExecuteScriptAsync("$('mobileChat').click()");
        await Require(view,"$('conversation').offsetWidth && !$('stage').offsetWidth && document.body.scrollWidth===innerWidth");
        await Snapshot(view,args,"narrow-chat");
        await view.ExecuteScriptAsync("setDraft('Build a game on the moon');$('options').click();document.querySelector('[data-tab=\"0\"]').click();document.querySelector('[data-style=chase]').click();$('addView').click()");
        await Require(view,"$('ideaDraft').value.includes('Three.js') && $('dialog').scrollWidth<=$('dialog').clientWidth+1");
        await Snapshot(view,args,"narrow-plan");
        await view.ExecuteScriptAsync("document.querySelector('[data-style=side]').click()");
        string center=await view.ExecuteScriptAsync("(()=>{const r=$('tryStyle').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
        await view.CallDevToolsProtocolMethodAsync("Input.dispatchTouchEvent","{\"type\":\"touchStart\",\"touchPoints\":["+center+"]}");
        await view.CallDevToolsProtocolMethodAsync("Input.dispatchTouchEvent","{\"type\":\"touchEnd\",\"touchPoints\":[]}");
        await Require(view,"document.querySelector('.tryCue').textContent==='1 / 3'");
        await view.ExecuteScriptAsync("$('ideaApply').click();$('options').click()");
        await Require(view,"$('ideaDraft').value.includes('moon') && !connected()");
        await view.ExecuteScriptAsync("$('close').click();KiteIdeas.usedPlan();setDraft('');$('toast').hidden=true");
        await view.ExecuteScriptAsync("$('mobilePreview').click();pair()");
        await Snapshot(view,args,"narrow-pairing");
        window.MinimumSize=originalMin;
        window.Bounds=originalBounds;
        await Require(view,"innerWidth>775");
        await view.ExecuteScriptAsync("$('close').click()");
        await view.ExecuteScriptAsync("$('skyPicker').lastElementChild.click()");
        await Require(view,"project.html.includes('aurora=true') && $('screen').querySelector('iframe')===firstPreview");
        await Snapshot(view,args,"aurora");
        await view.ExecuteScriptAsync("$('skyPicker').children[1].click()");
        await Require(view,"project.html.includes('sunset=true') && project.html.includes('aurora=false')");
        await Snapshot(view,args,"sunset");
        await view.ExecuteScriptAsync("changeDemo('add a scarf')");
        await Require(view,"project.html.includes('scarf=true') && $('screen').querySelector('iframe')===firstPreview");
        if (args.Length<=4) return;
        await view.ExecuteScriptAsync("if(preset)pair()");
        await view.ExecuteScriptAsync("if(!preset)pair(); const fieldList = $('dialogForm').querySelectorAll('input'); if(!preset)fieldList[0].value='"+ args[3] +"'; fieldList[fieldList.length-1].value='"+args[4]+"'; $('dialogForm').requestSubmit()");
        await Require(view,"$('dialogTitle').textContent==='New project'");
        await view.ExecuteScriptAsync("$('dialogForm').querySelector('input').value='Test game'; $('dialogForm').requestSubmit()");
        await Require(view,"project.title==='Test game'");
        await view.ExecuteScriptAsync("choose()");
        await Require(view,"document.querySelectorAll('.projectTile').length===10 && document.querySelector('.projectTile[aria-current]')");
        await Snapshot(view,args,"library");
        await view.ExecuteScriptAsync("document.querySelector('.projectSettings').click();$('dialogForm').querySelector('input').value='Riverside';$('dialogForm').requestSubmit()");
        await Require(view,"project.title==='Riverside' && document.querySelector('.projectSettings')");
        await view.ExecuteScriptAsync("document.querySelector('.projectSettings').click();document.querySelector('.manage .row').click();$('dialogForm').requestSubmit()");
        await Require(view,"project===vault && projects.length===0 && $('archiveProjects')");
        await view.ExecuteScriptAsync("$('archiveProjects').click()");
        await Require(view,"document.querySelector('.archive .row')?.title==='Restore Riverside'");
        await view.ExecuteScriptAsync("document.querySelector('.archive .row').click()");
        await Require(view,"projects.length===1 && document.querySelector('.projectTile[title=\"Riverside\"]')");
        await view.ExecuteScriptAsync("document.querySelector('.projectTile[title=\"Riverside\"]').click()");
        await Require(view,"project.title==='Riverside' && !$('dialog').open");
        await view.ExecuteScriptAsync("$('close').click()");
        await view.ExecuteScriptAsync("document.querySelector('.welcome .row:nth-of-type(2)').click()");
        await Require(view,"isTest && $('prompt').value.includes('stars')");
        await view.ExecuteScriptAsync("isTest=false;$('prompt').value='';paint();preview()");
        await TestIdeas(view,args);
        await Snapshot(view,args,"empty");
        await view.ExecuteScriptAsync("const beforeJob=project;project={...project,title:'Sky Islands',busy:true,buildId:'fixture',messages:[{role:'user',text:'Build a floating island with a lighthouse in Three.js.'}],status:'Working in OpenCode'};paint();preview();project.status='Editing project files';updateStatus();document.querySelector('.buildLog summary').click()");
        await Require(view,"document.querySelectorAll('.buildLog li').length===2 && document.querySelector('.buildScene span')?.textContent==='Editing project files'");
        await Snapshot(view,args,"progress");
        await view.ExecuteScriptAsync("project=beforeJob;paint();preview()");
        await view.ExecuteScriptAsync("const savedProjects=projects;projects=[...projects,{id:'a',title:'3D World'},{id:'b',title:'Arcade Rally'},{id:'c',title:'Drawing App'}];choose();const searchBox=document.querySelector('.filter input');searchBox.value='arcade';searchBox.dispatchEvent(new Event('input'))");
        await Require(view,"document.querySelectorAll('.projectTile').length===1 && document.querySelector('.projectTile').title==='Arcade Rally'");
        await view.ExecuteScriptAsync("$('close').click();projects=savedProjects");
        await view.ExecuteScriptAsync("newProject();document.querySelector('.create .starter:nth-child(2)').click()");
        await Require(view,"document.querySelector('.create input').value==='Sky Islands'");
        await Snapshot(view,args,"starters");
        await view.ExecuteScriptAsync("$('close').click()");
        await view.ExecuteScriptAsync("document.querySelector('.welcome .row:nth-of-type(2)').click();document.querySelector('.inspiration .starter:nth-of-type(2)').click()");
        await Require(view,"$('prompt').value.includes('Three.js') && $('prompt').value.includes('Sea glass')");
        await view.ExecuteScriptAsync("isTest=true;paint();const chatFixture=document.createElement('div');formatReply(chatFixture,'**Play** with `space` <img src=x>')");
        await Require(view,"chatFixture.querySelector('strong').textContent==='Play' && chatFixture.querySelector('code').textContent==='space' && !chatFixture.querySelector('img')");
        await view.ExecuteScriptAsync("$('prompt').value='a sunset sky';$('chat').requestSubmit()");
        await Require(view,"project.html.includes('sunset=true') && !project.busy");
        await view.ExecuteScriptAsync("$('prompt').value='add a scarf';$('chat').requestSubmit()");
        await Require(view,"project.html.includes('sunset=true') && project.html.includes('scarf=true') && !project.busy && project.messages.length===4");
        await view.ExecuteScriptAsync("$('versions').click()");
        await Require(view,"document.querySelectorAll('.timeItem').length===2 && document.querySelector('.timeArea iframe')?.srcdoc.includes('scarf=false')");
        await Snapshot(view,args,"versions");
        await view.ExecuteScriptAsync("document.querySelector('.timeItem').click()");
        await Require(view,"document.querySelector('.timeArea iframe')?.srcdoc.includes('scarf=true')");
        await view.ExecuteScriptAsync("$('deskClose').click()");
        await view.ExecuteScriptAsync("setDraft('Keep the river.');drawPicture(); $('dialogForm').querySelector('input').value='A mountain'; $('dialogForm').requestSubmit()");
        await Require(view,"project.messages.length===6 && !project.busy && $('prompt').value==='Keep the river.' && $('screen').querySelector('img')?.naturalWidth>600 && !$('artTab').hidden");
        await view.ExecuteScriptAsync("isTest=false;paint();preview();$('useImage').click()");
        await Require(view,"document.querySelectorAll('.placeArt .row').length===3");
        await Snapshot(view,args,"art-choices");
        await view.ExecuteScriptAsync("document.querySelector('.placeArt .row').click()");
        await Require(view,"!$('dialog').open && $('prompt').value.startsWith('Keep the river.') && $('prompt').value.includes('full-screen background') && !project.busy");
        await Snapshot(view,args,"art");
        await view.ExecuteScriptAsync("isTest=true;$('prompt').value='';paint()");
        await view.ExecuteScriptAsync("$('visual').click()");
        await Require(view,"$('screen').querySelector('iframe')?.srcdoc.includes('sunset=true')");
        await view.ExecuteScriptAsync("const artSource='<img id=scene><script>document.getElementById(\u0022scene\u0022).src=window.KITE_ART</script>';project.html=artSource;preview();htmlExport(artSource).text().then(raw=>window.hasArt=raw.includes(project.images[0].dataUrl));");
        await Require(view,"window.hasArt && !project.html.includes('data:image')");
        await FrameReady(latestFrame,"document.getElementById('scene')?.naturalWidth>600");
        await view.ExecuteScriptAsync("const beforeArtCopy=project;isTest=false;preview();$('remix').click();$('dialogForm').querySelector('input').value='Morning copy';$('dialogForm').requestSubmit()");
        await Require(view,"project.title==='Morning copy' && project.html===artSource && project.images[0].dataUrl===beforeArtCopy.images[0].dataUrl && project.id!==beforeArtCopy.id");
        await FrameReady(latestFrame,"document.getElementById('scene')?.naturalWidth>600");
        await view.ExecuteScriptAsync("isTest=true;show(beforeArtCopy);$('visual').click()");
        await Require(view,"!artView && !codeView");
        await view.ExecuteScriptAsync("window.addEventListener('message',e=>{if(e.source===$('screen').querySelector('iframe')?.contentWindow)document.body.dataset.scene=e.data});project.html='<script>try {const s=new THREE.Scene(),c=new THREE.PerspectiveCamera(70,1,.1,10),r=new THREE.WebGLRenderer();r.setSize(80,80);c.position.z=2;s.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshNormalMaterial()));r.render(s,c);parent.postMessage(r.info.render.triangles===12?1:2,\u0022*\u0022)} catch(e){parent.postMessage(e.message,\u0022*\u0022)}</script>';preview()");
        await Task.Delay(1400);
        Console.WriteLine("Three.js WebGL test (1 = cube rendered): " + await view.ExecuteScriptAsync("document.body.dataset.scene"));
        await Require(view,"document.body.dataset.scene==='1'");
        await view.ExecuteScriptAsync("show({...project,artMode:false,html:'',cpp:'int main() {return 0;}'})");
        await Require(view,"$('screen').querySelector('pre')?.textContent===project.cpp && $('save').title==='Save C++ source' && document.querySelector('.code-line')");
        await view.ExecuteScriptAsync("isTest=false;preview();$('remix').click();$('dialogForm').requestSubmit()");
        await Require(view,"project.title==='Riverside copy' && project.cpp.includes('int main') && !project.busy");
        await view.ExecuteScriptAsync("forget()");
        await Require(view,"project===vault && !connected()");
        await view.ExecuteScriptAsync("window.beforeReload=true");
        view.Reload();
        await Require(view,"!window.beforeReload && typeof photographs==='object' && sample.html.includes('STARCATCHER') && document.readyState==='complete'");
        await view.ExecuteScriptAsync("openPhotos()");
        await Require(view,"document.querySelectorAll('.photoThumb').length>=4 && document.querySelector('.photoThumb img').naturalWidth>0");
        if(Extended){
            await Require(view,"demoRecord(orbit).race>0 && demoRecord(sample).ride>0 && demoRecord(ink).stage===3");
            await view.ExecuteScriptAsync("document.querySelector('.photoThumb').click()");
            await Require(view,"document.querySelector('.openDrawing') && document.querySelector('.photoFrame img').naturalWidth>0");
            await Snapshot(view,args,"drawing");
            await view.ExecuteScriptAsync("document.querySelector('.openDrawing').click()");
            await Require(view,"project===ink && inkFrame?.dataset.ready==='true' && $('toast').textContent.includes('Drawing opened')");
            await Snapshot(view,args,"reopened");
            await Require(view,"$('toast').hidden");
            var inkAgain=latestFrame;
            await inkAgain.ExecuteScriptAsync("byId('mode').click()");
            await FrameReady(inkAgain,"!byId('pageMenu').disabled");
            await inkAgain.ExecuteScriptAsync("byId('pageMenu').click()");
            await FrameReady(inkAgain,"!byId('pages').hidden");
            await Snapshot(view,args,"flowers");
            await inkAgain.ExecuteScriptAsync("byId('pages').children[1].click()");
            await FrameReady(inkAgain,"byId('level').textContent.includes('Sun wheel') && byId('stage').textContent.includes('0 / 9') && byId('pages').hidden");
            await view.ExecuteScriptAsync("show(orbit);mobile(false)");
            await Require(view,"demoFrames.get(orbit)?.dataset.ready==='true'");
            var orrery=latestFrame;
            await FrameReady(orrery,"!mission && !document.getElementById('quickRace').hidden");
            await Snapshot(view,args,"return-flight");
            await orrery.ExecuteScriptAsync("document.getElementById('quickRace').click()");
            await FrameReady(orrery,"mission.trial && mission.trial.survey===null && document.getElementById('returnSurvey').textContent.includes('All orbits')");
            await orrery.ExecuteScriptAsync("document.getElementById('returnSurvey').click()");
            await FrameReady(orrery,"!mission && !document.getElementById('quickRace').hidden && document.getElementById('reward').hidden");
            await view.ExecuteScriptAsync("show(sample);$('restart').click()");
            await Require(view,"demoFrames.get(sample)?.dataset.ready==='true'");
            var foxAgain=latestFrame;
            await FrameReady(foxAgain,"rideBest>0 && rideUnlocked && innerWidth>0 && innerHeight>0 && W>0 && !document.hidden");
            await foxAgain.ExecuteScriptAsync("el('prior').click()");
            await FrameReady(foxAgain,"rideRoute && !playing && !document.hidden");
            await Snapshot(view,args,"return-ride");
            await foxAgain.ExecuteScriptAsync("el('start').click()");
            await FrameReady(foxAgain,"!!flight");
            foreach(var id in new[]{"ridge","farm","wreck","signal","ember"}){
                await view.ExecuteScriptAsync("show("+id+");mobile(false)");
                await Require(view,"demoFrames.get("+id+")?.dataset.ready==='true'");
                await FrameReady(latestFrame,id=="ridge"?"ready && !document.getElementById('start').disabled":id=="ember"?"loaded":id=="farm"?"cells.length===16":id=="wreck"?"mode==='title'":"state==='intro'");
                await latestFrame.ExecuteScriptAsync(id=="ridge"?"document.getElementById('start').click()":id=="ember"?"play()":id=="farm"?"use(4)":id=="wreck"?"start();fire(683,365)":"start()");
                await FrameReady(latestFrame,id=="ridge"?"mode==='count'||mode==='play'":id=="ember"?"run.mode==='play'&&run.foes.length>0":id=="farm"?"stock[0]===1":id=="wreck"?"mode==='play'&&moves>0":"state==='play'");
                await TakePhoto(view);
                if(id=="farm"){
                    await Require(view,"demoRecord(farm).farm?.[2]===1");
                    await view.ExecuteScriptAsync("$('restart').click()");
                    await Require(view,"demoFrames.get(farm)?.dataset.ready==='true'");
                    await FrameReady(latestFrame,"stock[0]===1 && plots[4].type===-1");
                }
                await view.ExecuteScriptAsync("$('guide').click();$('guideCode').click()");
                await Require(view,"codeView && document.querySelector('.findBar input')?.value===project.lesson.find && document.querySelector('.findBar .count')?.textContent.includes('1 / ')");
                await view.ExecuteScriptAsync("$('visual').click()");
            }
            await view.ExecuteScriptAsync("$('quickCopy').click()");
            await Require(view,"inspection?.open && inspection.querySelector('.editLesson select')?.options.length===4");
            await view.ExecuteScriptAsync("inspection.querySelector('.editLesson button:last-child').click()");
            await Require(view,"inspection.querySelector('iframe')?.srcdoc.includes('companion=true') && !project.html.includes('companion=true')");
            await view.ExecuteScriptAsync("endInspection();$('guide').click();$('guidePrompt').click()");
            await Require(view,"$('ideaDraft').value.includes('Phaser') && document.querySelector('[data-choice=phaser]')?.getAttribute('aria-pressed')==='true'");
            await view.ExecuteScriptAsync("$('close').click()");
        }
        Console.WriteLine("Verified offline sample, device pairing, project creation, follow-up build and art preview with a temporary test host.");
    }
    private static async Task CheckGatewayAsync(Microsoft.Web.WebView2.Core.CoreWebView2 web)
    {
        // Use a fresh ephemeral loopback port. No running gateway or API key is needed.
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        try
        {
            int port = ((IPEndPoint)listener.LocalEndpoint).Port;
            var exchange = Task.Run(async () => {
                for (int i = 0; i < 2; i++)
                {
                    using (var client = await listener.AcceptTcpClientAsync())
                    using (var stream = client.GetStream())
                    using (var reader = new StreamReader(stream, Encoding.ASCII))
                    {
                        string request = await reader.ReadLineAsync();
                        if (!request.StartsWith(i == 0 ? "OPTIONS " : "GET ")) throw new Exception(request);
                        bool trusted = false;
                        string header;
                        while (!String.IsNullOrEmpty(header = await reader.ReadLineAsync()))
                            trusted |= header.Equals("Origin: " + StudioWindow.Origin, StringComparison.OrdinalIgnoreCase);
                        if (!trusted) throw new Exception("Wrong origin");
                        byte[] data = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: 2\r\n" +
                            "Access-Control-Allow-Origin: " + StudioWindow.Origin + "\r\n" +
                            "Access-Control-Allow-Headers: Authorization, Content-Type\r\n" +
                            "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\r\nok");
                        await stream.WriteAsync(data, 0, data.Length);
                    }
                }
            });
            await web.ExecuteScriptAsync("fetch('http://127.0.0.1:" + port +
                "/fixture',{headers:{Authorization:'test'}}).then(r=>r.text()).then(t=>document.title=t);void 0;");
            if (await Task.WhenAny(exchange, Task.Delay(4500)) != exchange)
                throw new Exception("Local network permission or CORS failed.");
            await exchange;
            for (int i = 0; i < 20; ++i) {
                if (web.DocumentTitle == "ok") return;
                await Task.Delay(100);
            }
            throw new Exception("Could not read the fixture response.");
        }
        finally { listener.Stop(); }
    }

    [STAThread]
    public static int Main(string[] args)
    {
        // Only this hidden verifier uses these process-local options. Desktop
        // occlusion should not suspend its WebView in the middle of a flight.
        // The games still see their own visibility changes and focus events.
        const string flags = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
        Environment.SetEnvironmentVariable(flags, (Environment.GetEnvironmentVariable(flags) ?? "") +
            " --disable-backgrounding-occluded-windows --disable-renderer-backgrounding" +
            " --disable-background-timer-throttling --disable-features=CalculateNativeWinOcclusion");
        Application.EnableVisualStyles();
        int code = 1;
        using (var window = new StudioWindow())
        using (var deadline = new Timer { Interval = args.Length > 1 ? (Extended ? 420000 : 270000) : 45000 })
        {
            window.ShowInTaskbar = false;
            window.Opacity = 0;
            deadline.Tick += delegate { Console.Error.WriteLine("Windows integration suite timed out."); window.Close(); };
            window.Shown += async delegate {
                try
                {
                    deadline.Start();
                    await window.StartAsync(Path.Combine(args[0], "web"), args.Length>5 ? args[5] : Path.Combine(args[0], "profile"));
                    var web = window.Browser.CoreWebView2;
                    string result = await web.ExecuteScriptAsync("document.readyState");
                    for (int i = 0; i < 100; ++i)
                    {
                        await System.Threading.Tasks.Task.Delay(100);
                        if (window.IsDisposed) return;
                        result = await web.ExecuteScriptAsync(args.Length > 1
                            ? "document.readyState === 'complete' && document.body && document.body.innerText.trim().length > 16"
                            : "document.title === 'Frame protected'");
                        if (result == "true") break;
                    }
                    if (result != "true" || web.Source != StudioWindow.Origin + "/index.html")
                        throw new Exception("WebView smoke check failed, title " + web.DocumentTitle);
                    if (args.Length == 1) await CheckGatewayAsync(web);
                    if (args.Length>1) await TestClient(window,web,args);
                    Console.WriteLine("Rendered " + web.Source + " in " + web.Environment.BrowserVersionString);
                    code = 0;
                }
                catch (Exception ex) { Console.Error.WriteLine(ex); }
                finally { window.Close(); }
            };
            Application.Run(window);
        }
        return code;
    }
}
