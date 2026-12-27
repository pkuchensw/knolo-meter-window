import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve,dirname,basename } from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import { root, load, sha, build, command, mount, withServer, lookup } from './knolo.mjs';
import { openPinned, bindReceipt, bindLive } from './evidence.mjs';
import { requireThat as check, validate } from './model.mjs';
import { scenarios } from './examples.mjs';
import { solve } from './solve.mjs';
import { checkCertificate } from './check.mjs';

export const sample = () => scenarios(load(join(root,'data','release.json')));
export const archive = join(root,'evidence');

export async function inScratch(run) {
  const parent = resolve(tmpdir());
  const home = mkdtempSync(join(parent,'meter-window-'));
  try { return await run(home); }
  finally {
    // Delete only the directory this invocation just created.
    if (dirname(home) === parent && /^meter-window-[A-Za-z0-9]{6}$/.test(basename(home))) {
      rmSync(home,{recursive:true,force:true,maxRetries:3,retryDelay:200});
    }
  }
}

function cliOutput(home, file, image) {
  const run = op => command(home,['receipt',op,file,'--pack',image]);
  const verify = run('verify'), cite = run('cite');
  check(verify.ok && verify.integrity === 'record-and-replay' && verify.decision === 'allow',
    'CLI did not verify the search');
  check(cite.bundleSha256 === 'sha256-' + sha(readFileSync(file))
    && cite.pack.stateRoot === verify.stateRoot && cite.pack.byteSha256 === verify.byteSha256,
  'CLI citation is not bound to this receipt and pack');
  return {verify,cite};
}

export async function live(home, entries) {
  const {image,pin,policy} = build(home,entries);
  const source = openPinned(image,pin);
  const config = mount(home,image,pin,policy);
  const cases = await withServer(home,config,async call => {
    const {results} = await call('knolo_verify',{imageId:'meter'});
    check(results.length === 1 && results[0].valid && results[0].stateRoot === pin.stateRoot
      && results[0].byteSha256 === pin.sha256, 'MCP rejected this Knowledge Image');
    const out = {};
    for (const entry of entries) {
      const {hits, receipts} = await lookup(call,entry);
      check(hits.length === 1 && receipts.length === 1 && hits[0].receiptId === receipts[0].receiptId,
        'Search must select one unambiguous case');
      const hit = hits[0];
      const file = join(home,entry.key + '.json');
      command(home,['receipt','export',hit.receiptId,'--redact','--config',config,'--out',file]);
      const bundle = load(file);
      const outputs = cliOutput(home,file,image);
      const {input,ranges} = await bindLive(call,source,entry,bundle,hit);
      const answer = solve(input);
      checkCertificate(input,answer);
      out[entry.key] = {bundle, outputs, ranges, answer};
    }
    return out;
  });
  return {pin, policy, image:readFileSync(image), cases};
}

export async function verifyArchived() {
  const entries = sample();
  return inScratch(async home => {
    const pin = load(join(archive,'pin.json'));
    const image = join(archive,'meter.v5');
    const source = openPinned(image,pin);
    const policy = load(join(archive,'policy.json'));
    const saved = load(join(archive,'results.json'));
    const answers = {};
    check(equal(Object.keys(saved),entries.map(e => e.key)), 'Wrong archived case set');
    for (const entry of entries) {
      const path = join(archive,entry.key + '.receipt.json');
      const bundle = load(path);
      check(equal(policy,bundle.policy),'Archived policy differs from the receipt policy');
      const result = saved[entry.key];
      const {input,bytes} = bindReceipt(source,entry,bundle);
      check(equal(result.outputs,cliOutput(home,path,image)), 'Archived CLI output differs for ' + entry.key);
      // Ranges document the original read. The receipt covers the search only.
      let offset = 0;
      for (const [start,end] of result.ranges) {
        check(start === offset && end > start && Number.isInteger(end), 'Invalid recorded ranges');
        offset = end;
      }
      check(offset === bytes.length, 'Incomplete archived page coverage');
      checkCertificate(input,result.answer);
      answers[entry.key] = result.answer;
    }
    return {pin,answers};
  });
}

export async function replay() {
  const current = await inScratch(home => live(home,sample()));
  check(equal(current.pin,load(join(archive,'pin.json')))
    && current.image.equals(readFileSync(join(archive,'meter.v5'))),
    'Fresh build differs from the archived image');
  const saved = load(join(archive,'results.json'));
  for (const [key,value] of Object.entries(current.cases)) {
    check(equal(value.answer,saved[key].answer) && equal(value.ranges,saved[key].ranges),
      'Fresh result differs for ' + key);
  }
  return current;
}

export async function localReport(input) {
  const entry = {key:'custom',token:'local metering check',name:'Local check',input:validate(input),
    story:'Apply the agreed limit to the supplied interval. Do not estimate missing observations.'};
  const run = await inScratch(home => live(home,[entry]));
  const {answer,outputs,ranges} = run.cases.custom;
  return {answer,outputs,ranges};
}
