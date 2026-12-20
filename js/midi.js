function readMidi(buffer){
  const v=new DataView(buffer),events=[]
  const ppq=v.getUint16(12)
  if(v.getUint32(0)!==0x4d546864||v.getUint16(8)>1||!ppq||ppq>32767) throw Error('MIDI')
  let pos=8+v.getUint32(4)
  const byte=()=>v.getUint8(pos++)
  function variable(){
    let x=0
    for(let k=0;k<4;k++){const b=byte();x=x*128+(b&127);if(b<128)return x}
    throw Error('MIDI')
  }
  for(let i=0;i<v.getUint16(10);i++){
    if(v.getUint32(pos)!==0x4d54726b)throw Error('MIDI')
    const end=pos+8+v.getUint32(pos+4)
    pos+=8
    let t=0,status=0
    while(pos<end){
      t+=variable()
      let b=byte()
      if(b<128){if(!status)throw Error('MIDI');pos--;b=status}
      if(b===255){
        const type=byte(),n=variable()
        if(type===81&&n===3)events.push({t,tempo:v.getUint16(pos)*256+v.getUint8(pos+2)})
        pos+=n
      }else if(b===240||b===247){const n=variable();pos+=n}
      else{
        if(b>=240)throw Error('MIDI')
        status=b
        const op=b>>4
        events.push({t,op,ch:b&15,a:byte(),b:op===12||op===13?0:byte()})
      }
      if(pos>end||pos>buffer.byteLength||events.length>1000000)throw Error('MIDI')
    }
    events.push({t})
  }
  let tempo=500000,tick=0,time=0
  for(const e of events.sort((x,y)=>x.t-y.t)){
    time+=(e.t-tick)*tempo/1e6/ppq
    tick=e.t
    e.frame=Math.round(time*44100)
    if(e.tempo)tempo=e.tempo
  }
  if(!events.length||time>7200)throw Error('MIDI')
  return events
}

function renderMidi(buffer,bank,piano,fallback){
  const events=readMidi(buffer), end=events.at(-1).frame
  const pcm=new Float32Array(end+44100*4)
  const channels=Array.from({length:16},()=>({program:0,volume:100,expression:127,bend:0,pedal:false}))
  const voices=new Set(),cache=new Map()
  function zone(p,k,vel,bank){
    const list=(bank.zones||bank)[p]||[]
    if(!bank.zones)return list.find(z=>z.lo<=k&&z.hi>=k&&z.min<=vel&&z.max>=vel)
    let z
    for(const x of list){
      if(p===128 && (k<x.lo||k>x.hi)) continue
      if(!z||Math.abs(x.key-k)<Math.abs(z.key-k))z=x
    }
    if(!z)return
    if(!cache.has(z.id)){
      const data=Uint8Array.from(atob(bank.samples[z.id]),c=>c.charCodeAt(0))
      cache.set(z.id,new Int16Array(data.buffer))
    }
    return {...z,s:cache.get(z.id)}
  }
  let pos=0,last=end,played=false
  function mix(to){
    if(pos===to)return
    for(const w of voices){
      const {z,c,key,vel}=w, s=z.s
      const step=z.rate/44100*2**(((key-z.root)*z.scale+z.tune+c.bend)/1200)
      const amp=.17*z.gain*(vel/127)**1.6*(c.volume*c.expression/16129)**2/32768
      const loop=z.loop&&z.r<=s.length&&z.l>=0&&z.r>z.l+1
      for(let i=pos;i<to;i++){
        if(loop&&w.x>=z.r)w.x=z.l+(w.x-z.l)%(z.r-z.l)
        if(w.x>=s.length-1||i>=w.off+w.rel){voices.delete(w);break}
        const j=w.x|0,age=(i-w.start)/44100
        const env=age<z.attack?age/z.attack:z.sustain+(1-z.sustain)*Math.max(0,1-(age-z.attack)/z.decay)
        const tail=i<=w.off?1:(1-(i-w.off)/w.rel)**2
        pcm[i]+=(s[j]+(s[j+1]-s[j])*(w.x-j))*env*amp*tail
        w.x+=step
        if(i>=last)last=i+1
      }
    }
    pos=to
  }
  for(const {frame,op,ch,a,b} of events){
    mix(frame)
    if(!op)continue
    const c=channels[ch]
    if(op===12)c.program=a
    if(op===14)c.bend=((b*128+a)-8192)/8192*200
    if(op===11){
      if(a===7)c.volume=b
      if(a===11)c.expression=b
      if(a===64)c.pedal=b>=64
      for(const w of voices)if(w.c===c){
        if(a===120)voices.delete(w)
        if(a===123||(a===64&&!c.pedal&&w.held))w.off=Math.min(w.off,pos)
      }
    }
    if(op===8||(op===9&&!b)){
      for(const w of voices)if(w.c===c&&w.key===a&&w.off===Infinity&&!w.held&&!w.drum){
        if(c.pedal)w.held=true
        else w.off=pos
        break
      }
    }else if(op===9){
      const drum=ch===9,p=drum?128:piano?0:c.program
      let z=zone(p,a,b,bank)
      if(!z&&fallback){
        z=zone(p,a,b,fallback)
        if(!z&&drum)z=zone(128,38,b,fallback)
      }
      if(!z)throw Error('MIDI')
      
      if(voices.size>=256)voices.delete(voices.values().next().value)
      voices.add({z,c,key:a,vel:b,x:0,start:pos,drum,off:drum?pos+44100*3:Infinity,rel:z.release*44100})
      played=true
    }
  }
  if(!played)throw Error('MIDI')
  for(const w of voices)if(w.off===Infinity)w.off=end
  mix(pcm.length)
  return pcm.subarray(0,last)
}

