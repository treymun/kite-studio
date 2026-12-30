'use strict';
// The plan, any unsubmitted text and this device's next level stay in memory.
window.KiteIdeas=(()=>{
  const details={
    default:['Auto','Use the model’s usual setting. A good place to start.'],
    none:['Off','Skip extra thinking for a small change like renaming a button.'],
    minimal:['Minimal','Use very little time on a quick edit.'],
    low:['Low','Try this for small changes like jumping a little higher.'],
    medium:['Medium','For everyday builds like a new level or a score counter.'],
    high:['High','Think longer about bugs and rules that work together.'],
    xhigh:['Extra high','Spend extra time planning big changes across files.'],
    max:['Maximum','Allow the most thinking time for especially difficult problems.']
  };
  const starterHelp=[
    'Run and jump to collect fireflies. Plays in Preview.',
    'Drag to turn a little island in 3D. Three.js draws the world right in Preview.',
    'Draw with a finger or mouse. Pick a brush, change colors and undo mistakes.',
    'Bounce the ball with a paddle. This version runs on the host Windows PC only. Choose Pixel game to play here.'
  ];
  let plan='',policy=null,chosen='';
  const level=()=>chosen||policy?.level||'default';
  function refresh(){
    const demo=isDemo(project),live=connected()&&!isTest&&!demo;
    const entry=$('options'),thinking=$('thinking'),model=$('model');
    const title=demo||isTest?(plan?'Open draft':'Plan project'):'Add to prompt';
    if(entry.dataset.title!==title){entry.dataset.title=title;entry.innerHTML=icon(plan&&!live?'edit':'add')+title}
    entry.hidden=project.busy;
    thinking.hidden=!live||!policy||project.busy;
    model.hidden=!thinking.hidden;
    if(!thinking.hidden){
      const label='Thinking · '+details[level()][0];
      if(thinking.dataset.label!==label){
        thinking.dataset.label=label;thinking.innerHTML=label+icon('down');
      }
      thinking.dataset.override=chosen?'yes':'no';
      thinking.title=policy.model+' · '+(chosen?'Next message only':policy.choices.length?'Choose how long to think':'Host setting');
    }
    let quick=$('threeQuick');
    if(!quick&&live&&!project.busy){
      quick=button('3D · Three.js','chip',quickThree,'cube');
      quick.id='threeQuick';$('ideas').prepend(quick);
    }
    if(quick){
      const included=hasThree($('prompt').value);
      quick.hidden=!live||!!engineIn($('prompt').value)&&!hasThree($('prompt').value)||project.busy||native($('prompt').value)||hasFlat($('prompt').value)||hasApp($('prompt').value);
      quick.setAttribute('aria-pressed',included);
      quick.title=included?'Three.js is in your message. Click to review.':'Add Three.js to make a 3D world you can play here.';
    }
  }
  function setPolicy(value){
    chosen='';policy=null;
    if(value&&typeof value.model==='string'&&typeof value.level==='string'&&Object.hasOwn(details,value.level)&&Array.isArray(value.choices)){
      policy={...value,choices:value.choices.filter(k=>typeof k==='string'&&Object.hasOwn(details,k))};
    }
    refresh();
  }
  function thinkingDialog(){
    if(!policy)return;
    const form=modal('Thinking level','effortSheet');
    const label=node('p','effortModel',policy.model);
    const fixed=!policy.choices.length;
    const help=node('p','effortHint',fixed?
      (policy.mode==='automatic'?'This model uses its usual setting. Kite has no adjustable levels for it.':
      'Your host chose '+details[level()][0]+'. Only the host can change it.') :
      'Pick a level for your next message. More thinking can take longer and use more credits. Pictures are separate.');
    form.append(label,help);
    const menu=node('div','effortList');form.append(menu);
    for(const key of fixed?[level()]:policy.choices){
      const [name,tip]=details[key];
      const active=level()===key;
      const b=button('','',()=>{
        chosen=key===policy.level?'':key;
        $('dialog').close();refresh();$('prompt').focus();
      });
      b.dataset.effort=key;
      b.setAttribute('aria-pressed',active);
      const text=node('span');
      text.append(node('strong','',name+(key===policy.level?'  ·  Host':'')),node('span','',
        key==='default'&&policy.mode==='budget'?'Leave extra thinking off. Choose a level to turn it on.':tip));
      b.append(text);b.insertAdjacentHTML('beforeend',icon('check'));
      b.disabled=fixed;
      menu.append(b);
    }
    if(!fixed)menu.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    else form.append(button('Got it','primary',()=>$('dialog').close()));
  }
  const three='Use Three.js for real 3D in Kite Preview. Keep it playable offline.';
  // The last field links each tool to a playable example in the library.
  const tools=[
    ['three','Three.js','cube','Explore a 3D world like Cinder Vault.',three,vault],
    ['babylon','Babylon.js','cube','Race in 3D with a chase camera like Sunset Ridge.','Use Babylon.js for 3D in Kite Preview.',ridge],
    ['canvas','Canvas 2D','image','Draw pixel art or animate a hero like Starcatcher.','Draw this with JavaScript and Canvas 2D.',sample],
    ['phaser','Phaser','game','Fight enemies and grab loot like Ember Hollow.','Use Phaser 3 for this 2D game in Kite Preview.',ember],
    ['matter','Matter.js','game','Stack and topple blocks like Breakwater.','Use Matter.js physics and draw the result with Canvas 2D.',wreck],
    ['rot','ROT.js','code','Find paths through a maze like Dead Signal.','Use ROT.js for grid navigation with a Canvas 2D view.',signal],
    ['svg','SVG.js','image','Tap and move shapes like the crops in Clover Cove.','Use SVG.js to draw interactive vector shapes.',farm]
  ];
  // Keep the subject and mechanics when changing an example's tool. Match
  // only known, unedited phrases from the starter or the lesson. Handwritten
  // instructions still need an explicit edit before they can be replaced.
  const examples=[
    [starters[1].prompt,'Use Three.js to make','Make'],
    [vault.lesson.prompt,'first-person Three.js adventure','first-person adventure'],
    [ridge.lesson.prompt,'3D snow race with Babylon.js','snow race'],
    [signal.lesson.prompt,'Use ROT.js for navigation and Canvas 2D to draw it. ',''],
    [sample.lesson.prompt,'JavaScript and Canvas 2D platformer','platformer'],
    [ember.lesson.prompt,'Use Phaser 3 to make','Make'],
    [wreck.lesson.prompt,' with Matter.js and Canvas 2D',''],
    [ink.lesson.prompt,'Canvas 2D game','game'],
    [farm.lesson.prompt,'Use SVG.js to make','Make'],
    [orbit.lesson.prompt,'Use Three.js and Canvas 2D to build','Build']
  ];
  function withoutTool(text){
    const keep=remove(text,tools.map(r=>r[4]));
    return keep.split('\n').map(line=>{
      const example=examples.find(([prompt])=>line.startsWith(prompt));
      return example?line.replace(example[1],example[2]):line;
    }).join('\n');
  }
  const engineIn=text=>{
    const match=/\b(three|babylon|matter|rot|svg)[ .]?js\b|\bphaser\b/i.exec(text);
    return match?(match[1]||'phaser').toLowerCase():/\bcanvas 2d\b/i.test(text)?'canvas':'';
  };
  const isTool3D=id=>id==='three'||id==='babylon';
  const supports=(tool,style)=>isTool3D(tool)===(style[2]==='3D')||tool==='rot'&&style[0]==='walk';
  function toolChange(text,item){
    const keep=withoutTool(text);
    const specified=engineIn(keep);
    if(specified)return null;
    if(!item||engineIn(text)===item[0])return keep;
    const incompatible=types.filter(r=>!supports(item[0],r));
    return [remove(keep,incompatible.map(r=>r[4])),item[4]].filter(Boolean).join('\n');
  }
  const hasThree=text=>/\bthree[ .]?js\b/i.test(text);
  const native=text=>!!project.cpp&&!isDemo(project)&&!isTest||/c\+\+|\bwin32\b/i.test(text);
  const games=[
    ['side','Side view','2D','Run and jump from the side. Time your jumps to clear gaps and reach the flag.',
      'Make a 2D side-scrolling platform game. Run, jump between platforms and reach a finish flag. Give the player a little extra time to jump at an edge.'],
    ['maze','From above','2D','See the whole maze. Move in four directions, find the key and unlock the door.',
      'Use a top-down 2D view. Move in four directions to find a key, avoid obstacles and reach a locked door.'],
    ['walk','First person','3D','See through your character’s eyes. Walk around, turn to look and discover hidden paths.',
      'Use a first-person camera at eye level. Let me walk, drag to look around and explore hidden paths. Stop me walking through walls.'],
    ['chase','Third person','3D','Watch your character from behind. Steer around obstacles and collect gems as the camera follows.',
      'Show my character from behind with a smooth third-person camera. Let me steer, jump over obstacles and collect gems.'],
    ['race','Driving','3D','Look over the back of your car. Steer through bends, speed up on straights and beat your best time.',
      'Make a driving game with a camera behind the car. Let me accelerate, steer and brake through bends. Show my lap time and best lap.']
  ];
  const apps=[
    ['paint','Sketchbook','image','Paint with a finger or mouse. Pick colors and undo a stroke.',
      'Build a sketchbook with smooth drawing, brush sizes, a color palette, an eraser and undo.'],
    ['list','Checklist','check','Add tasks and tick them off. See what’s left at a glance.',
      'Make a checklist with editable tasks. Let me check them off, see my progress and undo a deletion.'],
    ['quiz','Quiz','chat','Pick an answer and see why it was right or wrong.',
      'Make a quiz with one question at a time, friendly explanations, a score and a way to try missed questions again.'],
    ['timer','Focus timer','clock','Choose a time, start a countdown and take a short break.',
      'Build a focus timer with editable work and break lengths, a progress ring, pause and reset.']
  ];
  const extras=[
    ['help','Show me how','play','Learn by trying one move at a time.',
      'Teach me how to start with a short, skippable first-time walkthrough using the real controls.'],
    ['phone','Phone controls','phone','Play by tapping or dragging on a small screen.',
      'Include large touch controls for a phone and keyboard and mouse controls for a PC. Fit both portrait and landscape.'],
    ['calm','Relaxed play','sun','Go at your own pace and retry as often as you like.',
      'Offer a relaxed mode with no time limit, forgiving controls and unlimited retries.'],
    ['levels','Checkpoints','pin','Save progress during a round so a mistake costs less.',
      'Make three short levels with new challenges and restart from the latest checkpoint after a mistake.'],
    ['points','Beat my score','game','See your best score and try again in one tap.',
      'Show my score, track my best this session and give me a play again button.'],
    ['sound','Sound effects','sound','Hear a cue when you do something. Start muted.',
      'Add original sound effects for important actions and a mute switch. Start with sound off.'],
    ['polish','Make it feel alive','palette','See a small reaction when you tap something.',
      'Make the artwork distinctive. Use clear shapes, a consistent palette and small animations that react to my actions. Respect reduced motion.'],
    ['explain','Explain changes','chat','Learn what changed and how to try it.',
      'Explain in simple words what you changed, how to try it and one thing I could ask for next.']
  ];
  const remove=(text,lines)=>text.split('\n').filter(s=>!lines.includes(s)).join('\n');
  const contains=(text,item)=>text.split('\n').includes(item[4]);
  const hasFlat=text=>games.some(item=>item[2]==='2D'&&contains(text,item));
  const hasApp=text=>apps.some(item=>contains(text,item));
  const types=[...games,...apps];
  function compose(text,item){
    if(tools.includes(item))return toolChange(text,item);
    const exclusive=types.includes(item),added=contains(text,item);
    const avoid=exclusive?[...types.map(row=>row[4])]:[item[4]];
    if(exclusive){
      for(const r of tools){
        if(r[0]==='three'||!added&&!supports(r[0],item))avoid.push(r[4]);
      }
    }
    if(exclusive&&!added){
      if(apps.includes(item))avoid.push(starters[0].prompt,starters[1].prompt);
      if(games.includes(item))avoid.push(starters[2].prompt);
      if(item[2]==='2D')avoid.push(starters[1].prompt);
      if(item[2]==='3D')avoid.push(starters[0].prompt);
      if(item[0]!=='paint')avoid.push(starters[2].prompt);
    }
    const result=remove(text,avoid);
    if(added)return result;
    const specified=engineIn(result);
    if(exclusive&&specified&&!supports(specified,item))return null;
    const lines=[item[4]];
    if(item[2]==='3D'&&!engineIn(result))lines.push(three);
    lines.unshift(result);
    return lines.filter(Boolean).join('\n');
  }
  function chooseStarter(i){
    const text=$('prompt').value;
    const avoid=[...starters.map(s=>s.prompt),...types.map(item=>item[4]),...tools.map(item=>item[4])];
    if(i===3)avoid.push(extras.find(item=>item[0]==='phone')[4]);
    const keep=remove(text,avoid);
    const specified=engineIn(keep);
    if(specified&&(i===3||i===1&&specified!=='three'||i!==1&&isTool3D(specified))){
      toast('Your message already names a different tool. Edit that name first.');return;
    }
    setDraft([starters[i].prompt,keep].filter(Boolean).join('\n'));
    toast(starterHelp[i]);
  }
  function quickThree(){
    const text=$('prompt').value;
    if(hasThree(text)){
      if(text.split('\n').includes(three)&&!games.some(row=>contains(text,row)))setDraft(remove(text,[three]));
      else open();
    }else setDraft([text,three].filter(Boolean).join('\n'));
  }
  function open(seed){
    const planning=isDemo(project)||isTest;
    const owner=project.id,original=$('prompt').value;
    const initial=planning?(seed||plan||original):original;
    const form=modal(planning?'Plan a project':'Add to prompt','ideaSheet');
    const tabs=node('div','ideaTabs'),body=node('div','ideaBody');
    const draft=node('textarea','ideaText');
    draft.id='ideaDraft';draft.placeholder='What would you like to make?';
    draft.rows=3;draft.value=initial;draft.maxLength=5000;
    const footer=node('div','ideaFoot'),warning=node('p','error'),title=node('label','draftTitle','Your message');
    warning.setAttribute('role','alert');
    title.htmlFor=draft.id;
    const write=node('div','ideaWrite'),bar=node('div','draftBar'),remaining=node('span','characters');
    const history=[];
    const undo=button('Undo','bare',event=>{
      if(!history.length)return;
      const previous=history.pop();
      draft.value=previous.text;draft.scrollTop=previous.scroll;
      warning.textContent='';copy.textContent='Copy';update();
      if(undo.disabled&&event?.detail===0)draft.focus({preventScroll:true});
    },'undo');
    undo.id='undoIdea';undo.title='Undo the last choice in this message';
    bar.append(title,remaining,undo);write.append(bar,draft);
    form.append(tabs,body,write,warning,footer);
    const guide=node('span','ideaNote',planning?(connected()&&isTest?'Test mode only changes the sample. Keep or copy this idea for later.':
      seed&&plan&&seed!==plan?'Keeping this idea will replace your draft.':'Drafts stay here until you close Kite.'):'You can edit this before sending.');
    const apply=button(planning?'Keep draft':'Use message','primary',()=>{
      if(!valid())return;
      if(planning){
        plan=draft.value.trim()?draft.value:'';$('dialog').close();refresh();
        toast(plan.trim()?'Draft kept until you close Kite. Open draft to continue.':'Draft cleared.');
      }else{
        if(owner!==project.id||project.busy||original!==$('prompt').value){
          warning.textContent='The project changed. Copy your text before closing.';return;
        }
        $('dialog').close();mobile(true);setDraft(draft.value);
      }
    },'check');
    apply.id='ideaApply';
    const copy=button('Copy','bare',async()=>{
      try{await navigator.clipboard.writeText(draft.value);copy.textContent='Copied'}
      catch{draft.select();warning.textContent='Your message is selected. Use the copy command on your device.'}
    },'copy');
    const connect=button(connected()?'New project':'Connect','primary',()=>{
      if(!valid())return;
      plan=draft.value.trim()?draft.value:'';refresh();
      if(connected())newProject();else pair();
    },connected()?'next':'link');
    connect.id='ideaContinue';
    if(planning){
      form.insertBefore(guide,tabs);footer.append(copy,apply);
      if(!isTest){apply.className='outlined';footer.append(connect)}
    }else footer.append(guide,apply);
    function valid(){
      if(draft.value.length>5000){warning.textContent='Your message is too long. Keep it under 5,000 characters.';return false}
      return true;
    }
    const current=types.find(row=>contains(initial,row));
    let game=games.includes(current)?current:games[0];
    let tab=apps.includes(current)||initial.includes(starters[2].prompt)?1:
      current||!initial.trim()||hasThree(initial)||planning||!project.messages.length||initial.includes(starters[0].prompt)?0:2;
    if(!current){
      const pick=engineIn(initial);
      if(pick==='babylon')game=games[4];
      else if(pick==='three'||pick==='rot')game=games[2];
      else if(pick==='phaser')game=games[1];
      if(seed&&pick)tab=3;
    }
    const panels=['Games','Apps','Extras','Tools'];
    tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Ideas for your message');
    const toggles=panels.map((name,i)=>{
      const b=button(name,'bare',()=>{tab=i;render()});
      b.onkeydown=e=>{
        if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
        e.preventDefault();
        tab=(i+(e.key==='ArrowLeft'?-1:1)+panels.length)%panels.length;
        toggles[tab].focus();render();
      };
      b.dataset.tab=i;tabs.append(b);return b;
    });
    const note=node('p','nativeNote');
    const automatic=button('','',()=>switchItem(null));
    automatic.id='autoTool';
    const label=node('span');
    label.append(node('strong','','Let Kite choose'),node('span','','Pick the best tool for my idea.'));
    automatic.append(cover('auto'),label);automatic.insertAdjacentHTML('beforeend',icon('check'));
    function revealTool(engine){
      // Only move this scroller. scrollIntoView can hide the draft or its
      // buttons when the on-screen keyboard is open.
      const list=body.children[0],rows=[...list.children];
      const selected=engine?rows.find(row=>row.dataset.choice===engine):automatic;
      if(!selected||list.scrollHeight<=list.clientHeight)return;
      const top=selected.offsetTop,bottom=top+selected.offsetHeight;
      if(top<list.scrollTop||bottom>list.scrollTop+list.clientHeight){
        const previous=rows[rows.indexOf(selected)-1];
        const start=previous&&bottom-previous.offsetTop+6<=list.clientHeight?previous:selected;
        list.scrollTop=Math.max(0,start.offsetTop-3);
      }
    }
    function update(){
      const isNative=native(draft.value),engine=engineIn(draft.value);
      copy.disabled=!draft.value.trim();
      undo.disabled=!history.length;
      remaining.textContent=draft.value.length>=4500?(5000-draft.value.length)+' left':'';
      if(tab===3){
        automatic.disabled=isNative;
        automatic.setAttribute('aria-pressed',!engine&&!isNative);
        if(!isNative)revealTool(engine);
        note.textContent=isNative?'Web tools run in Preview. C++ runs on the host PC.':
          engine&&engineIn(withoutTool(draft.value))?'Your message names a tool. Edit the name below to change it.':
          'Pick one tool. All work offline in Preview.';
      }else if(tab===2){
        note.textContent=isNative?'C++ runs on the host PC. Phone controls need a Preview project.':'';
      }
      for(const b of body.querySelectorAll('[data-choice]')){
        const item=[...types,...extras,...tools].find(r=>r[0]===b.dataset.choice);
        const added=contains(draft.value,item);
        b.setAttribute('aria-pressed',tab===3?engine===item[0]:added);
        b.disabled=isNative&&(tab===3||!added&&item[0]==='phone');
      }
      if(tab===0){
        const toggle=$('addView'),added=contains(draft.value,game);
        toggle.setAttribute('aria-pressed',added);
        toggle.innerHTML=icon(added?'check':'add')+(added?'Remove style':'Add this style');
        const conflict=!added&&compose(draft.value,game)===null;
        toggle.disabled=conflict||!added&&isNative&&game[2]==='3D';
        const name=tools.find(tool=>tool[0]===engine)?.[1];
        $('viewTech').textContent=conflict?'Your message names a different tool. Edit it or switch in Tools.':
          toggle.disabled?'Pick a 2D view for a C++ game.':isNative?'C++ runs on the host Windows PC.':
          game[0]==='walk'&&engine==='rot'?'ROT.js uses a maze to give you a first-person view.':
          game[2]==='3D'?(isTool3D(engine)?name:'Three.js')+' draws the 3D world in Preview.':
          name&&!isTool3D(engine)?name+' works with this 2D view.':'A 2D view keeps the action on a flat screen.';
      }
    }
    function switchItem(item){
      if(item===null&&!engineIn(draft.value))return;
      const next=item?compose(draft.value,item):toolChange(draft.value,null);
      if(next===null){warning.textContent='Your draft already names a different tool. Edit that name in your message first.';return}
      if(next.length>5000){warning.textContent='Shorten your message to make room. Your original text is still here.';return}
      if(next===draft.value)return;
      if(history.length>=20)history.shift();
      history.push({text:draft.value,scroll:draft.scrollTop});
      draft.value=next;warning.textContent='';copy.textContent='Copy';
      draft.scrollTop=types.includes(item)?0:draft.scrollHeight;
      update();
    }
    function render(){
      body.replaceChildren();warning.textContent='';
      for(const [i,b] of toggles.entries())b.setAttribute('aria-pressed',tab===i);
      if(tab===0){
        const list=node('div','viewList'),detail=node('div','viewDetail');
        const trial=node('button','tryStyle'),cue=node('span','tryCue','Try it');
        trial.type='button';trial.id='tryStyle';
        const canvas=node('canvas');canvas.width=840;canvas.height=304;canvas.setAttribute('aria-hidden','true');
        const desc=node('p','playDescription'),bottom=node('div','viewBottom'),tech=node('span');
        desc.setAttribute('aria-live','polite');tech.id='viewTech';
        const add=button('','outlined',()=>switchItem(game));add.id='addView';
        bottom.append(tech,add);trial.append(canvas,cue);detail.append(trial,desc,bottom);
        function choose(){
          for(const b of list.children)b.setAttribute('aria-pressed',b.dataset.style===game[0]);
          desc.textContent=game[3];
          previewStyle(canvas,game[0],cue,desc);update();
        }
        for(const item of games){
          const b=button(item[1],'bare',()=>{game=item;choose()});
          b.onkeydown=e=>{
            const step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];
            if(!step)return;
            e.preventDefault();
            const next=(games.indexOf(item)+step+games.length)%games.length;
            game=games[next];list.children[next].focus();choose();
          };
          b.dataset.style=item[0];b.append(node('span','',item[2]));list.append(b);
        }
        body.append(list,detail);choose();
      }else{
        const list=node('div',tab===3?'extraList toolChoices':'extraList');
        if(tab===3)list.append(automatic);
        for(const item of tab===1?apps:tab===3?tools:extras){
          const b=button('','',()=>switchItem(item),tab===3?null:item[2]);b.dataset.choice=item[0];
          if(tab===3){
            const art=cover(coverOf(item[5]));art.dataset.game=item[5].id;b.append(art);
          }
          const text=node('span');text.append(node('strong','',item[1]),node('span','',item[3]));b.append(text);
          b.insertAdjacentHTML('beforeend',icon('check'));list.append(b);
        }
        body.append(list);
        if(tab===2||tab===3)body.append(note);
        update();
      }
    }
    draft.oninput=()=>{history.length=0;warning.textContent='';copy.textContent='Copy';update()};
    render();
  }
  function planInstead(text){
    if(/^(help|controls|how (do I|to) play|what can (I|you) do)[?.! ]*$/i.test(text))return false;
    const supported=project===sample?/\bstars?\b|scarf|sky|night|twilight|sunset|dusk|pink|aurora|northern lights/i:
      new RegExp(project.options.map(o=>o[2]).join('|'),'i');
    if(supported.test(text)&&!/\b(game|app|build|create|3d|platformer|website)\b/i.test(text))return false;
    open(text);return true;
  }
  $('options').onclick=()=>open();
  $('thinking').onclick=thinkingDialog;
  return {open,planInstead,refresh,starterHelp,chooseStarter,policy:setPolicy,
    reset(){chosen=''},forget(){policy=null;chosen='';plan=''},
    hasPlan:()=>!isTest&&plan.trim()?plan:'',usedPlan(){plan=''},
    override:()=>connected()&&!isTest&&!isDemo(project)&&policy?.choices.includes(chosen)?chosen:''};
})();

