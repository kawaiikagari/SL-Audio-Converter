const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
;(async()=>{
  const b=await chromium.launch({channel:'chrome'})
  try{
    for(const locale of ['ja-JP','en-US']){
      const p=await b.newPage({locale})
      const requests=[],errors=[]
      p.setDefaultTimeout(7000)
      p.on('pageerror',e=>errors.push(e.message))
      await p.route('**/*',r=>{
        if(r.request().resourceType()==='document'){
          const html=fs.readFileSync('index.html','utf8').replace(/\r?\n/g,'\r\n')
          return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
        }
        requests.push(r.request().url())
        return r.abort()
      })
      await p.addInitScript(({slow})=>{
        if(slow)indexedDB.open=()=>({})
        window.showDirectoryPicker=async()=>{throw new DOMException('picker unavailable','SecurityError')}
      },{slow:locale==='en-US'})
      await p.goto('https://example.test/SL-Audio-Converter/')
      await p.waitForSelector('#controls:enabled')
      assert.equal(await p.inputValue('#seconds'),'10')
      assert.equal(await p.inputValue('#lufs'),'-14')
      assert.equal(await p.inputValue('#peak'),'-1')
      assert.equal(await p.getAttribute('html','lang'),locale.slice(0,2))
      await p.selectOption('#preset','20')
      assert.equal(await p.inputValue('#seconds'),'20')
      await p.fill('#seconds','12.34')
      assert.equal(await p.inputValue('#preset'),'')
      await p.fill('#seconds','15')
      await p.press('#seconds','Tab')
      assert.equal(await p.inputValue('#preset'),'15')
      for(const [button,id] of [['choose','files'],['folder','tree']]){
        const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.click('#'+button)])
        assert.equal(await chooser.element().getAttribute('id'),id)
        assert.ok(chooser.isMultiple())
        await chooser.setFiles(id==='tree' ? require('node:path').resolve('config') : [])
      }
      assert.deepEqual(requests,[])
      assert.deepEqual(errors,[])
      console.log('PASS',locale,'offline startup, settings, both file pickers, seconds')
      await p.close()
    }
  }finally{await b.close()}
})()

