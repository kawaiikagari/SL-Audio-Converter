'use strict'
const $=id=>document.getElementById(id)
const {text:localized}=setupLanguage()
const message=(ja,en)=>[ja,en]
const keys=Object.keys(defaults).filter(k=>$(k))
let dirs={},cfg={...defaults},items=[],outputs=[],font=null,busy=false,controller,bankPromise
const supported=name=>/\.(midi?|mp3|ogg|wav|flac|aac|m4a)$/i.test(name)
const midi=f=>/\.midi?$/i.test(f.name)
const statusLine=(s,bad=false)=>{localized($('status'),s);$('status').className=bad?'error':''}
const idle=()=>statusLine(message('音源を追加してください','Add music to begin'))
function node(tag,parent,text=''){
  const n=document.createElement(tag)
  if(Array.isArray(text))localized(n,text)
  else n.textContent=text
  parent.append(n)
  return n
}
function button(parent,label,fn){
  const b=node('button',parent,label)
  b.onclick=()=>guard(fn)
  return b
}
function problem(e){
  const errors={
    SF2:message('SF2を読み込めません','Cannot load SF2'),
    MIDI:message('MIDIを解析・演奏できません','Unable to parse or play MIDI'),
    '1000':message('1000区間を超えます。分割秒数を増やしてください','Over 1,000 parts. Increase the segment length'),
    ZIP32:message('ZIP上限を超えました。フォルダ保存を使用してください','ZIP limit reached. Use folder output'),
    settings:message('設定値またはJSONが不正です','Invalid settings or JSON'),
    audio:message('このブラウザで音声をデコードできません','Browser cannot decode this audio'),
    access:message('フォルダの再選択または許可が必要です','Choose the folder again or grant access'),
    folderBrowser:message('このブラウザでは保存先を開けません。ChromeまたはEdgeを利用してください','Cannot open the destination in this browser. Use Chrome or Edge'),
    name:message('出力名を半角英数字と _ で入力してください','Use ASCII letters, digits and underscores for output names'),
    bank:message('同梱音源を読み込めません','Bundled bank unavailable')
  }
  return errors[e.message]||message('処理に失敗しました '+e.name,'Operation failed '+e.name)
}
async function guard(fn){
  try{await fn()}catch(e){if(e.name!=='AbortError')statusLine(problem(e),true)}
}
function bind(id,fn){$(id).onclick=()=>guard(fn)}
function validated(v){
  if(!v||typeof v!=='object')throw Error('settings')
  const obj={}
  // Older saved settings predate the optional mono conversion.
  if(!Object.hasOwn(v,'mono'))v={...v,mono:defaults.mono}
  for(const k of Object.keys(defaults)){
    if(typeof v[k]!==typeof defaults[k])throw Error('settings')
    if(typeof v[k]==='number'&&(Math.abs(v[k]/Number($(k).step)-Math.round(v[k]/Number($(k).step)))>1e-6||!Number.isFinite(v[k])||v[k]<+$(k).min||v[k]>+$(k).max))throw Error('settings')
    obj[k]=v[k]
  }
  if(!['gm','piano','sf2'].includes(obj.midi)||!/^[a-z0-9_]{0,16}$/i.test(obj.prefix))throw Error('settings')
  return obj
}
function settings(){
  const v={...cfg}
  for(const k of keys){
    const el=$(k)
    if(!el.checkValidity()){el.reportValidity();throw Error('settings')}
    v[k]=el.type==='checkbox'?el.checked:el.type==='number'?el.valueAsNumber:el.value
  }
  return validated(v)
}
function syncPreset(){
  const s=String($('seconds').valueAsNumber)
  $('preset').value=Array.from($('preset').options).some(o=>o.value===s)?s:''
}
$('preset').onchange=()=>{
  if($('preset').value)$('seconds').value=$('preset').value
  else {$('seconds').focus();$('seconds').select()}
}
$('seconds').oninput=syncPreset
$('seconds').onchange=syncPreset
function refresh(){
  syncPreset()
  $('custom').hidden=$('midi').value!=='sf2'
  localized($('fontLabel'),font?.name||(cfg.fontName?message(cfg.fontName+'（再選択してください）',cfg.fontName+' (select again)'):''))
  $('sourceInfo').textContent=cfg.sourceFolder
  $('reload').hidden=!dirs.source
  const name=cfg.outputFolder
  localized($('outputInfo'),name?(dirs.output?name:message(name+'（要再選択）',name+' (reselect)')):message('変換後、WAV または ZIP をダウンロード','Download WAV or ZIP after conversion'))
  $('unset').hidden=!cfg.outputFolder
  $('openOutput').disabled=!dirs.output||!window.showOpenFilePicker
  localized($('openOutput'),!window.showOpenFilePicker?message('ChromeまたはEdgeで利用できます','Available in Chrome or Edge'):!dirs.output?message('先に保存先フォルダを指定してください','Choose a destination folder first'):message('保存先を標準のファイル選択画面で開きます','Browse the destination in the standard file dialog'),'title')
  $('lufs').disabled=!$('normalize').checked
  $('peak').disabled=!$('protect').checked
}
function apply(obj){
  cfg=validated(obj)
  for(const k of keys){
    const el=$(k)
    if(el.type==='checkbox')el.checked=cfg[k]
    else el.value=cfg[k]
  }
  refresh()
}
async function remember(){
  cfg=settings()
  await storeValue({cfg,dirs})
}
function jsonBlob(){return new Blob([JSON.stringify(settings(),null,2)],{type:'application/json'})}
bind('save',async()=>{
  const blob=jsonBlob()
  if(window.showSaveFilePicker){
    const h=await showSaveFilePicker({suggestedName:'settings.json',types:[{description:'JSON',accept:{'application/json':['.json']}}]})
    if(!/\.json$/i.test(h.name))throw Error('settings')
    await writeFile(h,blob)
    dirs.settings=h
  }else download(blob,'settings.json')
  await remember()
  statusLine(message('設定を保存しました','Settings saved'))
})
bind('export',()=>download(jsonBlob(),'settings.json'))
async function loadSettings(file,external){
  let v
  try{v=validated(JSON.parse(await file.text()))}catch{throw Error('settings')}
  if(external)dirs={}
  else for(const k of ['source','output'])if(dirs[k]?.name!==v[k+'Folder'])delete dirs[k]
  font=null;$('sf2').value=''
  apply(v);await remember()
  statusLine(message('設定を読み込みました','Settings loaded'))
}
bind('load',async()=>{
  if(!dirs.settings)return $('json').click()
  await permission(dirs.settings,'read')
  await loadSettings(await dirs.settings.getFile(),false)
})
bind('import',()=>$('json').click())
$('json').onchange=()=>guard(async()=>{
  const file=$('json').files[0];$('json').value=''
  if(file)await loadSettings(file,true)
})
bind('reset',async()=>{
  dirs={};font=null;$('sf2').value='';apply(defaults);await remember()
  statusLine(message('初期設定に戻しました','Defaults restored'))
})
$('sf2').onchange=()=>{font=$('sf2').files[0];cfg.fontName=font?.name||'';refresh()}
for(const k of keys)$(k).addEventListener('change',refresh)
async function permission(h,mode){
  if(await h.queryPermission({mode})!=='granted'&&await h.requestPermission({mode})!=='granted')throw Error('access')
}
bind('openOutput',async()=>{
  if(!dirs.output)throw Error('access')
  if(!window.showOpenFilePicker)throw Error('folderBrowser')
  // Keep the user gesture for the native dialog. Selected handles are for browsing only.
  await showOpenFilePicker({startIn:dirs.output,multiple:true,excludeAcceptAllOption:false})
})
bind('destination',async()=>{
  if(!window.showDirectoryPicker)throw Error('access')
  dirs.output=await showDirectoryPicker({mode:'readwrite',id:'sl-output'})
  cfg.outputFolder=dirs.output.name;refresh()
})
bind('unset',()=>{delete dirs.output;cfg.outputFolder='';refresh()})
bind('choose',()=>$('files').click())
bind('folder',async()=>{
  if(!window.showDirectoryPicker)return $('tree').click()
  try{dirs.source=await showDirectoryPicker({id:'sl-source'})}
  catch(e){
    if(e.name==='AbortError')return
    if(e.name==='SecurityError'||e.name==='NotAllowedError'||e.name==='TypeError'){
      $('tree').click()
      return
    }
    throw e
  }
  cfg.sourceFolder=dirs.source.name;refresh()
  await add(scan(dirs.source))
})
bind('reload',async()=>{await permission(dirs.source,'read');await add(scan(dirs.source))})
for(const id of ['files','tree'])$(id).onchange=()=>guard(async()=>{
  const list=Array.from($(id).files);$(id).value=''
  if(id==='tree'&&list.length){
    delete dirs.source;cfg.sourceFolder=list[0].webkitRelativePath.split('/')[0];refresh()
  }
  await add(list)
})
const drop=$('drop')
drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')}
drop.ondragleave=()=>drop.classList.remove('over')
drop.ondrop=e=>{
  e.preventDefault();drop.classList.remove('over')
  if(busy||$('controls').disabled)return
  const files=Array.from(e.dataTransfer.files)
  const handles=Array.from(e.dataTransfer.items).filter(x=>x.kind==='file').map(x=>x.getAsFileSystemHandle?.())
  guard(async()=>{
    const list=await Promise.all(handles)
    if(!list.length||list.some(x=>!x))return add(files)
    await add((async function*(){
      for(const h of list)if(h.kind==='directory')yield* scan(h);else yield await h.getFile()
    })())
  })
}
function release(root){
  root.querySelectorAll('audio').forEach(a=>{a.pause();URL.revokeObjectURL(a.src)})
  root.replaceChildren()
}
function update(){
  $('count').textContent=items.length
  $('empty').hidden=!!items.length
  $('start').disabled=!items.length||busy
}
bind('clear',()=>{items=[];release($('queue'));update();idle()})
async function add(files){
  let added=0,skipped=0
  for await(const f of files){
    if(!supported(f.name))continue
    const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()))).join('-')
    if(items.some(x=>x.id===id)){skipped++;continue}
    const root=node('div',$('queue'));root.className='track'
    node('strong',root,f.name)
    const row=node('div',root);row.className='row'
    const title=node('input',row);title.value=roman(f.name)
    localized(title,message('ローマ字を入力','Enter romanization'),'placeholder')
    localized(title,message('出力名','Output name'),'aria-label')
    const x={id,f,title,root};items.push(x);added++
    button(row,message('変換前試聴','Preview'),()=>run([x],true))
    const remove=button(row,'×',()=>{items=items.filter(i=>i!==x);release(root);root.remove();update()})
    localized(remove,message('解除','Remove'),'aria-label')
    localized(remove,message('解除','Remove'),'title')
    x.player=node('div',root)
    update()
  }
  statusLine(message('追加 '+added+' 曲　重複 '+skipped+' 曲',added+' added · '+skipped+' duplicates'))
}
function preview(root,x){
  release(root)
  const canvas=node('canvas',root),ctx=canvas.getContext('2d')
  canvas.width=1200;canvas.height=140;ctx.fillStyle='#b7fa72'
  const channels=Array.isArray(x)?x:[x],length=channels[0].length
  for(let i=0;i<1200;i++){
    let min=0,max=0
    for(const data of channels)for(let j=Math.floor(i*length/1200);j<Math.floor((i+1)*length/1200);j++){min=Math.min(min,data[j]);max=Math.max(max,data[j])}
    ctx.fillRect(i,70-69*max,1,Math.max(1,69*(max-min)))
  }
  const a=node('audio',root)
  a.controls=true;a.src=URL.createObjectURL(wave(x))
  a.onplay=()=>document.querySelectorAll('audio').forEach(b=>{if(a!==b)b.pause()})
}

