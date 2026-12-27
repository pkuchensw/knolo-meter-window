import { verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { readCard, searchTerm } from './cards.mjs';
import { requireThat as check } from './model.mjs';

// The receipt names the search object and byte range. It is not a transcript
// of later knolo_get calls. Re-read that object directly from the same image.
export function bindReceipt(source,entry,bundle) {
  const result = verifyKnoloReceiptBundleV1(bundle,source.bytes);
  check(result.ok && result.principal === 'box:reader' && result.decision === 'allow'
    && result.redactedCaller && result.integrity === 'record-and-replay',
    'Expected an authorized redacted query receipt');
  const r = bundle.receipt;
  check(r.imageId === 'meter' && r.query === searchTerm(entry),
    'Receipt belongs to a different question');
  check(r.match === 'all' && r.hitCount === 1 && r.returned.length === 1
    && r.queryResult.hits.length === 1 && r.authorization.allowedHits.length === 1,
    'Expected exactly one full search match');
  const selected = r.returned[0];
  const obj = source.store.getObject(selected.objectId);
  check(obj?.kind === 'chunk' && obj.meta.path === 'meter/' + entry.key + '.txt'
    && obj.meta.scope === 'files' && obj.id === r.queryResult.hits[0].objectId
    && obj.id === r.authorization.allowedHits[0].objectId, 'Incorrect object in receipt');
  const bytes = obj.bytes;
  check(selected.start === 0 && selected.end > 0 && selected.end <= bytes.length,
    'Search result has an unexpected byte range');
  const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const input = readCard(entry,text);
  return {result,obj,bytes,input};
}
