import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, stop } from 'esbuild-wasm';
import { root,load } from '../lib/knolo.mjs';
import { archive,sample } from '../lib/workflow.mjs';

const text = file => readFileSync(join(root,file),'utf8').replace(/\r\n/g,'\n');
const results = load(join(archive,'results.json'));
const data = {
  base:sample()[0].input,
  pin:load(join(archive,'pin.json')),
  image:readFileSync(join(archive,'meter.v5')).toString('base64'),
  cases:Object.fromEntries(Object.entries(results).map(([key,result]) => [key,{
    receipt:text('evidence/'+key+'.receipt.json'), outputs:result.outputs, answer:result.answer,
  }])),
};
try {
  const built = await build({
    absWorkingDir:root,entryPoints:['web/app.mjs'],bundle:true,platform:'browser',target:'es2022',
    format:'iife',charset:'utf8',minify:true,legalComments:'inline',write:false,metafile:true,
    banner:{js:'/*! Meter Window. Includes @knolo/core 6.2.4, Apache-2.0. Bundled and minified. See license in this file. */'},
  });
  for (const path of Object.keys(built.metafile.inputs)) {
    if (!/^(?:web|lib|node_modules\/@knolo\/core)\//.test(path.replace(/\\/g,'/'))) {
      throw new Error('Unexpected browser dependency ' + path);
    }
  }
  const html = text('web/template.html')
    .replace('/* STYLES */',()=>text('web/style.css'))
    .replace('@@LICENSE@@',()=>text('LICENSE').replaceAll('&','&amp;').replaceAll('<','&lt;'))
    .replace('@@DATA@@',()=>JSON.stringify(data).replaceAll('<','\\u003c'))
    .replace('/* BUNDLE */',()=>built.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'));
  const destination = join(root,'meter-window.html');
  if (process.argv[2] === '--check') {
    if (html !== readFileSync(destination,'utf8')) throw new Error('Run node bin/render.mjs to refresh the offline demo');
    console.log('Offline HTML reproduces from pinned sources.');
  } else {
    writeFileSync(destination,html);
    console.log('Built meter-window.html ('+Buffer.byteLength(html)+' bytes).');
  }
} finally { stop(); }