function getBank(){
  if(!bankPromise)bankPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='assets/soundfonts/gm.js'
    script.onload=()=>resolve(self.compactBank)
    script.onerror=()=>{bankPromise=null;reject(Error('bank'))}
    document.head.append(script)
  })
  return bankPromise
}
function requirements(events,bank,opt){
  const channels=Array.from({length:16},()=>({program:0,msb:0,lsb:0}))
  const missing=new Set()
  if(!bank)missing.add((opt.fontName||'SF2')+' → SGM v2.01')
  for(const {op,ch,a,b} of events){
    const c=channels[ch]
    if(op===12)c.program=a
    if(op===11&&a===0)c.msb=b
    if(op===11&&a===32)c.lsb=b
    if(op!==9||!b)continue
    const p=ch===9?128:opt.midi==='piano'?0:c.program
    const label='Ch '+(ch+1)+' · '+(p===128?'Drum '+a:'GM '+(p+1))
    if((c.msb||c.lsb||ch===9&&c.program)&&opt.midi!=='piano')
      missing.add(label+' · Bank '+c.msb+'/'+c.lsb+(ch===9?' · Kit '+(c.program+1):'')+' → GM '+(ch===9?'Standard':'Bank 0'))
    const list=(bank?.zones||bank)?.[p]
    if(bank&&!bank.zones&&!list?.some(z=>z.lo<=a&&z.hi>=a&&z.min<=b&&z.max>=b))
      missing.add(label+' → SGM '+(p===128?'Standard':'GM '+(p+1)))
    if(p===128&&(!bank||bank.zones||!list?.some(z=>z.lo<=a&&z.hi>=a&&z.min<=b&&z.max>=b))&&
      !self.compactBank?.zones[128].some(z=>z.lo<=a&&z.hi>=a))missing.add(label+' → SGM Drum 38')
  }
  return [...missing]
}
async function preflight(list,opt,signal){
  const tracks=list.filter(x=>midi(x.f))
  if(!tracks.length)return {}
  statusLine(message('MIDIの使用楽器を確認中','Checking MIDI instruments'))
  let bank=null,gm=null
  if(opt.midi==='sf2'&&font){
    try{bank=soundfont(await font.arrayBuffer())}catch{}
  }
  try{gm=await getBank()}catch{}
  if(opt.midi!=='sf2')bank=gm
  const requests=$('requests'),dialog=$('approval')
  requests.replaceChildren()
  for(const x of tracks){
    signal.throwIfAborted()
    try{
      const events=readMidi(await x.f.arrayBuffer())
      const changes=requirements(events,bank,opt)
      if(!gm&&(!bank||changes.length)){x.error=Error('bank');continue}
      if(changes.length){
        const label=node('label',requests)
        x.accept=node('input',label);x.accept.type='checkbox'
        label.append(' '+x.f.name)
        for(const text of changes)node('p',label,text)
      }
    }catch{x.error=Error('MIDI')}
  }
  signal.throwIfAborted()
  if(requests.children.length){
    dialog.returnValue=''
    await new Promise(resolve=>{dialog.onclose=resolve;dialog.showModal()})
    if(dialog.returnValue!=='ok')throw new DOMException('','AbortError')
    for(const x of tracks)if(x.accept&&!x.accept.checked)x.skipped=true
  }
  return {bank:bank||gm,gm}
}
async function decode(f){
  const context=new OfflineAudioContext(1,1,44100)
  try{
    let audio=await context.decodeAudioData(await f.arrayBuffer())
    if(audio.numberOfChannels>2){
      const stereo=new OfflineAudioContext(2,audio.length,44100)
      const source=stereo.createBufferSource()
      source.buffer=audio;source.connect(stereo.destination);source.start()
      audio=await stereo.startRendering()
    }
    return Array.from({length:audio.numberOfChannels},(_,c)=>audio.getChannelData(c).slice())
  }catch{throw Error('audio')}
}
function job(message,signal,progress){
  signal.throwIfAborted()
  const source=[readMidi,renderMidi,processTrack].map(f=>f.toString()).join('\n')+
    '\nonmessage=({data:m})=>{try{let input=m.input||[renderMidi(m.buffer,m.bank,m.piano,m.fallback)];if(m.opt.mono&&input.length>1){const mix=new Float32Array(input[0].length);for(const channel of input)for(let i=0;i<mix.length;i++)mix[i]+=channel[i]/input.length;input=[mix]}const result=m.preview?{out:input}:processTrack(input,m.opt,p=>postMessage({p}));postMessage(result,result.out.map(c=>c.buffer))}catch(e){postMessage({error:e.message})}}'
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
  const w=new Worker(url)
  let abort
  return new Promise((resolve,reject)=>{
    abort=()=>reject(new DOMException('','AbortError'))
    signal.addEventListener('abort',abort)
    w.onerror=()=>reject(Error('worker'))
    w.onmessage=({data})=>{
      if(data.error)reject(Error(data.error))
      else if(data.p)progress(data.p)
      else resolve(data)
    }
    w.postMessage(message,message.input?message.input.map(c=>c.buffer):[message.buffer])
  }).finally(()=>{w.terminate();URL.revokeObjectURL(url);signal.removeEventListener('abort',abort)})
}
function result(x,r,parts){
  const root=node('section',$('results'))
  node('h2',root,x.f.name)
  const fmt=a=>isFinite(a)?a.toFixed(2):'−∞'
  node('p',root,fmt(r.before)+' → '+fmt(r.after)+' LUFS　 |　 '+fmt(r.inPeak)+' → '+fmt(r.outPeak)+' dBTP')
  node('small',root,message('変換後試聴','After conversion'))
  preview(node('div',root),r.out)
  const details=node('details',root)
  const duration=' · '+(r.out[0].length/44100).toFixed(6)+' s · '+r.out.length+' ch'
  node('summary',details,message(parts.length+' 区間'+duration,parts.length+' parts'+duration))
  for(const p of parts){
    const row=node('div',details);row.className='row spread'
    node('span',row,p.name)
    const frames=(p.frames/44100).toFixed(6)+' s · '+p.frames
    node('span',row,message(frames+' サンプル',frames+' samples'))
    button(row,'↓ WAV',()=>download(p.blob,p.name))
  }
  x.note=node('p',root)
}
function lock(on){
  busy=on;$('controls').disabled=on;$('stop').hidden=!on;$('start').hidden=on;update()
}
function batchLinks(){
  const top=node('section',$('results'))
  $('results').prepend(top)
  const row=node('div',top);row.className='row spread'
  node('h2',row,message('変換結果','Results'))
  const files=outputs.flatMap(x=>x.parts)
  const timings=outputs.map(x=>[x.base,x.seconds,(x.parts.at(-1).frames/44100).toFixed(6)].join('|')).join('\n')
  button(row,'↓ SL_MUSIC_TIMING.txt',()=>download(new Blob([timings]),'SL_MUSIC_TIMING.txt'))
  const count=' ('+files.length+')'
  const zip=button(row,message('全曲を ZIP 保存'+count,'Save all as ZIP'+count),async()=>{
    zip.disabled=true
    try{download(await archive(files),'SL-Audio.zip')}finally{zip.disabled=false}
  })
  if(outputs.some(x=>x.parts.at(-1).frames<2205))
    node('p',top,message('末尾が0.05秒未満の曲があります。プレーヤー用には分割秒数を変更してください。','A final clip is under 0.05 s. Adjust segment length for the player.'))
}
const known={fuyu_no_seiza:[5,15],hamachidori:[5,13],haru_no_umi_full:[1,3],moon:[2,5],sakura:[2,4],skifactory:[3,7],wind:[2,5]}
async function run(selection,previewOnly=false){
  if(busy||!selection.length)return
  const opt=settings(),dest=previewOnly?null:dirs.output
  const list=selection.map(({f,title,player})=>({f,title,player}))
  if(!previewOnly&&opt.outputFolder&&!dest)throw Error('access')
  lock(true)
  controller=new AbortController()
  const signal=controller.signal
  let ok=0,skip=0,errors=0,saved=0,started=false
  const progress=$('progress')
  progress.value=0
  try{
    if(dest)await permission(dest,'readwrite')
    const {bank,gm}=await preflight(list,opt,signal)
    if(!previewOnly){
      release($('results'));outputs=[];started=true
    }
    const used=new Set()
    if(dest)for await(const name of dest.keys()){
      signal.throwIfAborted()
      if(/_\d{3}\.wav$/i.test(name))used.add(name.slice(0,-8).toLowerCase())
    }
    for(let i=0;i<list.length;i++){
      const x=list[i],f=x.f
      const step=p=>{progress.value=(i+p)/list.length}
      const report=(s,bad=false)=>{
        if(previewOnly)statusLine(s,bad)
        else node('p',$('results'),s.map(value=>f.name+' · '+value)).className=bad?'error':''
      }
      signal.throwIfAborted()
      try{
        if(x.error)throw x.error
        if(x.skipped){skip++;report(message('代替未許可・スキップ','Substitution declined · skipped'));continue}
        let base=(opt.prefix?opt.prefix+'_':'')+x.title.value.trim()
        if(opt.lower)base=base.toLowerCase()
        if(!previewOnly&&(!x.title.value.trim()||!/^[a-z0-9_]+$/i.test(base)))throw Error('name')
        const position=(i+1)+' / '+list.length+'　'+f.name+'　'
        statusLine(message(position+'読込中',position+'Reading'))
        const msg=midi(f)?{buffer:await f.arrayBuffer(),bank,piano:opt.midi==='piano',fallback:x.accept?.checked?gm:null}:{input:await decode(f)}
        signal.throwIfAborted()
        step(.1)
        statusLine(message(f.name+'　処理中',f.name+'　Processing'))
        const r=await job({...msg,opt,preview:previewOnly},signal,p=>step(.1+p*.8))
        if(previewOnly){
          preview(x.player,r.out);statusLine(message('試聴できます','Preview ready'));continue
        }
        const count=Math.ceil(r.out[0].length/Math.round(opt.seconds*44100))
        if(Object.hasOwn(known,base)&&known[base].includes(count)){
          base+='_sl'
          report(message('既存プレーヤーの固定設定を避けるため出力名を変更しました '+base,'Renamed to avoid fixed player timings '+base))
        }
        if(used.has(base.toLowerCase())){
          if(opt.skip){skip++;report(message('同名の曲があるためスキップ','Existing title skipped'));continue}
          let suffix=2
          while(used.has((base+'_'+suffix).toLowerCase()))suffix++
          base+='_'+suffix
        }
        used.add(base.toLowerCase())
        const parts=split(r.out,opt.seconds,base)
        outputs.push({parts,base,seconds:opt.seconds})
        result(x,r,parts)
        if(dest){
          let n=0
          for(const part of parts){
            signal.throwIfAborted()
            statusLine(message('保存中 '+part.name,'Writing '+part.name))
            try{await dest.getFileHandle(part.name);throw Error('exists')}
            catch(e){if(e.name!=='NotFoundError')throw e}
            const handle=await dest.getFileHandle(part.name,{create:true})
            if((await handle.getFile()).size)throw Error('exists')
            await writeFile(handle,part.blob)
            n++;saved++;step(.9+.1*n/parts.length)
            const written=n+' / '+parts.length
            localized(x.note,message('保存済み '+written,'Saved '+written))
          }
        }
        ok++
      }catch(e){
        if(signal.aborted)throw e
        errors++;report(problem(e),true)
      }finally{step(1)}
    }
    if(!previewOnly){
      const ja='完了 '+ok+' 曲　スキップ '+skip+' 曲　エラー '+errors+' 曲'+(dest?'　保存済み '+saved+' WAV':'')
      const en=ok+' completed · '+skip+' skipped · '+errors+' errors'+(dest?' · saved '+saved+' WAV':'')
      statusLine(message(ja,en),!!errors)
    }
  }catch(e){
    if(e.name!=='AbortError')throw e
    statusLine(message('中止しました。保存済み '+saved+' WAV','Stopped. Saved '+saved+' WAV'))
  }finally{
    if(started&&outputs.length)batchLinks()
    lock(false)
  }
}
bind('start',()=>run(items))
bind('stop',()=>controller?.abort())
async function init(){
  apply(defaults)
  update()
  let timer
  try{
    // Never allow a late database read to overwrite an edit or a newly chosen folder.
    const state=await Promise.race([
      storeValue(),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('restore')),1500)})
    ])
    if(state){
      apply(state.cfg)
      dirs=state.dirs||{}
      refresh()
      statusLine(message('保存した設定を復元しました','Saved settings restored'))
    }else idle()
  }catch{
    dirs={}
    apply(defaults)
    statusLine(message('設定を復元できないため初期値で起動しました。JSON取込も使えます。','Started with defaults. Saved settings unavailable. You can import JSON.'),true)
  }finally{
    clearTimeout(timer)
    $('controls').disabled=false
    $('boot').hidden=true
    update()
  }
}
init()
