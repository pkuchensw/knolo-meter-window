// Regenerate a standalone release in a NEW directory. Never overwrite a pin.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { inScratch,live,sample } from '../lib/workflow.mjs';
import { save } from '../lib/knolo.mjs';

if (process.argv.length !== 3) throw new Error('Usage: node bin/capture.mjs NEW_DIRECTORY');
const out = resolve(process.argv[2]);
mkdirSync(out);
const record = await inScratch(home => live(home,sample()));
writeFileSync(join(out,'meter.v5'),record.image,{flag:'wx'});
save(join(out,'pin.json'),record.pin);
save(join(out,'policy.json'),record.policy);
const results = {};
for (const [name,{bundle,...report}] of Object.entries(record.cases)) {
  save(join(out,name + '.receipt.json'),bundle);
  results[name] = report;
}
save(join(out,'results.json'),results);
console.log(JSON.stringify(record.pin,null,2));
