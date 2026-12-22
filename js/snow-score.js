// Scores are always derived from the answer matrix. A replay never charges twice.
export function ranking(q,final=true){
  const rows=q.ids.map(id=>{
    const hits=q.rows.reduce((n,row)=>n+Number(row?.includes(id)||false),0);
    const own=q.key.indexOf(id);
    const missed=own>=0&&!q.rows[own]?.includes(id);
    const base=2*hits-15;
    return {id,hits,own,missed,base,score:base-(final&&missed?10:0)};
  }).sort((a,b)=>b.score-a.score);
  rows.forEach((r,i)=>r.rank=i&&r.score===rows[i-1].score?rows[i-1].rank:i+1);
  return rows;
}
export function targets(q){
  const rows=ranking(q);
  return rows.filter(r=>r.score<=rows.at(-3).score).reverse().map(r=>r.id);
}
export function eligible(q,index){
  const rows=ranking(q);
  return rows.filter(r=>r.score===rows[index].score).map(r=>r.id);
}
export function assign(q){
  q.mix=targets(q).map((id,i)=>q.chefs.slice(i%3).concat(q.chefs.slice(0,i%3)).find(v=>v!==id));
}
export function complete(q){
  return q.rows.length===15&&q.rows.every(row=>Array.isArray(row)&&new Set(row).size===row.length&&row.every(id=>q.ids.includes(id)));
}
export function snowReady(s){
  const q=s.snow;
  if(!q||q.phase!=='mix'||!complete(q)||!['done','skip'].includes(q.penalty))return false;
  if(q.chefs.length!==3||new Set(q.chefs).size!==3||!q.chefs.every((id,i)=>eligible(q,i).includes(id)))return false;
  const losers=targets(q);
  return q.mix.length===losers.length&&losers.every((id,i)=>q.chefs.includes(q.mix[i])&&id!==q.mix[i])
    &&ranking(q).every(r=>s.soloScores[r.id]===r.score);
}
export function snowReport(s){
  const q=s.snow;
  return {version:q.version,rows:q.rows,key:q.key,ranking:ranking(q),chefs:q.chefs,penalty:q.penalty,
    pairs:targets(q).map((id,i)=>({id,chef:q.mix[i],followers:Object.keys(s.roles).filter(p=>s.roles[p]==='parasite'&&s.parasiteHosts[p]===id)}))};
}
