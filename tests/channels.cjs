const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const {wave}=require('../js/dsp.js')
;(async()=>{
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const page=await browser.newPage({locale:'en-US'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const left=Float32Array.from({length:44100*11+37},(_,i)=>.1*Math.sin(i*.07))
    const right=left.map(x=>-x/2)
    await page.addInitScript(()=>{
      window.testBlobs=new Map()
      const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL)
      URL.createObjectURL=blob=>{const url=create(blob);testBlobs.set(url,blob);return url}
      URL.revokeObjectURL=url=>{testBlobs.delete(url);revoke(url)}
    })
    await page.goto(pathToFileURL(process.cwd()+'/index.html').href)
    await page.waitForSelector('#controls:enabled')
    assert.equal(await page.isChecked('#mono'),false)
    await page.setInputFiles('#files',{name:'stereo.wav',mimeType:'audio/wav',buffer:Buffer.from(await wave([left,right]).arrayBuffer())})
    await page.waitForSelector('.track')
    await page.uncheck('#normalize');await page.uncheck('#protect')
    const info=()=>page.evaluate(async()=>{
      const bytes=new DataView(await outputs[0].parts[0].blob.arrayBuffer())
      const a=new AudioContext()
      try{
        const audio=await a.decodeAudioData(await outputs[0].parts[0].blob.arrayBuffer())
        return {channels:bytes.getUint16(22,true),frames:outputs[0].parts.map(p=>p.frames),l:audio.getChannelData(0)[100],r:audio.numberOfChannels>1?audio.getChannelData(1)[100]:null}
      }finally{await a.close()}
    })
    const convert=async()=>{
      await page.click('#start')
      await page.waitForFunction(()=>!busy&&outputs.length===1)
      assert.match(await page.innerText('#status'),/0 errors/)
      return info()
    }
    const stereo=await convert()
    assert.equal(stereo.channels,2)
    assert.deepEqual(stereo.frames,[441000,44137])
    assert.ok(stereo.l>0&&stereo.r<0)
    assert.ok(Math.abs(stereo.r+stereo.l/2)<.0001)
    // Preview follows the same setting as WAV output, before and after processing.
    const previewChannels=async selector=>page.evaluate(async selector=>{
      const blob=testBlobs.get(document.querySelector(selector).src)
      return new DataView(await blob.arrayBuffer()).getUint16(22,true)
    },selector)
    assert.equal(await previewChannels('#results audio'),2)
    await page.click('.track button')
    await page.waitForFunction(()=>!busy&&document.querySelector('#queue audio'))
    assert.equal(await previewChannels('#queue audio'),2)
    await page.check('#mono')
    const mono=await convert()
    assert.equal(mono.channels,1)
    assert.equal(await previewChannels('#results audio'),1)
    assert.ok(Math.abs(mono.l-(stereo.l+stereo.r)/2)<.0001)
    await page.click('.track button')
    await page.waitForFunction(()=>!busy&&document.querySelector('#queue audio'))
    assert.match(await page.innerText('#status'),/Preview ready/)
    assert.equal(await previewChannels('#queue audio'),1)
    // JSON exports and restoration retain the checkbox; old JSON defaults off.
    const saved=await page.evaluate(()=>settings())
    assert.equal(saved.mono,true)
    await page.uncheck('#mono')
    await page.setInputFiles('#json',{name:'settings.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))})
    await page.waitForFunction(()=>document.getElementById('mono').checked)
    await page.reload()
    await page.waitForSelector('#controls:enabled')
    assert.equal(await page.isChecked('#mono'),true)
    const legacy={...saved};delete legacy.mono
    await page.setInputFiles('#json',{name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))})
    await page.waitForFunction(()=>!document.getElementById('mono').checked)
    assert.deepEqual(errors,[])
    console.log('PASS browser stereo channels, mono averaging, preview, settings and legacy JSON')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
