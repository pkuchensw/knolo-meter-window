import { requireThat, validate } from './model.mjs';

// Write P[i] for the count before slot i. An edge u -> v of weight w
// represents P[v] <= P[u] + w. No assumption about uniform event rates.
function edgesFor(doc) {
  const edges = [];
  for (const r of doc.rows) {
    edges.push({u:r.from, v:r.to, w:r.max, id:r.id + ':max'});
    edges.push({u:r.to, v:r.from, w:-r.min, id:r.id + ':min'});
  }
  for (let i=0; i<doc.slots; i++) edges.push({u:i+1, v:i, w:0, id:'slot:' + i});
  return edges;
}

// With no source, zero at every vertex acts like a virtual super-source.
function relax(n, edges, source) {
  const dist = Array(n).fill(source === undefined ? 0 : Infinity);
  if (source !== undefined) dist[source] = 0;
  const pred = Array(n).fill(null);
  let last;
  for (let round = 0; round < n; round++) {
    last = -1;
    for (const e of edges) {
      const next = dist[e.u] + e.w;
      if (dist[e.v] <= next) continue;
      dist[e.v] = next;
      pred[e.v] = e;
      last = e.v;
    }
    if (last === -1) return {dist,pred};
  }
  // On the nth improving pass, walking n predecessors reaches a negative cycle.
  for (let i=0; i<n; i++) last = pred[last].u;
  const cycle = [];
  let at = last;
  do {
    const step = pred[at];
    cycle.push(step.id);
    at = step.u;
  } while (at !== last);
  return {cycle:cycle.reverse()};
}

function path(pred, u, v) {
  const steps = [];
  while (u !== v) {
    const edge = pred[v];
    requireThat(edge && steps.length < pred.length, 'Missing bound path');
    steps.push(edge.id);
    v = edge.u;
  }
  return steps.reverse();
}

function endpoint(n, edges, u, v, sign) {
  const {dist,pred} = relax(n, edges, u);
  if (!Number.isFinite(dist[v])) return null;
  const w = dist[v];
  // This reverse edge makes the shortest-path inequality an equality.
  const fixed = relax(n, [...edges, {u:v,v:u,w:-w,id:'fixed'}]);
  requireThat(!fixed.cycle, 'Internal error constructing endpoint witness');
  return {
    count: sign * w || 0,
    proof: path(pred, u, v),
    example: fixed.dist.slice(1).map((p,i) => p - fixed.dist[i]),
  };
}

// A neighboring read exactly completes a known interval. Choose the first
// enclosing row in the input. Other possible ways to resolve the gap may exist.
function followUp(doc, minimum, maximum) {
  const t = doc.target;
  for (const r of doc.rows) {
    if (r.min !== r.max) continue;
    const left = r.from === t.from-1 && r.to === t.to;
    const right = r.from === t.from && r.to === t.to+1;
    if (left || right) {
      return {
        row:r.id, slot:left ? r.from : t.to, subtractFrom:r.max,
        possible:[r.max - maximum.count, r.max - minimum.count],
        withinIfAtLeast:r.max - t.limit,
      };
    }
  }
  return null;
}

export function solve(doc) {
  validate(doc);
  const graph = edgesFor(doc);
  const n = doc.slots + 1;
  const scan = relax(n, graph);
  if (scan.cycle) return {status:'CONFLICT', cycle:scan.cycle};
  const {from,to,limit} = doc.target;
  const minimum = endpoint(n,graph,to,from,-1);
  let maximum = endpoint(n,graph,from,to,1);
  if (!maximum) {
    // Every finite row ceiling covers all its slots. Without any ceiling on
    // one target slot, adding to it preserves every observed interval.
    const free = Array.from({length:to-from}, (_,i) => i+from)
      .find(i => !doc.rows.some(r => r.from <= i && i < r.to));
    requireThat(free !== undefined, 'Missing ray for an unbounded maximum');
    maximum = { count:null, freeSlot:free };
  }
  const status = minimum.count > limit ? 'OVER'
    : maximum.count !== null && maximum.count <= limit ? 'WITHIN' : 'UNRESOLVED';
  const next = status === 'UNRESOLVED' && maximum.count !== null
    ? followUp(doc,minimum,maximum) : null;
  return {status, minimum, maximum, next};
}
