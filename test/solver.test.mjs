import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkCertificate } from '../lib/check.mjs';
import { solve } from '../lib/solve.mjs';
import { scenarios } from '../lib/examples.mjs';
import { validate, timestamp } from '../lib/model.mjs';

const base = JSON.parse(readFileSync(new URL('../data/release.json', import.meta.url)));
const expected = [
  ['UNRESOLVED',20,22], ['WITHIN',20,20], ['OVER',21,21],
  ['CONFLICT',undefined,undefined], ['UNRESOLVED',12,null],
];
const entries = scenarios(base);
function run(doc) {
  const answer = solve(doc);
  assert.ok(checkCertificate(doc,answer));
  return answer;
}

for (const [index,entry] of entries.entries()) {
  test('Decision and proof for ' + entry.key, () => {
    const a = run(entry.input);
    assert.deepEqual([a.status,a.minimum?.count,a.maximum?.count],expected[index]);
  });
}

test('Query the neighboring slot before guessing at a rate', () => {
  const a = run(base);
  assert.deepEqual(a.minimum.example,[3,6,12,8,4,8]);
  assert.deepEqual(a.maximum.example,[5,4,12,10,2,8]);
  assert.deepEqual(a.next,{row:'ROLL2',slot:1,subtractFrom:26,possible:[4,6],withinIfAtLeast:6});
  for (const v of [4,5,6]) {
    const b = run({...base,rows:[...base.rows,{id:'X',from:1,to:2,min:v,max:v}]});
    assert.equal(b.minimum.count,26-v);
    assert.equal(b.maximum.count,26-v);
    assert.equal(b.status,v===6 ? 'WITHIN' : 'OVER');
  }
});

test('Strict limit, zero counts, missing coverage and an unbounded excess', () => {
  const noData = {...base,rows:[]};
  const free = run(noData);
  assert.equal(free.minimum.count,0);
  assert.equal(free.maximum.count,null);
  const limited = {...base,rows:[{id:'F',from:2,to:3,min:21,max:21}]};
  const a = run(limited);
  assert.equal(a.status,'OVER');
  assert.equal(a.maximum.count,null);
  const zero = run({...base, target:{...base.target,limit:0}, rows:[{id:'F',from:2,to:4,min:0,max:0}]});
  assert.equal(zero.status,'WITHIN');
  assert.ok(Object.is(zero.minimum.count,0));
});

test('A contradiction outside the target prevents a partial verdict', () => {
  const rows = [{id:'A',from:0,to:2,min:2,max:2},{id:'B',from:1,to:2,min:3,max:4}];
  const a = run({...base,rows:[...rows,{id:'C',from:2,to:4,min:10,max:10}]});
  assert.equal(a.status,'CONFLICT');
  assert.ok(a.cycle.includes('slot:0'));
});

test('Report order does not affect either bound', () => {
  const a = run({...base,rows:[...base.rows].reverse()});
  assert.deepEqual([a.minimum.count,a.maximum.count],[20,22]);
  assert.equal(a.next.row,'ROLL3');
});

test('Reject invalid inputs before interpretation', () => {
  const bad = [
    d => { d.target.to = d.target.from; }, d => { d.rows[0].min = -1; },
    d => { d.target.limit = '20'; }, d => { d.rows[1].id = d.rows[0].id; },
    d => { d.rows[0].max = 21.1; }, d => { d.rows[0].max = Infinity; },
    d => { d.rows[0].max = 20; }, d => { d.metric = 'two metrics'; },
    d => { d.extra = 'data'; }, d => { d.rows[0].from = null; },
    d => { d.start = '2026-02-30T00:00Z'; }, d => { d.start = '2026-01-01T10:30+08:00'; },
    d => { d.start = '9999-12-31T23:59Z'; },
    d => { d.rows[0].max = 1_000_000_001; }, d => { d.slots = 97; },
    d => { d.rows = Array(257).fill(d.rows[0]); }, d => { d.rows[0].id = 'lower'; },
  ];
  for (const mutate of bad) {
    const doc = structuredClone(base);
    mutate(doc);
    assert.throws(() => validate(doc));
  }
  assert.equal(timestamp({...base,start:'2026-12-31T23:55Z'},2),'2027-01-01T00:05Z');
});

