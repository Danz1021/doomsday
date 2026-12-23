// All comparisons use integer centiseconds, never floating point display seconds.
export const limit = index => index < 6 ? 18000 : 9000;
export const seconds = cs => (cs / 100).toFixed(2);
export function shuffle(values){
  const list = [...values];
  for(let i=list.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [list[i],list[j]]=[list[j],list[i]];
  }
  return list;
}
export function makeRound(first,index){
  return {first:(first+index)%2,players:[null,null],legs:[null,null]};
}
export function drawOrder(q,teams){
  for(const side of [0,1]){
    const open=q.rounds.slice(0,6).filter(r=>!r.legs[side]);
    const fixed=q.rounds.slice(0,6).filter(r=>r.legs[side]).map(r=>r.players[side]);
    const pool=shuffle(teams[side].memberIds.filter(id=>!fixed.includes(id)));
    open.forEach((r,i)=>r.players[side]=pool[i]);
  }
}
export function result({legs:[a,b]}){
  if(!a||!b)return null;
  if(!a.hit&&!b.hit)return [0,0];
  if(a.hit!==b.hit)return a.hit?[1,0]:[0,1];
  return a.cs===b.cs?[.5,.5]:a.cs<b.cs?[1,0]:[0,1];
}
export function totals(q){
  const points=[0,0],times=[0,0];
  let done=0;
  for(const r of q.rounds.slice(0,6)){
    const add=result(r);
    if(!add)continue;
    done++;
    for(const side of [0,1]){
      points[side]+=add[side];
      times[side]+=r.legs[side].cs;
    }
  }
  const summary={points,times,done,winner:null,reason:''};
  if(done<6)return summary;
  if(points[0]!==points[1])return {...summary,winner:points[0]>points[1]?0:1,reason:'正賽積分'};
  if(times[0]!==times[1])return {...summary,winner:times[0]<times[1]?0:1,reason:'累積耗時'};
  for(const r of q.rounds.slice(6)){
    const add=result(r);
    if(add&&add[0]!==add[1])return {...summary,winner:add[0]>add[1]?0:1,reason:'驟死加賽'};
  }
  return summary;
}
export function arenaReady(s){
  const q=s.arena;
  if(!q||q.phase!=='mix'||!['done','skip'].includes(q.penalty))return false;
  const {winner,points}=totals(q);
  if(winner===null||q.rounds.length!==q.index+1)return false;
  for(const side of [0,1]){
    const assigned=q.rounds.slice(0,6).map(r=>r.players[side]);
    if(new Set(assigned).size!==6||s.teams[side].rawScore!==points[side])return false;
  }
  if(new Set(q.pairs).size!==6||q.pairs.length!==6||q.pairs.some(id=>!s.teams[1-winner].memberIds.includes(id)))return false;
  return q.rounds.every((r,i)=>r.first===(q.first+i)%2&&r.legs.every((v,t)=>
    v&&s.teams[t].memberIds.includes(r.players[t])&&Number.isInteger(v.cs)&&v.cs>=0&&
    (v.hit===true?v.cs<limit(i):v.hit===false&&v.cs===limit(i))));
}
export function arenaReport(s){
  const q=s.arena,stats=totals(q);
  return {...stats,first:q.first,rps:q.rps,rounds:q.rounds.map((r,i)=>({
    first:r.first,players:r.players,scores:i<6?result(r):null,
    legs:r.legs.map(({cs,hit})=>({cs,hit}))
  })),pairs:q.pairs.map((id,i)=>[s.teams[stats.winner].memberIds[i],id]),penalty:q.penalty};
}
