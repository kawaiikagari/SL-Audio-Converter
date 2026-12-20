function roman(name){
  const words={春の海:'haru_no_umi',浜千鳥:'hamachidori',冬の星座:'fuyu_no_seiza',瓦斯燈:'gasutou',銀座:'ginza',大正:'taishou',浪漫:'roman',昭和:'shouwa',東京:'toukyou',日本:'nihon',音楽:'ongaku',未来:'mirai',記憶:'kioku',夕焼け:'yuuyake',故郷:'furusato',桜:'sakura',星空:'hoshizora',夜空:'yozora',花火:'hanabi',雪:'yuki',世界:'sekai',物語:'monogatari',少女:'shoujo',時代:'jidai',風:'kaze',月:'tsuki',春:'haru',夏:'natsu',秋:'aki',冬:'fuyu',海:'umi',夢:'yume',愛:'ai',下:'shita',上:'ue',空:'sora',雨:'ame',花:'hana',光:'hikari',影:'kage',夜:'yoru',歌:'uta',曲:'kyoku',水:'mizu',川:'kawa',山:'yama',星:'hoshi',私:'watashi',君:'kimi'}
  const kana='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔぁぃぅぇぉゃゅょゎゐゑ'
  const syll='a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa wo n ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po vu a i u e o ya yu yo wa i e'.split(' ')
  const pairs={ふぁ:'fa',ふぃ:'fi',ふぇ:'fe',ふぉ:'fo',てぃ:'ti',でぃ:'di',うぃ:'wi',うぇ:'we',うぉ:'wo',しぇ:'she',ちぇ:'che',じぇ:'je',ゔぁ:'va',ゔぃ:'vi',ゔぇ:'ve',ゔぉ:'vo'}
  let missing=false
  let t=name.normalize('NFKC').replace(/\.[^.]+$/,'').replace(/(?:[-_ ]+converted(?:\s*\(\d+\))?)+$/i,'')
  t=t.replace(new RegExp(Object.keys(words).join('|')+'|[\\p{Script=Han}]','gu'),k=>{
    if(words[k])return '_'+words[k]+'_'
    if(readings[k])return '_'+readings[k]+'_'
    missing=true
    return '_'
  })
  t=t.replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96))
  t=t.replace(/[ぁ-ゖー]+/g,s=>{
    let out='',double=false
    for(let i=0;i<s.length;i++){
      const c=s[i],n=s[i+1],pair=pairs[c+n]
      if(c==='っ'){double=true;continue}
      if(c==='ー'){out+=out.slice(-1);continue}
      let r=syll[kana.indexOf(c)]||''
      if(pair){r=pair;i++}
      else if(n&&'ゃゅょ'.includes(n)&&r.endsWith('i')){
        r=r.slice(0,-1)+(/^(sh|ch|j)/.test(r)?'':'y')+syll[kana.indexOf(n)][1];i++
      }
      out+=(double?r.slice(0,1):'')+r;double=false
    }
    return '_'+out+'_'
  })
  return missing?'':t.replace(/[^a-zA-Z0-9]+/g,'_').replace(/^_+|_+$/g,'')
}
function download(blob,name){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
async function archive(parts){
  const table=Uint32Array.from({length:256},(_,x)=>{
    for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0)
    return x
  })
  const data=[],directory=[]
  let offset=0,size=0
  if(parts.length>=65535||parts.reduce((n,p)=>n+p.blob.size+256,0)>=4294967295)throw Error('ZIP32')
  for(const {name,blob} of parts){
    const label=new TextEncoder().encode(name)
    let crc=-1
    for(const b of new Uint8Array(await blob.arrayBuffer()))crc=(crc>>>8)^table[(crc^b)&255]
    const local=new Uint8Array(30+label.length),v=new DataView(local.buffer)
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,2048,true)
    v.setUint16(12,33,true);v.setUint32(14,~crc,true)
    v.setUint32(18,blob.size,true);v.setUint32(22,blob.size,true);v.setUint16(26,label.length,true)
    local.set(label,30)
    const central=new Uint8Array(46+label.length),d=new DataView(central.buffer)
    d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true)
    central.set(local.subarray(4,30),6);d.setUint32(42,offset,true);central.set(label,46)
    data.push(local,blob);directory.push(central)
    size+=central.length;offset+=local.length+blob.size
  }
  const end=new DataView(new ArrayBuffer(22))
  end.setUint32(0,0x06054b50,true);end.setUint16(8,parts.length,true);end.setUint16(10,parts.length,true)
  end.setUint32(12,size,true);end.setUint32(16,offset,true)
  return new Blob([...data,...directory,end],{type:'application/zip'})
}
async function* scan(dir){
  for await(const entry of dir.values()){
    if(entry.kind==='directory')yield* scan(entry)
    else if(supported(entry.name))yield await entry.getFile()
  }
}
async function writeFile(handle,blob){
  const w=await handle.createWritable()
  try{await w.write(blob);await w.close()}catch(e){await w.abort().catch(()=>{});throw e}
}
function storeValue(value){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('slac:'+location.pathname,1)
    req.onupgradeneeded=()=>req.result.createObjectStore('data')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('data',value?'readwrite':'readonly'),s=tx.objectStore('data')
      const op=value?s.put(value,'state'):s.get('state')
      tx.oncomplete=()=>{db.close();resolve(op.result)}
      tx.onabort=()=>{db.close();reject(tx.error)}
    }
  })
}
