#requires -Version 7.2
# Assemble playable, device-independent copies from the same offline assets as Preview.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $root
try {
    $stage=Join-Path $PSScriptRoot ('.cache/arcade-'+[guid]::NewGuid().ToString('N'))
    $games=(New-Item -ItemType Directory -Path "$stage/Kite Arcade" -Force).FullName
    [void](New-Item -ItemType Directory -Path dist -Force)
    @'
import fs from 'node:fs'
import vm from 'node:vm'
import path from 'node:path'
const folder = process.argv[2]
const load = name => fs.readFileSync('web/'+name,'utf8')
const app=load('app.js'),studio=load('studio.js')
const csp=app.match(/^const protection=.*$/m)[0]

const {localPage,engines,loadEngine}=vm.runInNewContext(csp+'\n'+app.slice(app.indexOf('const engines='),app.indexOf('const connected='))+';({localPage,engines,loadEngine})',{fetch:async file=>({ok:true,text:async()=>load(file)})})
await Promise.all(Object.keys(engines).map(loadEngine))
const install=studio.slice(studio.indexOf('function installDemoSound('),studio.indexOf('function applyMotion(')).trim()
if(typeof vm.runInNewContext('('+install+')')!=='function')throw Error('Sound code')
for(const key of Object.keys(engines)){
  const file=key+'-license.txt'
  fs.copyFileSync('web/'+file,path.join(folder,file))
}
for(const [game,name] of Object.entries({vault:'Cinder Vault',starcatcher:'Starcatcher',ink:'Ink Garden',orbit:'Orbit Garden',ridge:'Sunset Ridge',signal:'Dead Signal',wreck:'Breakwater',ember:'Ember Hollow',farm:'Clover Cove'})){
  const html=localPage(load(game+'.html'),null)
  const out=html.replace(/<\/body>(?=\s*<\/html>\s*$)/i,()=>'<script>('+install+')(true)</script>\n</body>')
  if(!out.includes('Content-Security-Policy')||!out.includes('function installDemoSound')||!out.includes('connect-src')||/connection\.json|https?:\/\/kite-|window\.chrome\.webview|sk-(ant-|proj-)/i.test(out))throw Error(game)
  for(const entry of out.matchAll(/<script>([\s\S]*?)<\/script>/gi))new vm.Script(entry[1])
  fs.writeFileSync(path.join(folder,name+'.html'),out)
  console.log(name,out.length)
}
'@ | node --input-type=module - $games
    if($LASTEXITCODE){throw 'Standalone game build failed'}
    @'
KITE STUDIO   /   ARCADE
Extract this folder, then open any game in Edge or Chrome.
These standalone copies work without Kite, pairing, or internet access.
Sound effects start after your first tap or key press.
For saved records, the photo album and editing, use Kite Studio.

CINDER VAULT
Use WASD to move, the mouse to aim, click to fire, Q to switch guns.
Space jumps. Shift dashes. Dash into a fireball to send it back.
Clear each wave and run through the blue gate. Esc releases the mouse.
The arrow keys and F also work. On touch, move left and aim right.

STARCATCHER
Choose Play for Stormbreak. Use the arrows to run and Space to jump.
Tap Space again to double jump. Press X to dash through enemies.
Open the route selector under Play for the other games.

INK GARDEN
Choose Play Ink Tide. Swipe through the shadow fish or press Space.
Circle the koi or press Q to protect it. E releases a charged wave.
Try Free draw to paint wings, then choose Fly.

ORBIT GARDEN
Choose Whale rescue. Tap the gold pearls to guide three calves home.
Try Fly to visit all six worlds and unlock Ring run.

SUNSET RIDGE
Drive with the arrows or WASD. Hold Space and steer to drift.
Release after charging for a boost. Press V to change the camera.

DEAD SIGNAL
Find the three fuses and return to the lift. Use WASD to walk.
Turn with the arrow keys or drag, press M for a map, Space for sonar.

BREAKWATER
Aim at the towers. Click or tap to launch, or try explosives.
Ring every gold bell. Try Free play to set up your own targets.

EMBER HOLLOW
Move with the arrow keys or WASD. You cast automatically.
Use Space to dash through danger. Pick an upgrade after each room.

CLOVER COVE
Tap a ripe plant to harvest. Choose a seed and tap empty soil to plant.
Tap growing plants to water. Fill boat orders and restore the lighthouse.

HOW THESE GAMES WORK
All nine run JavaScript in a local web page. Kite Studio includes code
links and a Make your own version button under Projects > How it works.

Cinder Vault     Three.js for the 3D arena
Sunset Ridge     Babylon.js for 3D cars and roads
Dead Signal      Canvas 2D raycasting and ROT.js for pathfinding
Starcatcher      Canvas 2D for pixel art and animation
Ember Hollow     Phaser for the 2D dungeon
Breakwater       Matter.js for physics, Canvas 2D for drawing
Ink Garden       Canvas 2D for drawing and action
Clover Cove      SVG.js for interactive shapes
Orbit Garden     Three.js and Canvas 2D for space and sea

Cinder Vault, Sunset Ridge and Orbit Garden need WebGL 2.
Library licenses are included in this folder.
'@ | Set-Content -LiteralPath "$games/Play.txt" -Encoding utf8
    [IO.Compression.ZipFile]::CreateFromDirectory($games,"$stage/Kite-Arcade.zip",[IO.Compression.CompressionLevel]::Optimal,$true)
    Copy-Item -LiteralPath "$stage/Kite-Arcade.zip" -Destination dist -Force
    Write-Output 'Built dist/Kite-Arcade.zip'
} finally {
    Pop-Location
}
