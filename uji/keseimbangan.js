const M=require('../sim.js');
function laga(a,b,lv){const m=[{}, {}];const S=M.newMatch([a,b]);let n=0,ev={};let last=0;
 while(S.ph!=='over'&&n<60*60*8){const I=[M.ai(S,0,lv[0],m[0]),M.ai(S,1,lv[1],m[1])];M.step(S,I);n++;for(const e of S.evs)if(e.i>last){last=e.i;ev[e.k]=(ev[e.k]||0)+1}}
 return {w:S.w[0]>S.w[1]?0:1,rd:S.rd,n,ev,done:S.ph==='over'}}
for(const lv of [1,2]){console.log('level',lv);const W=Array(6).fill(0),T=Array(6).fill(0);let tn=0,rd=0,c=0,EV={},bad=0;
for(let a=0;a<6;a++){let row=[];for(let b=0;b<6;b++){let w=0;const N=120;for(let k=0;k<N;k++){const r=laga(a,b,[lv,lv]);if(!r.done)bad++;if(r.w===0)w++;if(a!==b){W[a]+=r.w===0;T[a]++;W[b]+=r.w===1;T[b]++}tn+=r.n;rd+=r.rd;c++;for(const k in r.ev)EV[k]=(EV[k]||0)+r.ev[k]}row.push((w/N*100|0)+'%')}console.log(M.RAMS[a].nama.padEnd(9),row.join('\t'))}
console.log(W.map((w,i)=>M.RAMS[i].nama+' '+(w/T[i]*100).toFixed(1)).join(' | '),'detik/ronde',(tn/rd/60).toFixed(1),'gagal',bad);for(const k in EV)EV[k]=+(EV[k]/rd).toFixed(2);console.log(EV)}
let s=[0,0,0];for(let k=0;k<200;k++){s[0]+=laga(0,0,[1,0]).w===0;s[1]+=laga(0,0,[2,1]).w===0;s[2]+=laga(0,0,[2,0]).w===0}console.log('biasa>santai',s[0]/2,'jago>biasa',s[1]/2,'jago>santai',s[2]/2);
console.log('ukuran paket',JSON.stringify(M.pack(M.newMatch([0,1]))).length)
