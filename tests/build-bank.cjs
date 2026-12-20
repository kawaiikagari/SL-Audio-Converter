const fs=require('fs'),bank=require('../js/font.js')(fs.readFileSync(process.argv[2]).buffer)
const zones=[],samples=[],ids=new Map()
for(let p=0;p<=128;p++){
  const drums=p===128, group=zones[p]=[]
  for(let key=drums?0:28;key<=(drums?127:108);key+=drums?1:16){
    const matches=bank[p]?.filter(z=>z.lo<=key&&z.hi>=key)
    const z=matches?.find(z=>z.min<=96&&z.max>=96)||matches?.[0]
    if(!z||group.some(x=>x.src===z))continue
    const {s,...a}=z
    const n=Math.min(s.length,Math.max(a.loop?a.r+4:0,Math.ceil(a.rate*1.8)))
    if(!ids.has(s.byteOffset)){
      ids.set(s.byteOffset,samples.length)
      samples.push(Buffer.from(s.buffer,s.byteOffset,n*2).toString('base64'))
    }
    group.push({...a,key,id:ids.get(s.byteOffset),src:z})
  }
  if(!group.length)console.log('missing',p)
  group.forEach(z=>delete z.src)
}
const js='// SGM v2.01 by David Shan. Selected mono samples. See NOTICE.md.\nself.compactBank='+JSON.stringify({zones,samples})
console.log(samples.length,js.length)
fs.writeFileSync('assets/soundfonts/gm.js',js)

