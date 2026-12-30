import { copyFileSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// List public assets explicitly. Never recurse into a personal build or
// publish a source checkout, host configuration or a connection preset.
const games = ['vault','ridge','signal','starcatcher','ember','wreck','ink','farm','orbit']
const engines = ['three','babylon','phaser','rot','matter','svg']
const assets = [
  'kite.svg','covers.svg','skies.svg','app.webmanifest','dusk.png','aurora.png','dawn.png',
  'style.css','app.js','syntax.js',
  ...['editor','studio','ideas','workbench','photos'].flatMap(k => [k+'.css',k+'.js']),
  ...games.flatMap(k => [k+'.html',(k==='starcatcher'?'sample':k)+'.jpg']),
  ...engines.flatMap(k => [k+'.min.js',k+'-license.txt'])
]
function file(path){
  const url=new URL(path,import.meta.url)
  if(!lstatSync(url).isFile())throw Error('Expected a regular file at '+path)
  return url
}
export function buildPages(output){
  // Fail on an existing directory so stale files cannot join a deploy.
  mkdirSync(output)
  for(const name of assets)copyFileSync(file('../web/'+name),join(output,name))
  for(const name of ['browser.css','browser.js'])copyFileSync(file(name),join(output,name))
  const html=readFileSync(file('../web/index.html'),'utf8')
    .replace('<html lang="en">','<html lang="en" data-pages>')
    .replace('https: http://127.0.0.1:*','https:')
    .replace('</head>',`<meta name="referrer" content="no-referrer">
<meta name="description" content="Play nine games, learn how they work and save a version of your own. Connect to Kite Host to build games and apps with OpenCode.">
<link rel="stylesheet" href="browser.css">
</head>`)
    .replace('<script src="studio.js"', '<script src="browser.js" defer></script>\n<script src="studio.js"')
  if(!html.includes('browser.js')||!html.includes('data-pages'))throw Error('Browser entry point is missing')
  writeFileSync(join(output,'index.html'),html)
  writeFileSync(join(output,'.nojekyll'),'')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  buildPages(resolve(process.argv[2]||'_site'))
}
