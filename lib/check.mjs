// The certificate checker does not call the optimizer. Every inference reduces
// to interval sums, a telescoping chain of observed inequalities, or a free slot.
import { fields, integer, requireThat as check, total, validate } from './model.mjs';

export function expandStep(doc, key) {
  check(typeof key === 'string' && key.length <= 24, 'Invalid proof reference');
  const [id, side, ...extra] = key.split(':');
  check(extra.length === 0, 'Invalid edge label');
  if (id === 'slot') {
    const i = Number(side);
    integer(i, 0, doc.slots - 1, 'slot');
    check(String(i) === side, 'Non-canonical slot');
    return {id:key, from:i+1, to:i, add:0};
  }
  const row = doc.rows.find(r => r.id === id);
  check(row && (side === 'max' || side === 'min'), 'Reading not found for ' + key);
  return side === 'max'
    ? {id:key, from:row.from, to:row.to, add:row.max}
    : {id:key, from:row.to, to:row.from, add:-row.min};
}

function chain(doc, proof) {
  check(Array.isArray(proof) && proof.length > 0 && proof.length <= doc.slots + 1,
    'Invalid proof length');
  const steps = proof.map(key => expandStep(doc,key));
  for (let i=1; i<steps.length; i++) {
    check(steps[i-1].to === steps[i].from, 'Disconnected proof path');
  }
  return {
    from:steps[0].from, to:steps.at(-1).to,
    add:steps.reduce((s,x) => s + x.add, 0),
  };
}

function bound(doc, endpoint, minimum) {
  fields(endpoint, ['count','proof','example'], 'Endpoint');
  const t = doc.target;
  const {example,proof,count} = endpoint;
  const path = chain(doc,proof);
  check(path.from === (minimum ? t.to : t.from)
    && path.to === (minimum ? t.from : t.to), 'Proof has the wrong endpoints');
  check(path.add === (minimum ? -count : count), 'The inequality does not prove this bound');
  check(Array.isArray(example) && example.length === doc.slots, 'Missing history');
  for (const x of example) integer(x,0,100_000_000_000,'Slot count');
  for (const row of doc.rows) {
    const x = total(example,row);
    check(x >= row.min && x <= row.max, 'History fails reading ' + row.id);
  }
  check(total(example,t) === count, 'History does not reach the bound');
}

export function checkCertificate(doc, answer) {
  validate(doc);
  if (answer?.status === 'CONFLICT') {
    fields(answer, ['status','cycle'], 'Conflict');
    const cycle = chain(doc, answer.cycle);
    check(cycle.from === cycle.to && cycle.add < 0, 'Cycle does not prove a conflict');
    return true;
  }
  fields(answer, ['status','minimum','maximum','next'], 'Decision');
  const {minimum,maximum,status,next} = answer;
  bound(doc,minimum,true);
  const t = doc.target;
  if (maximum?.count === null) {
    fields(maximum, ['count','freeSlot'], 'Unbounded');
    integer(maximum.freeSlot,t.from,t.to-1,'Free slot');
    check(doc.rows.every(r => maximum.freeSlot < r.from || maximum.freeSlot >= r.to),
      'Proposed free slot is covered');
  } else {
    bound(doc,maximum,false);
    check(minimum.count <= maximum.count, 'Reversed bounds');
  }
  const top = maximum.count ?? Infinity;
  const expected = top <= t.limit ? 'WITHIN' : minimum.count > t.limit ? 'OVER' : 'UNRESOLVED';
  check(status === expected, 'Decision is unsupported');
  if (next !== null) {
    fields(next, ['row','slot','subtractFrom','possible','withinIfAtLeast'], 'Next read');
    const r = doc.rows.find(r => r.id === next.row);
    check(status === 'UNRESOLVED' && r && r.max === r.min
      && r.max === next.subtractFrom && Number.isFinite(top), 'Invalid enclosing total');
    check((next.slot === t.from-1 && r.from === next.slot && r.to === t.to)
      || (next.slot === t.to && r.from === t.from && r.to === next.slot+1),
    'Neighbor does not complete the interval');
    check(Array.isArray(next.possible) && next.possible.length === 2
      && next.possible[0] === r.max - top && next.possible[1] === r.max - minimum.count
      && next.withinIfAtLeast === r.max - t.limit, 'Unsupported next-read advice');
  }
  return true;
}
