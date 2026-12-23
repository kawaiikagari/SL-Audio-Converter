const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {pathToFileURL}=require('node:url')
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

    const context=await b.newContext({locale:'en-US'})
    const app=await context.newPage()
    const base=pathToFileURL(process.cwd()+'/')
    await app.goto(new URL('index.html',base).href)
    await app.waitForSelector('#controls:enabled')
    assert.equal(await app.locator('html').getAttribute('lang'),'en')
    await app.fill('#seconds','12.34')
    await app.setInputFiles('#files',{name:'music.wav',mimeType:'audio/wav',buffer:Buffer.from('test')})
    await app.waitForSelector('.track')
    await app.locator('.track input').fill('edited_title')
    await app.click('[data-lang-mode=ja]')
    assert.equal(await app.locator('html').getAttribute('lang'),'ja')
    assert.equal(await app.locator('.track input').getAttribute('aria-label'),'出力名')
    assert.match(await app.innerText('#status'),/追加 1 曲/)
    assert.equal(await app.inputValue('#seconds'),'12.34')
    assert.equal(await app.inputValue('.track input'),'edited_title')

    const [manual]=await Promise.all([app.waitForEvent('popup'),app.click('[data-lang-link]')])
    await manual.waitForSelector('[data-lang-section=ja]:visible')
    await manual.click('[data-lang-mode=en]')
    await manual.waitForSelector('[data-lang-section=en]:visible')
    await manual.reload()
    await manual.waitForSelector('[data-lang-mode=en][aria-pressed=true]')
    await manual.click('[data-lang-link]')
    await manual.waitForSelector('#controls:enabled')
    assert.equal(await manual.locator('html').getAttribute('lang'),'en')
    await manual.click('[data-lang-mode=auto]')
    assert.equal(await manual.locator('[data-lang-mode=auto]').getAttribute('aria-pressed'),'true')

    await manual.goto(new URL('docs/ja.html',base).href)
    await manual.waitForSelector('[data-lang-section=ja]:visible')
    await context.close()
    console.log('PASS language switching, queue preservation, app/manual links and legacy URL')
    for(const [languages,expected] of [[['en-US','ja-JP'],'en'],[['ja-JP','en-US'],'ja'],[['fr-FR','ja-JP'],'en']]){
      const automatic=await b.newContext({locale:languages[0]})
      await automatic.addInitScript(languages=>{
        Object.defineProperty(navigator,'languages',{get:()=>languages})
      },languages)
      const p=await automatic.newPage()
      await p.goto(new URL('index.html',base).href)
      await p.waitForSelector('#controls:enabled')
      assert.equal(await p.getAttribute('html','lang'),expected)
      await p.goto(new URL('docs/index.html',base).href)
      await p.waitForSelector('[data-lang-section='+expected+']:visible')
      assert.equal(await p.getAttribute('html','lang'),expected)
      await automatic.close()
    }
    console.log('PASS first preferred language and English fallback in app and manual')
  }finally{await b.close()}
})()

