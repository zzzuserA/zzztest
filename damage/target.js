// A rotation repeats the entered actions in order. This is an expected-damage estimate.
export function targetProgress(report,hp){
  if(!Number.isFinite(hp)||hp<=0)return null;
  const rows=report.rows;
  if(rows.some(row=>row.each===null)||!Number.isFinite(report.total)||report.total<=0)
    return {hp,rotations:null};
  const rotations=Math.ceil(hp/report.total);
  const remaining=Math.max(0,hp-(rotations-1)*report.total);
  let cumulative=0;
  const actionIndex=rows.findIndex(row=>{
    cumulative+=row.total;
    return cumulative+1e-9>=remaining;
  })+1;
  return {hp,rotations,remaining,actionIndex,progress:Math.min(100,100*report.total/hp)};
}
