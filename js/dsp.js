function processTrack(input,opt,progress=()=>{}){
  const rate=44100,db=x=>20*Math.log10(x),linear=x=>10**(x/20)
  const channels=Array.isArray(input)?input:[input],length=channels[0].length
  // BS.1770 K weighting, 44.1 kHz. Blocks overlap by 75 percent.
  function loud(x){
    const power=[]
    let tail=0
    for(const channel of x){
    let x1=0,x2=0,y1=0,y2=0,z1=0,z2=0,sum=0
    for(let i=0;i<length;i++){
      const a=channel[i]
      const y=1.53084123005*a-2.65097999515*x1+1.16907907992*x2+1.66365511326*y1-.71259542807*y2
      const z=y-2*y1+y2+1.98916967363*z1-.98919903579*z2
      x2=x1;x1=a;y2=y1;y1=y;z2=z1;z1=z
      sum+=z*z
      if((i+1)%4410===0){const block=(i+1)/4410-1;power[block]=(power[block]||0)+sum;sum=0}
    }
    tail+=sum
    }
    if(power.length<4)return -.691+10*Math.log10((power.reduce((a,b)=>a+b,0)+tail)/length)
    const blocks=[]
    for(let i=3;i<power.length;i++){
      const m=(power[i-3]+power[i-2]+power[i-1]+power[i])/17640
      if(m>10**((-70+.691)/10))blocks.push(m)
    }
    if(!blocks.length)return -Infinity
    const gate=blocks.reduce((a,b)=>a+b,0)/blocks.length/10
    const active=blocks.filter(b=>b>=gate)
    return -.691+10*Math.log10(active.reduce((a,b)=>a+b,0)/active.length)
  }
  // Three intersample phases plus original PCM, 24-tap windowed sinc.
  const fir=[.25,.5,.75].map(f=>{
    const taps=Float64Array.from({length:24},(_,j)=>{
      const t=Math.PI*(j-11-f)
      return Math.sin(t)/t*(.42+.5*Math.cos(t/12)+.08*Math.cos(t/6))
    })
    const sum=taps.reduce((a,b)=>a+b)
    return taps.map(t=>t/sum)
  })
  function peak(x){
    let max=0
    const pad=new Float32Array(x.length+26)
    pad.set(x,12)
    for(let i=0;i<=x.length;i++){
      let a=0,b=0,c=0
      for(let j=0;j<24;j++){
        const s=pad[i+j]
        a+=s*fir[0][j];b+=s*fir[1][j];c+=s*fir[2][j]
      }
      max=Math.max(max,Math.abs(pad[i+11]),Math.abs(a),Math.abs(b),Math.abs(c))
    }
    return max
  }
  const channelPeak=x=>Math.max(...x.map(peak))
  const before=loud(channels),tp=channelPeak(channels)
  if(!isFinite(tp))throw Error('PCM')
  progress(.32)
  const target=opt.lufs,ceiling=linear(opt.peak-.08)
  const normalize=opt.normalize&&isFinite(before)
  const out=channels.map(c=>c.slice())
  if(normalize){
    const gain=linear(Math.min(48,target-before))
    let envelope=0
    for(let i=0;i<length;i++){
      let m=0
      for(const c of channels)m=Math.max(m,Math.abs(c[i]*gain))
      envelope+=(m-envelope)*(m>envelope?.0045:.00023)
      const linkedGain=gain*(envelope>.48?(.48/envelope)**.5:1)
      for(let c=0;c<out.length;c++)out[c][i]=channels[c][i]*linkedGain
    }
  }
  const initial=out.map(c=>c.slice())
  const envelope=new Float32Array(length)
  for(const c of initial)for(let i=0;i<length;i++)envelope[i]=Math.max(envelope[i],Math.abs(c[i]))
  let boost=normalize?target-loud(out):0
  progress(.42)
  // Look ahead 5 ms. Track a sliding maximum with a monotonic queue.
  function limit(gain){
    const q=new Uint32Array(256)
    let first=0,next=0,amp=1
    for(let i=0;i<length+220;i++){
      while(first<next&&q[first&255]<i-220)first++
      if(i<length){
        while(first<next&&envelope[q[(next-1)&255]]<=envelope[i])next--
        q[next++&255]=i
      }
      if(i<220)continue
      const desired=Math.min(1,ceiling/(envelope[q[first&255]]*gain||1e-20))
      amp=desired<amp?desired:Math.min(desired,amp+.00028*(1-amp))
      for(let c=0;c<out.length;c++)out[c][i-220]=initial[c][i-220]*gain*amp
    }
  }
  for(let pass=0;pass<3;pass++){
    if(opt.protect)limit(linear(boost))
    else for(let c=0,g=linear(boost);c<out.length;c++)for(let i=0;i<length;i++)out[c][i]=initial[c][i]*g
    const diff=target-loud(out)
    if(!normalize||!isFinite(diff)||Math.abs(diff)<.06||!opt.protect)break
    boost+=Math.min(diff,4)
  }
  progress(.65)
  const factor=Math.min(1,(opt.protect?ceiling:.9999)/channelPeak(out))
  for(const c of out)for(let i=0;i<length;i++)c[i]=Math.min(32767,Math.max(-32768,Math.round(c[i]*factor*32768)))/32768
  progress(.83)
  return {out:Array.isArray(input)?out:out[0],before,after:loud(out),inPeak:db(tp),outPeak:db(channelPeak(out))}
}
function wave(x){
  const channels=Array.isArray(x)?x:[x],length=channels[0].length,count=channels.length
  const buf=new ArrayBuffer(44+2*length*count),view=new DataView(buf)
  const str=(i,s)=>[...s].forEach((c,k)=>view.setUint8(i+k,c.charCodeAt(0)))
  const u=(i,n)=>view.setUint32(i,n,true),w=(i,n)=>view.setUint16(i,n,true)
  str(0,'RIFF');u(4,buf.byteLength-8);str(8,'WAVEfmt ');u(16,16)
  w(20,1);w(22,count);u(24,44100);u(28,88200*count);w(32,2*count);w(34,16)
  str(36,'data');u(40,2*length*count)
  for(let i=0;i<length;i++)for(let c=0;c<count;c++)view.setInt16(44+(i*count+c)*2,Math.min(32767,Math.max(-32768,Math.round(channels[c][i]*32768))),true)
  return new Blob([buf],{type:'audio/wav'})
}
function split(x,seconds,title){
  const n=Math.round(seconds*44100),parts=[]
  const channels=Array.isArray(x)?x:[x],length=channels[0].length
  if(n<1||Math.ceil(length/n)>1000)throw Error('1000')
  for(let i=0;i<length;i+=n){
    const data=channels.map(c=>c.subarray(i,i+n))
    parts.push({name:title+'_'+String(parts.length).padStart(3,'0')+'.wav',frames:data[0].length,blob:wave(data)})
  }
  return parts
}
if(typeof module!=='undefined')module.exports={processTrack,wave,split}
