/* Refresh the embedded assets after editing js/ or css/. No deployment build required. */
const fs=require('node:fs'),crypto=require('node:crypto')
const read=path=>fs.readFileSync(path,'utf8').replace(/\r\n?/g,'\n')
let html=read('index.html')
function embed(id,tag,content){
  const begin='<!-- '+id+':begin -->',end='<!-- '+id+':end -->'
  const i=html.indexOf(begin),j=html.indexOf(end)
  if(i<0||j<i||content.toLowerCase().includes('</'+tag))throw Error('Invalid '+id)
  const text='\n'+content+'\n'
  const hash=crypto.createHash('sha256').update(text).digest('base64')
  html=html.slice(0,i)+begin+'\n<'+tag+'>'+text+'</'+tag+'>\n'+html.slice(j)
  html=html.replace(new RegExp(tag+"-src 'self'(?: 'sha256-[^']+')?"),()=>tag+"-src 'self' 'sha256-"+hash+"'")
}
embed('style','style',read('css/style.css'))
const js=['defaults','readings','files','font','midi','dsp','language','app'].map(name=>read('js/'+name+'.js')).join('\n;\n')
embed('bundle','script',"'use strict';\n"+js)
if(process.argv.includes('--check')){
  if(html!==read('index.html'))throw Error('Run node tests/build-page.cjs')
}else fs.writeFileSync('index.html',html)
