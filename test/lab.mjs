import { Sim, emptyInput } from '../src/sim/rider.js';
export function ride(opt={},secs=20,inp=emptyInput(),log=0){const s=new Sim(opt);for(let i=0;i<secs*120;i++){s.step(1/120,inp);if(log&&i%(120*log)==0)row(s);if(log)for(const e of s.drain())console.log('  *',e.type,e.why||'')}s.drain();return s}
export const row=sim=>console.log(sim.t.toFixed(1),sim.mode,'v',sim.speed.toFixed(1),'hdg',(sim.heading*57.3).toFixed(0),'x',sim.pos.x.toFixed(0),'z',sim.pos.z.toFixed(0),'h',sim.height.toFixed(2),'T',sim.kite.tension.toFixed(0),'clk',(sim.kite.clock*57.3).toFixed(0),'el',(sim.kite.elevation*57.3).toFixed(0),'as',sim.kite.airspeed.toFixed(0),'aoa',(sim.kite.alpha*57.3).toFixed(0),'st',sim.steer.toFixed(2),'slip',sim.slip.toFixed(1));
// a scripted jump. o: loadT, sendAt, sendDur, steer, sheet timings
export function jump(opt={},o={},log=0){o={load:.9,sendAt:.45,dur:.8,steer:1,pull:.75,...o};
 const s=ride(opt,o.warm??14);const inp=emptyInput();const side=Math.sign(s.fwd.z);let peak=0,t0=s.t,res=null,Tmax=0;
 for(let i=0;i<120*16;i++){const t=s.t-t0;
  inp.load=t<o.load;inp.edge=t<o.load&&o.load>0?1:0;inp.steer=(t>o.sendAt&&t<o.sendAt+o.dur)?-side*o.steer:0;inp.sheet=t<o.pull?.45:1;
  if(o.fn)o.fn(s,inp,t);s.step(1/120,inp);peak=Math.max(peak,s.height);Tmax=Math.max(Tmax,s.kite.tension);if(log&&i%(120*log|0)==0)row(s);
  for(const e of s.drain()){if(log)console.log('  *',e.type,e.why||'');if((e.type=='land'||e.type=='crash')&&t>o.load+.3&&!res&&(e.air>.6||e.why))res=e;} if(res)break;}
 return {peak:+peak.toFixed(1),air:+(res?.air||0).toFixed(1),dist:+(res?.dist||0).toFixed(0),imp:+(res?.impact||0).toFixed(1),why:res?.why||'',Tmax:Tmax|0,s}}
