import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const window={}
runInNewContext(readFileSync(new URL('../web/syntax.js',import.meta.url),'utf8'),{window})
const {render}=window.KiteSyntax

// Only the text and span APIs are available in this DOM fixture. The example
// documents, including their scripts and handlers, must always be inert.
class Fixture {
  constructor(kind,ownerDocument) {
    this.kind=kind
    this.ownerDocument=ownerDocument
    this.childNodes=[]
  }
  set innerHTML(_) {throw new Error('Do not parse source markup')}
  get textContent() {return this.childNodes.map(node=>node.textContent).join('')}
  set textContent(s) {this.childNodes=[this.ownerDocument.createTextNode(s)]}
  append(item) {
    if(item.kind==='fragment')this.childNodes.push(...item.childNodes)
    else this.childNodes.push(item)
  }
  replaceChildren(item) {this.childNodes=[];this.append(item)}
}
function viewer(){
  const doc={
    createElement(name){
      assert.equal(name,'span')
      return new Fixture('span',doc)
    },
    createTextNode(textContent){return {kind:'text',textContent}},
    createDocumentFragment(){return new Fixture('fragment',doc)},
  }
  return new Fixture('pre',doc)
}
function check(pre,source,language) {
  render(pre,source,language)
  assert.equal(pre.textContent,source)
  const rows=pre.childNodes.filter(node=>node.className==='code-line')
  assert.deepEqual(rows.map(row=>row.textContent),source.split(/\r\n|\r|\n/))
  const spans=rows.flatMap(row=>row.childNodes).filter(node=>node.kind==='span')
  for(const node of spans)assert.match(node.className,/^tok-(tag|attr|keyword|type|fn|string|number|comment|op)$/)
  return key=>spans.filter(node=>node.className==='tok-'+key).map(node=>node.textContent)
}

test('highlights HTML, CSS and inline JavaScript safely, preserving newlines and empty lines',()=>{
  const html=[
    '<!doctype html>',
    '<!-- one\n\n two -->',
    '<STYLE>.field { color:#abc; padding:2px; opacity:.5 }</STYLE>',
    '<div title="x > y" onclick="never()" data-size=24>🍉 &amp;</div>',
    '<script>const msg = "hello"; let x=/*nothing*/3; THREE.render(1.25); // note',
    'const sky=`hello\nworld`;</script>',
    '',
  ].join('\r\n')
  const tokens=check(viewer(),html,'html')
  assert.ok(tokens('tag').includes('<div'))
  assert.ok(tokens('attr').includes('data-size'))
  assert.ok(tokens('attr').includes('color'))
  assert.ok(tokens('keyword').includes('let'))
  assert.deepEqual(tokens('comment'),['<!-- one',' two -->','/*nothing*/','// note'])
  assert.ok(tokens('string').includes('"x > y"'))
  assert.ok(tokens('string').includes('24'))
  assert.ok(tokens('fn').includes('render'))
  assert.ok(tokens('type').includes('THREE'))
  assert.deepEqual(tokens('number'),['#abc','2px','.5','3','1.25'])
})

test('handles C++ directives, multiline raw strings, operators, and comment-like text',()=>{
  const cpp='#include <iostream>\r\nint main() {\r  const char* s=R"xyz(//not\ncomment)xyz";\n  return 0x2A + 1e-4f; // ok\n}\n'
  const tokens=check(viewer(),cpp,'cpp')
  assert.deepEqual(tokens('keyword'),['#include','const','return'])
  assert.deepEqual(tokens('type'),['int','char'])
  assert.deepEqual(tokens('fn'),['main'])
  assert.deepEqual(tokens('number'),['0x2A','1e-4f'])
  assert.deepEqual(tokens('comment'),['// ok'])
  assert.deepEqual(tokens('string'),[' <iostream>','R"xyz(//not','comment)xyz"'])
})

test('replacing a preview preserves exact source for malformed and untrusted content',()=>{
  const pre=viewer()
  for(const language of ['cpp','html']){
    for(const source of [
      '', '\n\n', '\0word\u202e\u0001', '"unfinished\\', '<img src=x onerror=alert(1)>',
      '<svg onload="throw 1"></svg>', '/* unclosed', '<!-- unclosed',
      '<style>/* hello\n\nstill here', '<SCRIPT>let n=2//ok</script><script>throw 1',
      '<iframe srcdoc="<script>window.alert(1)</script>"></iframe>',
      'int main(){ /* one */\treturn 1; }\n',
    ])check(pre,source,language)
  }
  for(const name of ['starcatcher','orbit','ink','vault','ridge','signal','farm','wreck','ember']){
    const spans=check(pre,readFileSync(new URL('../web/'+name+'.html',import.meta.url),'utf8'),'html')
    assert.ok(spans('tag').length>0 && spans('fn').length>0)
  }
})

test('unrecognized, very long or dense source falls back to one plain text node',()=>{
  const pre=viewer()
  for(const [source,language] of [
    ['<div>unknown language</div>','not-html'],
    ['x'.repeat(900000),'cpp'],
    ['\n'.repeat(4600),'html'],
    ['x'.repeat(12289),'html'],
    [('int '.repeat(1100)+'\n').repeat(34),'cpp'],
    [('<a>'.repeat(1000)+'\n').repeat(19),'html'],
  ]){
    render(pre,source,language)
    assert.equal(pre.textContent,source)
    assert.equal(pre.childNodes.length,1)
    assert.equal(pre.childNodes[0].kind,'text')
  }
})