test('Maximum input size and large valid integer sums', () => {
  const rows = Array.from({length:256},(_,i) => ({
    id:'S'+i,from:i%96,to:i%96+1,min:1_000_000_000,max:1_000_000_000,
  }));
  const doc = {...base, slots:96,target:{from:0,to:96,limit:1},rows};
  const a = run(doc);
  assert.equal(a.minimum.count,96_000_000_000);
  assert.equal(a.maximum.count,96_000_000_000);
  doc.rows[250].min = doc.rows[250].max = 0;
  assert.equal(run(doc).status,'CONFLICT');
});

test('Reject altered histories, verdicts, proof paths, follow-up constraints and rays', () => {
  for (const mutate of [
    a => { a.minimum.count = 19; },
    a => { a.minimum.example[3] = 9; },
    a => { a.status = 'OVER'; },
    a => { a.maximum.proof.pop(); },
    a => { a.maximum.proof.reverse(); },
    a => { a.maximum.proof[0] = 'FAKE:max'; },
    a => { a.next.withinIfAtLeast = 5; },
    a => { a.next.slot = 3; },
    a => { a.extra = 1; },
  ]) {
    const cert = solve(base);
    mutate(cert);
    assert.throws(() => checkCertificate(base,cert));
  }
  const conflict = entries[3].input, gap = entries[4].input;
  assert.throws(() => checkCertificate(conflict,{status:'CONFLICT',cycle:['READ:min','READ:max']}));
  const a = solve(gap);
  a.maximum.freeSlot = 2;
  assert.throws(() => checkCertificate(gap,a));
});

// Independent oracle. Four slots, 0..2 events each, all 81 histories.
// Readings [0,2), [1,4), [1,3) range over 5 x 7 x 5 possible totals.
test('15,750 exhaustive exact-counter decisions against all feasible histories', () => {
  const histories = [];
  for (let a=0;a<=2;a++) for (let b=0;b<=2;b++)
    for (let c=0;c<=2;c++) for (let d=0;d<=2;d++) histories.push([a,b,c,d]);
  const ceilings = Array.from({length:4},(_,i)=>({id:'S'+i,from:i,to:i+1,min:0,max:2}));
  let cases = 0;
  for (let x=0;x<=4;x++) for (let y=0;y<=6;y++) for (let z=0;z<=4;z++) {
    const feasible = histories.filter(([a,b,c,d])=>a+b===x && b+c+d===y && b+c===z);
    const rows = [...ceilings, {id:'L',from:0,to:2,min:x,max:x},
      {id:'M',from:1,to:4,min:y,max:y},{id:'R',from:1,to:3,min:z,max:z}];
    for (let from=0;from<4;from++) for (let to=from+1;to<=4;to++) {
      const totals = feasible.map(h => h.slice(from,to).reduce((sum,n)=>sum+n,0));
      const lo = Math.min(...totals), hi = Math.max(...totals);
      for (let limit=0;limit<=8;limit++) {
        const a = run({...base,slots:4,target:{from,to,limit},rows});
        const status = !totals.length ? 'CONFLICT'
          : totals.every(n=>n>limit) ? 'OVER' : totals.some(n=>n>limit) ? 'UNRESOLVED' : 'WITHIN';
        assert.equal(a.status,status);
        if (feasible.length) {
          assert.equal(a.minimum.count,lo);
          assert.equal(a.maximum.count,hi);
        }
        cases++;
      }
    }
  }
  assert.equal(cases,15750);
});

test('2,000 deterministic interval reports checked against an independent enumeration', () => {
  let seed = 401;
  function draw(n) {
    seed = (Math.imul(1664525,seed) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * n);
  }
  const range = () => {const from=draw(4);return {from,to:from+1+draw(4-from)};};
  const histories = Array.from({length:256},(_,i) => [i&3,(i>>2)&3,(i>>4)&3,(i>>6)&3]);
  for (let i=0;i<2000;i++) {
    const rows = Array.from({length:4},(_,j)=>({id:'S'+j,from:j,to:j+1,min:0,max:3}));
    for (let j=0;j<5;j++) {
      const {from,to}=range(), min=draw((to-from)*3+1);
      rows.push({id:'R'+j,from,to,min,max:min+draw(7)});
    }
    const target = {...range(),limit:draw(12)};
    const cert = run({...base,slots:4,target,rows});
    const possible = [];
    for (const h of histories) {
      const add = r => { let v=0; for (let j=r.from;j<r.to;j++) v+=h[j]; return v; };
      if (rows.every(r => r.min<=add(r) && add(r)<=r.max)) possible.push(add(target));
    }
    if (!possible.length) assert.equal(cert.status,'CONFLICT');
    else assert.deepEqual([cert.minimum.count,cert.maximum.count],[Math.min(...possible),Math.max(...possible)]);
  }
});
