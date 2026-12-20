const assert=require('node:assert/strict'),fs=require('node:fs')
const {processTrack,split,wave}=require('../js/dsp.js')
;(async()=>{
 const x=Float32Array.from({length:44100*63+37},(_,i)=>i<3000||i>2770000?0:i%199999===0?.99:.03*Math.sin(i*.0627))
 const opt=require('../config/defaults.json')
 assert.equal(opt.seconds,10)
 assert.deepEqual(Function(fs.readFileSync('js/defaults.js','utf8')+';return defaults')(),opt)
 const {out,before,after,outPeak}=processTrack(x,opt)
 console.log({before,after,outPeak})
 assert.ok(after>before && outPeak<=-1)
 const full=Buffer.from(await wave(out).arrayBuffer()).subarray(44)
 for(const seconds of [5,9.8,10,12.34,15,20,25,29.5,29.99,30]){
   const parts=split(out,seconds,'haru_no_umi'),buffers=[]
   assert.equal(parts[0].name,'haru_no_umi_000.wav')
   assert.equal(parts.length,Math.ceil(x.length/Math.round(seconds*44100)))
   for(const [i,p] of parts.entries()){
     const b=Buffer.from(await p.blob.arrayBuffer())
     assert.equal(b.toString('ascii',0,4),'RIFF')
     assert.equal(b.toString('ascii',8,16),'WAVEfmt ')
     assert.equal(b.readUInt32LE(4),b.length-8)
     assert.equal(b.readUInt16LE(20),1)
     assert.equal(b.readUInt16LE(22),1)
     assert.equal(b.readUInt32LE(24),44100)
     assert.equal(b.readUInt16LE(34),16)
     assert.equal(b.readUInt32LE(40),p.frames*2)
     if(i<parts.length-1)assert.equal(p.frames,Math.round(seconds*44100))
     buffers.push(b.subarray(44))
   }
   assert.ok(Buffer.concat(buffers).equals(full))
 }
 console.log('PASS header, lengths, byte continuity, levels')
})()
