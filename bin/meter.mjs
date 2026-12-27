import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { validate, requireThat as check } from '../lib/model.mjs';
import { solve } from '../lib/solve.mjs';
import { checkCertificate } from '../lib/check.mjs';
import { scenarios } from '../lib/examples.mjs';

const example = fileURLToPath(new URL('../data/release.json',import.meta.url));
function readReport(file) {
  const path = resolve(file);
  const st = statSync(path);
  check(st.isFile() && st.size <= 262144,'Use a plain JSON file of 256 KiB or less');
  return validate(JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,'')));
}

function brief(name,answer) {
  if (answer.status === 'CONFLICT') return name + '  CONFLICT  ' + answer.cycle.join('  ');
  return name + '  ' + answer.status + '  ' + answer.minimum.count + '..'
    + (answer.maximum.count ?? 'unbounded');
}

function demo() {
  for (const {key,input} of scenarios(readReport(example))) {
    const answer = solve(input);
    checkCertificate(input,answer);
    console.log(brief(key.padEnd(9),answer));
    if (key === 'window') {
      console.log('  Low history   ' + answer.minimum.example.join(' '));
      console.log('  High history  ' + answer.maximum.example.join(' '));
      console.log('  Read 14:05–14:10 UTC. Subtract it from the 26 calls in ROLL2.');
    }
  }
  console.log('Arithmetic checked locally. Run npm run verify for the archived Knolo receipts.');
}

async function main([verb,file,...rest]) {
  const usage = 'Usage: node bin/meter.mjs demo | verify | replay | solve REPORT.json | local REPORT.json';
  check(rest.length===0 && (['local','solve'].includes(verb) ? !!file : !file),usage);
  if (verb === 'demo') return demo();
  if (verb === 'solve') {
    const input = readReport(file);
    const answer = solve(input);
    checkCertificate(input,answer);
    return console.log(JSON.stringify(answer,null,2));
  }
  if (verb === 'local') {
    const input = readReport(file);
    const {localReport} = await import('../lib/workflow.mjs');
    return console.log(JSON.stringify(await localReport(input),null,2));
  }
  if (verb === 'verify') {
    const {verifyArchived} = await import('../lib/workflow.mjs');
    const {pin,answers} = await verifyArchived();
    for (const [key,answer] of Object.entries(answers)) console.log(brief(key,answer));
    return console.log('Archived receipts and independently checked decisions match', pin);
  }
  if (verb === 'replay') {
    const {replay} = await import('../lib/workflow.mjs');
    const fresh = await replay();
    for (const [key,t] of Object.entries(fresh.cases)) {
      console.log(brief(key,t.answer),'| MCP ranges', JSON.stringify(t.ranges),'|', t.outputs.verify.receiptId);
    }
    return console.log('Rebuilt identical V5 bytes and checked fresh records',fresh.pin);
  }
  throw new Error(usage);
}

try { await main(process.argv.slice(2)); }
catch (error) {
  console.error('Meter Window: ' + error.message);
  process.exitCode = 1;
}
