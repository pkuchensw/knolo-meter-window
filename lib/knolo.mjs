import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { card, searchTerm } from './cards.mjs';
import { requireThat as check } from './model.mjs';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const binary = (pkg, name) => join(root,'node_modules','@knolo',pkg,'bin',name+'.mjs');
const cli = binary('cli','knolo');
const box = binary('box','knolo-box');
const server = binary('mcp','knolo-mcp');

export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const load = file => JSON.parse(readFileSync(file,'utf8'));
export const save = (file,value) => writeFileSync(file,JSON.stringify(value,null,2) + '\n',{flag:'wx'});

function local(home) {
  const env = { HOME:home, USERPROFILE:home, GROK_HOME:join(home,'empty'), TMP:home, TEMP:home, TMPDIR:home };
  for (const key of ['SystemRoot','WINDIR','PATH','Path','LANG']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return {env,cwd:home,windowsHide:true};
}

export function command(home, args, script = cli) {
  const raw = execFileSync(process.execPath,[script,...args],
    {...local(home),encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']});
  return JSON.parse(raw);
}

export function build(home, entries) {
  const input = join(home,'meter');
  const output = join(home,'build');
  const empty = {roots:[]};
  mkdirSync(input);
  for (const entry of entries) {
    check(/^[a-z]+$/.test(entry.key), 'Invalid card name');
    writeFileSync(join(input,entry.key + '.txt'),card(entry),{flag:'wx'});
  }
  const config = join(home,'box.json');
  save(config,{output, grokHome:home, agents:['box'],agentId:'box',autoRebuild:false,
    scopes:{files:{roots:[input]},skills:empty,memory:empty,transcripts:empty}});
  command(home,['build','--config',config],box);
  const record = load(join(output,'pins.json'));
  check(record.skipped.length === 0 && Object.keys(record.scopes).join() === 'files',
    'Box skipped an input or read an unexpected scope');
  const exported = join(home,'export');
  mkdirSync(exported);
  const report = command(home,['export','--config',config,'--scope','files',
    '--out',exported,'--license','Apache-2.0'],box);
  check(report.ok, 'Box export failed');
  const image = join(exported,'files.v5');
  const {sha256,stateRoot} = record.scopes.files;
  check(sha(readFileSync(image)) === sha256, 'Exported bytes differ from the pin');
  return {image,pin:{sha256,stateRoot},policy:load(join(output,'policy.json'))};
}

export function mount(home,image,pin,policy) {
  const auditDir = join(home,'audit');
  mkdirSync(auditDir);
  const policyPath = join(home,'policy.json');
  save(policyPath,policy);
  const config = join(home,'reader.json');
  save(config,{agentId:'meter',auditDir,mounts:[{
    id:'meter',path:image,...pin,policyPath,agents:['meter'],principal:'box:reader',
  }]});
  return config;
}

// One stdio session, no shell, no terminal prompts, no network transport.
export async function withServer(home,config,work) {
  const proc = spawn(process.execPath,[server,'--config',config],
    {...local(home),stdio:['pipe','pipe','pipe']});
  const stream = createInterface({input:proc.stdout,crlfDelay:Infinity});
  const pending = new Map();
  let seq = 0, log = '', stopped;
  function fail(error) {
    stopped = error;
    for (const handler of pending.values()) handler.reject(error);
    pending.clear();
  }
  proc.on('error',fail);
  proc.stdin.on('error',fail);
  proc.stderr.on('data',line => { log = (log + line).slice(-1500); });
  const closed = new Promise(resolve => proc.once('close', code => {
    fail(new Error('Knolo MCP stopped (' + code + '): ' + log));
    resolve();
  }));
  stream.on('line',line => {
    try {
      const msg = JSON.parse(line);
      if (!Object.hasOwn(msg,'id')) return;
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.error) entry.reject(new Error(msg.error.message));
      else entry.resolve(msg.result);
    } catch (error) { fail(error); }
  });
  async function rpc(method,params) {
    if (stopped) throw stopped;
    const id = ++seq;
    let timer;
    try {
      return await new Promise((resolve,reject) => {
        timer = setTimeout(() => reject(new Error('MCP timeout in ' + method)),15000);
        pending.set(id,{resolve,reject});
        proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
      });
    } finally {
      clearTimeout(timer);
      pending.delete(id);
    }
  }
  try {
    await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},
      clientInfo:{name:'meter-window',version:'1.0.0'}});
    proc.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    return await work(async (name,args) => {
      const out = await rpc('tools/call',{name,arguments:args});
      check(!out.isError && out.structuredContent, out.content?.[0]?.text || 'No tool result');
      return out.structuredContent;
    });
  } finally {
    proc.stdin.end();
    const timer = setTimeout(() => proc.kill(),2000);
    await closed;
    clearTimeout(timer);
    stream.close();
  }
}

export function lookup(call, entry) {
  return call('knolo_search',{query:searchTerm(entry),imageIds:['meter'],limit:2});
}
