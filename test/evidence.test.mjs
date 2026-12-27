import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load, sha } from '../lib/knolo.mjs';
import { archive, sample } from '../lib/workflow.mjs';
import { openPinned, bindReceipt, readWholeHit } from '../lib/evidence.mjs';
import { readCard } from '../lib/cards.mjs';
import { checkCertificate } from '../lib/check.mjs';

const entries = sample();
const image = join(archive,'meter.v5');
const source = openPinned(image,load(join(archive,'pin.json')));
const receipts = entries.map(({key}) => load(join(archive,key+'.receipt.json')));
const reports = load(join(archive,'results.json'));

test('Five archived receipts verify, cite the right bytes and support all five certificates', () => {
  entries.forEach((entry,i) => {
    const row = reports[entry.key];
    const receiptFile = join(archive,entry.key+'.receipt.json');
    const {input,result} = bindReceipt(source,entry,receipts[i]);
    assert.deepEqual(result,row.outputs.verify);
    assert.deepEqual(row.outputs.cite.pack,receipts[i].pack);
    assert.equal(row.outputs.cite.bundleSha256,'sha256-'+sha(readFileSync(receiptFile)));
    assert.ok(checkCertificate(input,row.answer));
  });
});

test('Twenty verified, wrong-question receipt pairings fail at the application boundary', () => {
  let mismatches = 0;
  entries.forEach((entry,i) => {
    receipts.forEach((bundle,j) => {
      if (i===j) return;
      assert.throws(() => bindReceipt(source,entry,bundle), /different question/);
      mismatches++;
    });
  });
  assert.equal(mismatches,20);
});

test('A different limit, wrong state root, or changed answer is refused', () => {
  const entry = structuredClone(entries[0]);
  entry.input.target.limit = 22;
  assert.throws(() => bindReceipt(source,entry,receipts[0]),/report or policy/);
  assert.throws(() => openPinned(image,{...source.pin,stateRoot:'stale'}));
  assert.throws(() => checkCertificate(entries[0].input,reports.over.answer));
});

test('A search receipt alone does not contain the final meter row', () => {
  const {bytes} = bindReceipt(source,entries[0],receipts[0]);
  const {end} = receipts[0].receipt.returned[0];
  assert.equal(end,1600);
  assert.equal(bytes.length,1663);
  const excerpt = Buffer.from(bytes.subarray(0,end)).toString('utf8');
  assert.equal(excerpt.includes('"id":"QUEUE"'), false);
  assert.throws(() => readCard(entries[0],excerpt));
  assert.ok(Buffer.from(bytes).toString().includes('"id":"QUEUE"'));
});

function readerFixture() {
  const bytes = Buffer.from('counter 计量 report');
  const identity = {imageId:'meter',stateRoot:'root',objectId:'row',kind:'chunk'};
  const hit = {...identity,start:0,end:8,excerpt:'counter '};
  const call = async (name,args) => {
    assert.equal(name,'knolo_get');
    const start=args.start;
    const end=start===0 ? 8 : start===8 ? 14 : bytes.length;
    return {...identity,start,end,content:bytes.subarray(start,end).toString()};
  };
  return {bytes,hit,call};
}

test('Byte pagination reads multibyte text at valid boundaries', async () => {
  const {bytes,hit,call} = readerFixture();
  const out = await readWholeHit(call,hit,bytes);
  assert.equal(out.text,bytes.toString());
  assert.deepEqual(out.ranges,[[0,8],[8,14],[14,bytes.length]]);
});

test('A changed page, stalled cursor, wrong object, or gap never yields an answer', async () => {
  const {bytes,hit,call} = readerFixture();
  for (const change of [
    {end:8}, {objectId:'other'}, {stateRoot:'stale'}, {start:9},
    {imageId:'other'}, {content:'变更'}, {end:999}, {kind:'memory'},
  ]) {
    await assert.rejects(readWholeHit(async (name,args) => {
      const got = await call(name,args);
      return args.start===8 ? {...got,...change} : got;
    },hit,bytes));
  }
  await assert.rejects(readWholeHit(call,{...hit,excerpt:'changed '},bytes));
});