// Small animated examples share a fox, a landmark and the same controls as
// the descriptions. They run only while the illustration is on screen.
function previewStyle(canvas,style,cue,description){
  const g=canvas.getContext('2d');
  const id=canvas.dataset.motion=String(1+Number(canvas.dataset.motion||0));
  const pi=Math.PI,cos=Math.cos,sin=Math.sin;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const surface=canvas.parentElement;
  const path=[[23,109],[107,109],[107,46],[206,46],[206,109],[316,109],[316,46],[389,46]];
  const flat=style==='side'||style==='maze';
  const finish=style==='maze'?7:3;
  let active=false,progress=0,target=0,steer=0,desired=0,age=0,flash=0,drag=null;
  const tips={
    side:'Tap the scene or press Space once per jump. Collect the three gems and reach the flag.',
    maze:'Tap each shining turn or use the arrow keys. Take the key through the open door.',
    chase:'Drag the fox left or right to gather three gems. The arrow keys work too.',
    walk:'Drag to turn or press ← and →. Line up the white circle with three gems.',
    race:'Steer through three gates. Tap left or right, drag the car or use ← and →.'
  };
  const end={side:'You reached the flag!',maze:'You found the key and opened the door!',walk:'Three gems found!',race:'You cleared all three gates!',chase:'You collected three gems!'};
  function prompt(text){
    description.textContent=text;surface.setAttribute('aria-label',text);
  }
  function status(){
    cue.textContent=!active?'Try it':progress>=finish?'Play again':Math.floor(progress)+' / '+finish;
    cue.dataset.active=active&&progress<finish?'true':'false';
  }
  function update(dt){
    if(!active||progress>=finish)return;
    age+=dt;flash=Math.max(0,flash-dt);
    const before=Math.floor(progress);
    if(flat){
      progress=reduced.matches?target:Math.min(target,progress+dt*(style==='maze'?4:1.72));
    }else{
      steer+=(desired-steer)*(reduced.matches?1:1-Math.exp(-9*dt));
      if(Math.abs(steer-lanes[before])<.27&&flash===0){
        progress++;flash=reduced.matches?0:.32;
      }
    }
    if(before!==Math.floor(progress)){
      if(progress>=finish)prompt(end[style]+' Tap to play again or add this view to your message.');
      status();
    }
  }
  const lanes=style==='race'?[.7,-.7,0]:[-.68,.68,0];
  function play(e,position){
    const key=e.key||'';
    if(!active||progress>=finish){
      const again=active;
      progress=target=age=steer=desired=flash=0;active=true;
      prompt(tips[style]);status();
      if(style==='maze'||(!flat&&!key)||again){draw();return}
    }
    if(style==='side'){
      if(target===progress&&target<finish)target++;
    }else if(style==='maze'){
      const [x,y]=path[target],next=path[target+1];
      if(!next)return;
      const [a,b]=next;
      const expected=a>x?'ArrowRight':b>y?'ArrowDown':'ArrowUp';
      if((key?key===expected||key===' '||key==='Enter':Math.hypot(position[0]-a,position[1]-b)<48)
        && target-progress<1.5)target++;
    }else if(key){
      if(key==='ArrowLeft'||key==='ArrowRight')desired=Math.max(-.75,Math.min(.75,desired+(key==='ArrowLeft'?-.72:.72)));
      else desired=lanes[progress];
    }else desired=Math.min(1,Math.max(-1,(position[0]-210)/108));
    draw();
  }
  function coords(e){
    const r=canvas.getBoundingClientRect();
    return [420*(e.clientX-r.left)/r.width,152*(e.clientY-r.top)/r.height];
  }
  surface.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return;
    e.preventDefault();surface.focus({preventScroll:true});surface.setPointerCapture(e.pointerId);
    drag=e.pointerId;play(e,coords(e));
  };
  surface.onpointermove=e=>{
    if(drag===e.pointerId&&progress<finish&&style!=='side')play(e,coords(e));
  };
  surface.onlostpointercapture=()=>{drag=null};
  surface.onkeydown=e=>{
    if(![' ','Enter','ArrowUp','ArrowLeft','ArrowRight','ArrowDown'].includes(e.key))return;
    e.preventDefault();if(!e.repeat)play(e);
  };
  surface.onclick=e=>{if(e.detail===0)play({key:' '})};
  surface.setAttribute('aria-label','Try '+description.textContent+' '+tips[style]);
  status();
  function poly(c,...a){
    g.fillStyle=c;g.beginPath();g.moveTo(a[0],a[1]);
    for(let i=2;i<a.length;i+=2)g.lineTo(a[i],a[i+1]);
    g.closePath();g.fill();
  }
  function rect(c,...a){g.fillStyle=c;g.fillRect(...a)}
  function disk(c,x,y,r,ry=r){
    g.fillStyle=c;g.beginPath();g.ellipse(x,y,r,ry,0,0,pi*2);g.fill();
  }
  function fox(x,y,k,back=false){
    g.save();g.translate(x,y);g.scale(k,k);
    const orange='#f47536',light='#ffb552',vanilla='#fff3ce',dark='#391e32';
    poly(orange,-6,-1,-18,-4,-24,-15,-10,-12,1,-7);poly(vanilla,-15,-5,-19,-4,-24,-15,-14,-13);
    rect(dark,-7,-4,5,5);rect(dark,4,-4,5,5);rect(orange,-8,-13,16,11);
    poly(orange,-12,-12,-11,-29,-5,-23,5,-23,11,-29,12,-12,6,-8,-6,-8);
    poly(light,-12,-15,-11,-29,-5,-23,5,-23,11,-29,12,-15,0,-18);
    for(const s of [-1,1])poly(dark,9*s,-25,9*s,-21,5*s,-21);
    if(!back){
      poly(vanilla,-12,-15,1,-12,12,-15,8,-9,-6,-9);
      rect(dark,-5,-18,3,4);rect(dark,7,-18,3,4);rect(dark,1,-14,3,2);
    }
    rect('#a53445',-9,-10,18,3);rect('#ff6656',-16,-11,8,3);
    g.restore();
  }
  function flag(x,y,k){
    rect('#fff2ce',x,y-34*k,2*k,34*k);
    poly('#eb4b48',x,y-34*k,x+18*k,y-28*k,x,y-22*k);
  }
  function gem(x,y,r){
    disk('#fff5aa45',x,y,r*1.9);
    poly('#ffdb65',x,y-r,x+r*.8,y,x,y+r,x-r*.8,y);
    poly('#ffffee',x,y-r,x+r*.8,y,x,y+r);
  }
  function meadow(t){
    rect('#236569',0,0,420,152);
    for(let y=0;y<=152;y+=22)for(let x=0;x<=420;x+=22){
      rect('#317678',x,y,21,21);
      rect('#429083',x+6,y+(x+y)%13,3,3);
    }

    g.lineCap=g.lineJoin='round';
    for(const [c,w] of [['#12384c',40],['#d68e68',35],['#f6ca85',29]]){
      g.strokeStyle=c;g.lineWidth=w;g.beginPath();
      for(const [x,y] of path)g.lineTo(x,y);
      g.stroke();
    }
    for(let x=9;x<427;x+=19)for(const y of [0,154]){
      const py=y+(y===0?1:-1)*sin(x)*4;
      disk('#184758',x,py+4,16);disk('#51ac83',x,py-2,13);disk('#8dcc83',x-3,py-7,8);
    }
    for(const [x,y] of [[46,54],[155,108],[261,49],[370,106]]){
      disk('#1e4a5d',x,y+7,21,16);disk('#459980',x,y,20,16);disk('#71c582',x-3,y-7,15,10);
      disk('#ffb48f',x,y,3);disk('#fff9ce',x-9,y-6,2);
    }
    const step=active?progress:(t%6)/6*7.4,index=Math.min(6,Math.floor(step)),u=Math.min(1,step-index);
    const [x,y]=path[index],[a,b]=path[index+1];
    if(step<3){
      disk('#ffe46f',201,44,9);disk('#bf7956',201,44,4);
      rect('#ffe46f',207,42,17,5);rect('#ffe46f',218,42,5,10);
    }
    rect('#653c4b',375,26,30,37);disk('#653c4b',390,27,15);
    rect(step>=3?'#213344':'#db7654',379,28,22,35);
    if(step<3)disk('#ffcc70',395,46,3);else flag(390,55,.82);
    if(active&&progress<7){
      const [nx,ny]=path[Math.min(7,Math.floor(progress)+1)];
      disk('#fff3b26e',nx,ny,16+2*sin(t*4));
      disk('#fffce3',nx,ny,7);disk('#eb8334',nx,ny,4);
    }
    const px=x+(a-x)*u,py=y+(b-y)*u;
    disk('#433b4555',px,py+5,15,5);
    fox(px,py+5-2*Math.abs(sin(14*t)),.97,b<y);
  }
  function landscape(t){
    const side=style==='side',driver=style==='race',walk=style==='walk';
    const colors=side?['#66459b','#ff907f','#ffdb94']:driver?
      ['#383882','#cf6b97','#ffd092']:['#3786b9','#87dce3','#fff3c5'];
    const sky=g.createLinearGradient(0,0,0,97);
    colors.forEach((c,i)=>sky.addColorStop(i/2,c));rect(sky,0,0,420,152);
    disk('#ffecad44',300,41,34);disk('#fff1b7',300,41,25);
    for(let i=0;i<7;i++){
      const x=(500+i*87-t*5)%520-60,y=12+13*(i%3);
      disk('#fff3d17d',x,y,29,3);disk('#fff5d385',x-3,y-2,11,5);
    }
    for(let j=0;j<2;j++)for(let i=0;i<9;i++){
      const x=i*77-(side?t*(7+j*9):13)%77-55,y=(side?69:48)+j*14+15*sin(8*i+j);
      const c=side?['#aa6189','#674a84']:driver?['#a34e78','#57407e']:['#6193aa','#357886'];
      poly(c[j],x-75,103,x,y,x+75,103);
      poly('#ffe1b84d',x,y,x+27,y+12,x+75,103,x+48,103);
    }
    function tree(x,y,k){
      rect('#462c48',x-2*k,y-20*k,4*k,20*k);
      for(let i=0;i<3;i++){
        const w=(14-i*2)*k,a=y-(5+i*9)*k;
        poly(side?'#413262':driver?'#262454':'#174f5d',x-w,a,x,a-25*k,x+w,a);
        poly(side?'#716498':driver?'#554078':'#32917d',x-w,a,x,a-25*k,x-2*k,a-4*k);
      }
    }
    if(side){
      rect('#574075',0,94,420,58);
      for(let i=0;i<16;i++)tree(i*34-35-(20*t)%34,140,1+sin(i*4)*.55);
      const phase=active?progress/3:t%4/4;
      for(let i=0;i<4;i++){
        const x=i*116-35;
        rect('#3b2b57',x,114,87,41);rect('#b2627f',x,114,87,12);
        rect('#ffcd86',x,111,87,6);
        for(let j=1;j<=7;j++)rect('#603965',x+j*10,121+j%3*4,6,4);
        if(phase<(i+.49)/3&&i<3)gem(x+100,53+3*sin(t*4+i),8);
      }
      flag(383,111,1.25);
      const x=8+phase*350;
      const jump=phase*3%1;
      fox(x,111-42*Math.max(0,sin((jump-.04)*pi*1.25)),1.18);
      return;
    }
    const roll=driver ? .98 : walk ? .28 : .51,now=t*roll,turn=sin(now*1.5);
    const centre=u=>210-(active&&walk?steer*100*(1-u*.6):0)+turn*(1-u)*55+cos(now*2)*sin(pi*u)*31;
    const wide=u=>6+u*(driver?155:126);
    for(let i=0;i<82;i++){
      const u=i/81,c=centre(u),w=wide(u);
      const striped=Math.floor(1/(u+.11)*3+now*8)%2===0;
      const y=71+i;
      rect(driver?'#b86474':striped?'#7abd7e':'#75b580',0,y,420,1);
      rect(driver?(striped?'#fff4dc':'#ff785d'):'#ebae76',c-w*1.1,y,2*w*1.1,1);
      rect(driver?'#433957':'#ffd18d',c-w,y,2*w,1);
      if(driver&&striped)rect('#ffd89e',c-w*.025,y,w*.05,1);
    }
    for(let i=11;i>=0;i--){
      const u=(1-(i+1-now%1)/12)**2;
      const x=centre(u),y=71+u*81;
      for(const sign of [-1,1])tree(x+(wide(u)*1.37+4)*sign,y,.14+u*2.6);
      if(!active&&!driver&&i%3===1)gem(x+wide(u)*.32,y-5-14*u,3+u*11);
    }
    if(active&&progress<finish){
      const lane=lanes[progress],x=walk?210+(lane-steer)*105:210+lane*108;
      if(driver){
        for(const offset of [-40,40])flag(x+offset,109,.8);
        rect('#fff5b8',x-39,84,78,4);
      }else gem(x,walk?76:106+sin(t*3)*5,walk?10:14);
      if(flash>0){
        const at=walk?210:210+steer*108;
        for(let i=0;i<10;i++){
          const r=(.32-flash)*105;
          disk('#ffefa2',at+cos(i*pi/5)*r,(walk?76:106)+sin(i*pi/5)*r,flash*11);
        }
      }
    }
    if(walk){
      g.lineWidth=2;g.strokeStyle='#ffffff';
      g.beginPath();g.arc(210,76,6,0,2*pi);g.stroke();
      disk('#fff',210,76,1.5);
      for(const sign of [-1,1]){
        const x=210+sign*137,y=157+sin(10*t)*sign*7;
        disk('#ba553a',x,y,24,29);disk('#f59543',x,y-5,22,27);disk('#fff1cf',x,y-18,19,14);
      }
    }else if(driver){
      const x=210+(active?steer*108:turn*19);
      disk('#191a2a80',x,144,48,5);
      for(const a of [-36,24])rect('#171931',x+a,126,12,20);
      poly('#f23d48',x-36,141,x-36,123,x-19,105,x+19,105,x+36,123,x+36,141);
      poly('#25345b',x-25,119,x-17,108,x+17,108,x+25,119);
      rect('#ff8a51',x-34,121,68,5);rect('#512844',x-34,134,68,6);
      rect('#ffeb9f',x-33,126,18,5);rect('#ffeb9f',x+15,126,18,5);
      rect('#fff9e4',x-8,132,16,5);
    }else{
      const x=active?210+steer*108:202+turn*33;disk('#56334b66',x,141,26,6);fox(x,140-5*Math.abs(sin(t*8)),1.55,true);
    }
  }
  function draw(dt=0){
    if(active)update(dt);
    g.setTransform(2,0,0,2,0,0);
    const time=reduced.matches?1.96:active?age:(performance.now()-start)/1000+.45;
    if(style==='maze')meadow(time);else landscape(time);
  }
  const start=performance.now();
  let last=start;
  let queued=false;
  function frame(ts){
    queued=false;
    if(canvas.dataset.motion!==id||!canvas.isConnected||!$('dialog').open)return;
    if(ts-last>=32||reduced.matches){
      draw(Math.min(.08,(ts-last)/1000));last=ts;
    }
    if(!reduced.matches)schedule();
  }
  function schedule(){
    if(!queued){queued=true;requestAnimationFrame(frame)}
  }
  draw();schedule();
}
