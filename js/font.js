function soundfont(buffer){
  const v=new DataView(buffer), u=i=>v.getUint16(i,true), d=i=>v.getUint32(i,true)
  const id=i=>String.fromCharCode(...new Uint8Array(buffer,i,4))
  if(id(8)!=='sfbk') throw Error('SF2')
  const table={}
  function walk(i,end){
    while(i+8<=end){
      const name=id(i),n=d(i+4)
      if(i+8+n>end) throw Error('SF2')
      if(name==='LIST') walk(i+12,i+8+n)
      else table[name]=i+8
      i+=8+n+(n%2)
    }
  }
  walk(12,buffer.byteLength)
  const {smpl,phdr,inst,shdr}=table
  if(!smpl||!phdr||!inst||!shdr||id(smpl)==='OggS') throw Error('SF2')
  const pcm=new Int16Array(buffer,smpl,d(smpl-4)/2)
  function zones(p,index,size,last){
    const bag=table[p+'bag'],gen=table[p+'gen'],out=[]
    let global={}
    for(let b=u(index);b<u(index+size);b++){
      const z={}
      for(let g=u(bag+b*4);g<u(bag+b*4+4);g++){
        const i=gen+4*g
        z[u(i)]=v.getInt16(i+2,true)
      }
      if(z[last]==null) global=z
      else out.push({...global,...z})
    }
    return out
  }
  const banks={}
  for(let p=phdr;p+38<phdr+d(phdr-4);p+=38){
    const program=u(p+20),bank=u(p+22)
    if(bank!==0 && !(bank===128 && program===0)) continue
    const list=banks[bank?128:program]=[]
    for(const a of zones('p',p+24,38,41)){
      for(const b of zones('i',inst+22*a[41]+20,22,53)){
        const h=shdr+b[53]*46
        const add=(k,base=0)=>(a[k]||0)+(b[k]??base)
        const start=d(h+20)+add(0)+32768*add(4),end=d(h+24)+add(1)+32768*add(12)
        if(start<0||end>pcm.length||end<=start+1) continue
        const lo=k=>Math.max((a[k]||0)&255,(b[k]||0)&255)
        const hi=k=>Math.min((a[k]??32512)>>8,(b[k]??32512)>>8)
        const root=b[58]>=0?b[58]:v.getUint8(h+40)
        list.push({lo:lo(43),hi:hi(43),min:lo(44),max:hi(44),rate:d(h+36),
          root:root>127?60:root,scale:b[56]??100,tune:add(51)*100+add(52)+v.getInt8(h+41),
          gain:10**(-add(48)/200),attack:2**(add(34,-12000)/1200),
          decay:2**(add(36,-12000)/1200),sustain:10**(-add(37)/200),
          release:Math.max(.035,Math.min(4,2**(add(38,-12000)/1200))),
          loop:(b[54]||0)&1,l:d(h+28)+add(2)+32768*add(45)-start,
          r:d(h+32)+add(3)+32768*add(50)-start,s:pcm.subarray(start,end)})
      }
    }
  }
  if(!banks[0]?.length) throw Error('SF2')
  return banks
}
if(typeof module!=='undefined')module.exports=soundfont

