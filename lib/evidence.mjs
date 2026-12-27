import { openKnowledgeImageV5, verifyKnowledgeImageV5 } from '@knolo/core';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { readCard } from './cards.mjs';
import { bindReceipt } from './bind.mjs';
export { bindReceipt } from './bind.mjs';
import { requireThat as check } from './model.mjs';
import { sha } from './knolo.mjs';

// A pin is only meaningful relative to a copy obtained independently.
export function openPinned(image,pin) {
  const bytes = readFileSync(image);
  const checked = verifyKnowledgeImageV5(bytes);
  check(checked.valid && sha(bytes) === pin.sha256 && checked.stateRoot === pin.stateRoot,
    'Knowledge Image does not match the requested pin');
  const store = openKnowledgeImageV5(bytes);
  return {bytes,store,pin};
}

// Reusable for a local pinned V5 chunk. Request pages until all authorized
// bytes are accounted for. Never infer completeness from a short final page.
export async function readWholeHit(call, hit, objectBytes) {
  const {imageId,objectId,stateRoot} = hit;
  const expected = Buffer.from(objectBytes);
  check(hit.start === 0 && Number.isInteger(hit.end) && hit.end > 0
    && hit.end <= expected.length && Buffer.from(hit.excerpt,'utf8').equals(expected.subarray(0,hit.end)),
    'Search excerpt differs from its pinned byte range');
  let offset = 0;
  const parts = [], ranges = [];
  while (offset < expected.length) {
    const part = await call('knolo_get',{imageId,objectId,stateRoot,start:offset,end:expected.length});
    check(part.imageId === imageId && part.objectId === objectId && part.stateRoot === stateRoot
      && part.kind === 'chunk', 'Page belongs to a different object or image');
    check(part.start === offset && Number.isInteger(part.end)
      && part.end > offset && part.end <= expected.length, 'Unexpected byte range in MCP page');
    check(typeof part.content === 'string' && Buffer.from(part.content).equals(expected.subarray(offset,part.end)),
      'MCP returned different object bytes');
    ranges.push([offset,part.end]);
    parts.push(part.content);
    offset = part.end;
  }
  return {text:parts.join(''),ranges};
}

export async function bindLive(call, source, entry, bundle, hit) {
  const bound = bindReceipt(source,entry,bundle);
  const r = bundle.receipt;
  check(hit.receiptId === r.receiptId && hit.imageId === r.imageId && hit.objectId === bound.obj.id
    && hit.stateRoot === source.pin.stateRoot && hit.kind === 'chunk' && hit.end === r.returned[0].end
    && hit.match === 'all' && hit.planRoot === r.queryResult.planRoot && hit.resultRoot === r.queryResult.resultRoot,
    'MCP search and receipt disagree');
  const {text,ranges} = await readWholeHit(call,hit,bound.bytes);
  const input = readCard(entry,text);
  check(isDeepStrictEqual(input,bound.input), 'Input differs from the card');
  return {input, ranges};
}
