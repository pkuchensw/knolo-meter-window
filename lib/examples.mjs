// Every example shares the same counting convention. No real event logs.
export function scenarios(base) {
  const add = count => ({...base, rows:[...base.rows, {id:'READ',from:1,to:2,min:count,max:count}]});
  const gap = {...base,rows:base.rows.filter(r => r.to <= 3)};
  return [
    {key:'window', token:'overlapping rollout counters', name:'Rollout review', input:base,
      story:'Four overlapping counters, one archived total and an uncertain queue count survive. Did the rollout exceed the agreed number of searches?'},
    {key:'limit', token:'exactly at quota', name:'At the limit', input:add(6),
      story:'The earlier five-minute counter reads six. A count equal to the limit is allowed.'},
    {key:'over', token:'confirmed quota excess', name:'Over the limit', input:add(5),
      story:'A different archive gives five. Check the exact difference against the enclosing total.'},
    {key:'conflict', token:'conflicting interval reports', name:'Conflicting reports', input:add(8),
      story:'An imported reading disagrees with other archived counts. Find a set that cannot all be true before estimating anything.'},
    {key:'gap', token:'missing meter coverage', name:'Missing coverage', input:gap,
      story:'The last three rolling reports are unavailable. A missing counter supplies no finite ceiling.'},
  ];
}
