import { openKnowledgeImageV5, verifyKnowledgeImageV5 } from '@knolo/core';
import { bindReceipt } from '../lib/bind.mjs';
import { scenarios } from '../lib/examples.mjs';
import { solve } from '../lib/solve.mjs';
import { checkCertificate,expandStep } from '../lib/check.mjs';
import { timestamp,total,validate,requireThat as check } from '../lib/model.mjs';

const $ = id => document.getElementById(id);
const write = (id,value) => { $(id).textContent = value; };
const data = JSON.parse($('release').textContent);
const examples = scenarios(data.base), verified = {};
let chinese = false, selected = 'window', custom, current;
const t = (en,zh) => chinese ? zh : en;
const span = (doc,from,to) => {
  const a = timestamp(doc,from), b = timestamp(doc,to);
  return a.slice(0,10) === b.slice(0,10) ? a.slice(11,16) + '–' + b.slice(11,16)
    : a.slice(5,16).replace('T',' ') + ' – ' + b.slice(5,16).replace('T',' ');
};
const short = (doc,slot) => timestamp(doc,slot).slice(11,16);
const range = (lo,hi) => lo === hi ? String(lo) : lo + '–' + hi;
const label = state => ({
  WITHIN:t('Within limit','未超限'), OVER:t('Over limit','超出上限'),
  UNRESOLVED:t('Unresolved','证据不足'), CONFLICT:t('Conflict','读数冲突'),
})[state];
const badge = state => state === 'WITHIN' ? 'ok' : ['OVER','CONFLICT'].includes(state) ? 'stop' : '';

function chart(doc,answer) {
  const conflict = answer.status === 'CONFLICT';
  const legend = $('legend');
  legend.innerHTML = '';
  if (conflict) {
    write('chartTitle',t('These reports cannot all be true','这几条读数无法同时成立'));
    const terms = answer.cycle.map(id => expandStep(doc,id));
    const sum = terms.reduce((s,step)=>s+step.add,0);
    const equation = terms.map(({add},i)=> (add<0 ? '− ' : i ? '+ ' : '') + Math.abs(add)).join(' ');
    $('diagram').innerHTML = '<div class="conflictFigure"><small>' + terms.map(s=>s.id).join(' &nbsp;→&nbsp; ')
      + '</small><b>' + equation + ' = ' + sum + '</b><p>'
      + t('A closed path must total at least zero. Recheck the highlighted readings together.',
        '闭环的总权重不能为负。请一起复核下方高亮的读数。') + '</p></div>';
    return;
  }
  const lo = answer.minimum, hi = answer.maximum;
  const double = hi.count !== null && lo.count !== hi.count;
  write('chartTitle',double ? t('Two possible histories','两种可行记录')
    : hi.count === null ? t('One possible floor','达到下界的一组记录') : t('One feasible history','一组可行记录'));
  legend.innerHTML = '<span><i class="low"></i>' + (double ? t('Low','最低') : t('Total','合计')) + ' · ' + lo.count + '</span>'
    + (double ? '<span><i class="high"></i>' + t('High','最高') + ' · ' + hi.count + '</span>' : '');
  const max = Math.max(1,...lo.example,...(hi.example || []));
  const multiDay = timestamp(doc,0).slice(0,10) !== timestamp(doc,doc.slots).slice(0,10);
  const minSlot = Math.max(multiDay ? 95 : 40, (String(max).length * 7 + 5)*(double ? 2 : 1));
  const width = Math.max(260,$('diagram').clientWidth,doc.slots*minSlot+34);
  const small = width < 510;
  const height = small ? 203 : 244, bottom = height-30, axis=26;
  const step = (width-axis-8)/doc.slots;
  const x = i=>axis+step*i;
  const target = doc.target, bw=Math.min(27,step*(double ? 0.27 : 0.53));
  const ceil = Math.ceil(max/3)*3;
  const y = v => bottom - (bottom-48)*v/ceil;
  const text = (x,y,value,color,size=11,weight=500,pos='middle') =>
    '<text text-anchor="'+pos+'" x="'+x+'" y="'+y+'" fill="'+color
    +'" font-size="'+size+'" font-weight="'+weight+'">'+value+'</text>';
  const box = (x,y,w,h,color,r=0) => '<rect x="'+x+'" y="'+y+'" width="'+w
    +'" height="'+h+'" rx="'+r+'" fill="'+color+'"/>';
  const svg = [box(x(target.from)+2,1,step*(target.to-target.from)-4,bottom+1,'#f9f0d9',8)];
  svg.push(text((x(target.from)+x(target.to))/2,19,
    step*(target.to-target.from)<100 ? t('Focus','目标') : selected==='custom' ? t('Target window','目标时段') : t('Rollout window','目标时段'),
    '#805418',small ? 10 : 12,650));
  for (let level=0;level<=3;level++) {
    const count = level*ceil/3;
    svg.push(box(axis,y(count),width-axis-5,1,'#d9e2de'));
    if (ceil<1000) svg.push(text(axis-7,y(count)+4,count,'#627477',10,500,'end'));
  }
  const bar = (cx,count,color) => {
    const height = Math.max(1,bottom-y(count));
    svg.push(box(cx-bw/2,bottom-height,bw,height,color,Math.min(3,height/2)));
    svg.push(text(cx,bottom-height-6,count,color,count>=1e5 ? 8 : small ? 10 : 12,650));
  };
  for (let i=0;i<doc.slots;i++) {
    const mid = x(i+.5), delta = double ? Math.max((bw+4)/2,String(max).length*3.4+2) : 0;
    bar(mid-delta,lo.example[i],'#087763');
    if (double) bar(mid+delta,hi.example[i],'#3758a6');
    if (hi.freeSlot===i) svg.push(text(mid,75,'∞','#805418',24,700));
    svg.push(text(mid,bottom+21,multiDay ? timestamp(doc,i).slice(5,16).replace('T',' ') : short(doc,i),'#516668',small || multiDay ? 10 : 12));
  }
  const title = t('Counts by starting time in UTC','按 UTC 起始时间分组');
  $('diagram').innerHTML = '<svg role="img" aria-label="'+title+'" style="min-width:'+width
    +'px" viewBox="0 0 '+width+' '+height+'"><title>'+title+'</title>'+svg.join('')+'</svg>';
}

function readings(doc,a) {
  const conflict = a.status === 'CONFLICT', dual = !conflict && a.maximum.count !== null
    && a.minimum.count !== a.maximum.count;
  const marked = new Set(conflict ? a.cycle.map(s=>s.split(':')[0]) : ['READ']);
  write('readingTitle',t('Check the source totals','核对原始读数'));
  write('stat',conflict ? t('Review highlighted rows','复核标记行') : t('All readings reproduced','所有读数均可复现'));
  const html = ['<table><thead><tr><th>'+t('Report','来源')+'</th><th>'+t('Window · UTC','时段 · UTC')
    +'</th><th class="num">'+t('Reported','读数')+'</th>'];
  if (!conflict) html.push('<th class="num">'+(dual?t('Low','最低'):t('Check','复算'))+'</th>');
  if (dual) html.push('<th class="num">'+t('High','最高')+'</th>');
  html.push('</tr></thead><tbody>');
  for (const r of doc.rows) {
    html.push('<tr class="'+(marked.has(r.id) ? conflict?'issue':'focus' : '')+'"><td>'+r.id
      +'</td><td>'+span(doc,r.from,r.to)+'</td><td class="num">'+range(r.min,r.max)+'</td>');
    if (!conflict) html.push('<td class="num low">'+total(a.minimum.example,r)+'</td>');
    if (dual) html.push('<td class="num high">'+total(a.maximum.example,r)+'</td>');
    html.push('</tr>');
  }
  html.push('</tbody></table>');
  $('table').innerHTML = doc.rows.length ? html.join('') : '<p>'+t('No readings supplied.','没有提供读数。')+'</p>';
}

function follow(doc,a) {
  const isCustom = selected === 'custom';
  const goal = doc.target;
  write('step',isCustom ? t('Your data','你的数据') : t('Try one more reading','补一条记录试试'));
  if (isCustom) {
    const n = a.next;
    write('prompt',n ? t('Recheck ','复核 ') + span(doc,n.slot,n.slot+1) : t('Read the certificate','查看证明'));
    write('advice',n ? t('Subtract that exact count from ','从以下读数减去该时段的精确数量 ') + n.row
      + ' (' + n.subtractFrom + ').' : t('Inspect the observed bounds and download a checked decision.',
        '查看区间约束，并保存核验后的判定。'));
    write('outcome',n ? t('A reading of '+n.withinIfAtLeast+' or higher stays within the limit if feasible.',
      '若读数可行且不低于 '+n.withinIfAtLeast+'，则未超出上限。') : '');
  } else {
    write('prompt',t('How many calls at 14:05?','14:05 这一档有多少次调用？'));
    write('advice',t('ROLL2 counted 26 calls from 14:05 to 14:20. Subtract the first five minutes to isolate the rollout.',
      'ROLL2 记录了 14:05 至 14:20 的 26 次调用。减掉开头五分钟，就能得到发布期的次数。'));
    const messages = {
      window:t('Pick a reading. Six fits the limit. Five puts the rollout over it.','请选择读数。6 次刚好达标，5 次会让发布期超出上限。'),
      limit:t('26 − 6 = 20. The limit is inclusive.','26 − 6 = 20。等于上限仍然达标。'),
      over:t('26 − 5 = 21. The extra call is now certain.','26 − 5 = 21。现已确定超出 1 次。'),
      conflict:t('At least 3 earlier calls plus 8 would make 11. EARLY records just 9.',
        '最早一档至少 3 次，加上 8 次至少有 11 次，但 EARLY 记录的只有 9 次。'),
      gap:t('ROLL2 is unavailable. The last five minutes of the rollout have no upper bound.',
        'ROLL2 缺失。发布期的最后五分钟没有可用的上界。'),
    };
    write('outcome',messages[selected]);
  }
  $('buttons').innerHTML = '';
  if (!isCustom && selected !== 'gap') {
    for (const [number,key] of [[6,'limit'],[5,'over'],[8,'conflict']]) {
      const b = document.createElement('button');
      b.textContent = number + t(' calls',' 次'); b.dataset.scenario=key;
      b.setAttribute('aria-pressed',String(selected===key));
      b.onclick=()=>{ choose(key); document.querySelector('[data-scenario="'+key+'"]')?.focus({preventScroll:true}); };
      $('buttons').append(b);
    }
  }
  write('gap',selected === 'gap' ? t('Restore reports','还原读数') : t('Remove three reports','移除三条读数'));
  $('gap').hidden = isCustom;
  write('reset',t('Reset example','重置示例'));
  const explaining = {
    UNRESOLVED:() => a.maximum.count === null
      ? t('Slot '+a.maximum.freeSlot+' is uncovered. Extra calls there would change none of the readings.',
         '第 '+a.maximum.freeSlot+' 号时间段未被覆盖。增加其中的次数不会改变现有读数。')
      : t('Both histories match every reading. The lower one stays within '+goal.limit+' and the higher one exceeds it.',
        '两组记录都符合每条读数。较低的一组未超过 '+goal.limit+'，较高的一组则超出上限。'),
    CONFLICT:()=>t('No history can satisfy the full report. The highlighted set proves a conflict without assigning blame.',
      '不存在符合全部读数的记录。高亮的记录共同说明读数有冲突，无法直接判定哪一条有误。'),
    WITHIN:()=>t('Even the largest feasible count stays within the agreed limit of '+goal.limit+'.',
      '最大可行次数仍然不超过约定上限 '+goal.limit+'。'),
    OVER:()=>t('Even the smallest feasible count exceeds the limit by '+(a.minimum.count-goal.limit)+'.',
      '最小可行次数也比上限多 '+(a.minimum.count-goal.limit)+' 次。'),
  };
  write('explain',explaining[a.status]());
  $('explain').className = badge(a.status);
}

function record(doc,a) {
  write('evidenceTitle',t('Knolo evidence','Knolo 证据'));
  write('receiptSummary',t('Inspect the receipt','查看验证凭据'));
  write('mathSummary',t('Inspect the arithmetic','查看计算依据'));
  $('receiptDetails').hidden = selected === 'custom';
  $('check').className = selected === 'custom' ? 'custom' : '';
  if (selected === 'custom') {
    write('check',t('Local input','本地输入'));
    write('receipt',t('The browser checked the arithmetic only. This input has no Knolo receipt. No data was sent.',
      '网页只核验了计算。自定义数据没有 Knolo 凭据，未向外发送。'));
  } else {
    const {result,bytes,bundle,outputs} = verified[selected];
    const hit = bundle.receipt.returned[0], missing=bytes.length-hit.end;
    write('check',t('✓ Replayed locally','✓ 已在本机回放'));
    $('receipt').innerHTML = '<p>'+t('Search excerpt / full record','检索摘要 / 完整记录')+'</p><div class="counts">'
      + hit.end.toLocaleString('en-US') + ' / ' + bytes.length.toLocaleString('en-US') + t(' bytes',' 字节')
    + '</div><div class="meter"><i style="width:'+ (100*hit.end/bytes.length).toFixed(3) +'%"></i></div><p>'
      + (missing ? t('The search omitted the final '+missing+' bytes. The full pinned record supplies the missing data.',
        '检索摘要略去了最后 '+missing+' 字节。已从固定版本的完整记录中取回缺失数据。')
        : t('The full record fits inside the search excerpt.','检索摘要已包含整条记录。'))+'</p>';
    const body=$('receiptBody');
    body.replaceChildren();
    const note=(title,value)=>{
      const p=document.createElement('p');p.textContent=title;
      const c=document.createElement('code');c.textContent=value;body.append(p,c);
    };
    note(t('Query','查询'),bundle.receipt.query);
    if (missing) note(t('Bytes beyond the excerpt','摘要之后的内容'),new TextDecoder().decode(bytes.subarray(hit.end)));
    note(t('Receipt','凭据'),result.receiptId);
    note('SHA-256',result.byteSha256);
    note('stateRoot',result.stateRoot);
    note('bundleSha256',outputs.cite.bundleSha256);
    note(t('Archived verify and cite output','已保存的 verify 与 cite 输出'),JSON.stringify(outputs,null,2));
    const p = document.createElement('p');
    p.textContent=t('The receipt verifies a search against the included image. The original meter readings are assumptions.',
      '凭据验证了对内嵌知识包的检索。原始读数是输入假设。');body.append(p);
  }
  const proof=$('chains'); proof.replaceChildren();
  const intro=document.createElement('p');
  intro.textContent=t('P[i] counts calls before slot i. Add the lines so the middle terms cancel.',
    'P[i] 表示第 i 段之前的累计次数。各行相加后，中间项抵消。');
  proof.append(intro);
  const chain = (name,steps) => {
    const p=document.createElement('p');p.textContent=name;
    const pre=document.createElement('code');
    pre.textContent=steps.map(key=>{
      const s=expandStep(doc,key); return 'P['+s.to+'] − P['+s.from+'] ≤ '+s.add+'   '+key;
    }).join('\n'); proof.append(p,pre);
  };
  if (a.cycle) chain(t('Inconsistent cycle','矛盾闭环'),a.cycle);
  else {
    chain(t('Lower bound','下界')+' ≥ '+a.minimum.count,a.minimum.proof);
    if (a.maximum.proof) chain(t('Upper bound','上界')+' ≤ '+a.maximum.count,a.maximum.proof);
  }
}

function render() {
  const {doc,a}=current;
  const isCustom = selected==='custom';
  document.documentElement.lang=chinese?'zh-CN':'en';
  write('local',t('Offline','本地离线')); write('lang',t('中文','English'));
  write('save',t('Save JSON','保存 JSON')); write('edit',t('Use my data','自定义'));
  write('eyebrow', (isCustom ? t('Local report','本地报表') : t('Synthetic rollout','模拟发布'))+'  ·  '
    + doc.start.slice(0,10)+'  /  '+span(doc,doc.target.from,doc.target.to)+' UTC');
  write('question',isCustom ? doc.metric + t(' · Limit ',' · 上限 ')+doc.target.limit
    : t('Did the rollout exceed 20 searches?','发布期间的检索次数超过 20 次了吗？'));
  write('subtitle',t('Reconstruct '+doc.minutes+'-minute counts from overlapping reports. Each bar starts at the time shown.',
    '根据相互重叠的报表还原每 '+doc.minutes+' 分钟的次数。柱形图按各时段的起始时间标记。'));
  const values = a.cycle ? '∅' : (a.maximum.count===null ? '≥ '+a.minimum.count : range(a.minimum.count,a.maximum.count));
  $('result').innerHTML = '<strong>'+values+(a.cycle?'':' <small>'+(isCustom?t('events','次'):t('calls','次'))+'</small>')+'</strong>'
    +'<span class="pill '+badge(a.status)+'">'+label(a.status)+'</span>';
  chart(doc,a); readings(doc,a); follow(doc,a); record(doc,a);
  write('footer',t('Five searches replayed offline with Knolo Core 6.2.4. The arithmetic checker runs separately.',
    'Knolo Core 6.2.4 在本地回放了 5 次检索。计算过程另行独立核验。'));
  write('editHead',t('Check another report','核对其他报表'));
  write('editHelp',t('Paste JSON for one additive counter. Slots start at zero. Each interval includes “from” and excludes “to”. Keep private identifiers out of the report.',
    '粘贴同一可累加计数器的 JSON 数据。时间段从 0 开始，包含 from，不包含 to。请勿录入私人标识。'));
  write('apply',t('Check counts','核对读数'));write('sample',t('Load example','载入示例'));
}

function choose(key) {
  const doc=key==='custom' ? custom : verified[key].input;
  const a=solve(doc);
  checkCertificate(doc,a);
  selected=key; current={doc,a}; render();
}

$('lang').onclick=()=>{chinese=!chinese; render();};
$('gap').onclick=()=>choose(selected==='gap'?'window':'gap');
$('reset').onclick=()=>{ custom=undefined; $('payload').value=''; choose('window'); };
$('edit').onclick=()=>{
  $('payload').value=JSON.stringify(current.doc,null,2);write('err','');$('editor').showModal();
};
$('cancel').onclick=()=>$('editor').close();
$('sample').onclick=()=>{ $('payload').value=JSON.stringify(data.base,null,2);write('err',''); };
$('apply').onclick=()=>{
  try {
    const raw=$('payload').value;
    check(raw.length<=262144,'Report is too large');
    custom=validate(JSON.parse(raw));
    choose('custom'); $('editor').close();
  } catch (error) { write('err',t('Cannot check this report. ','无法核验该报表。')+error.message); }
};
$('about').onclick=()=>$('license').showModal();
$('closeLicense').onclick=()=>$('license').close();
$('save').onclick=()=>{
  const stored=verified[selected];
  const output={input:current.doc,answer:current.a,
    evidence:stored ? {pin:data.pin, ...stored.outputs,receipt:stored.bundle} : null};
  const url=URL.createObjectURL(new Blob([JSON.stringify(output,null,2)+'\n'],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='meter-'+selected+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
};
let timer;
addEventListener('resize',()=>{
  clearTimeout(timer);timer=setTimeout(()=>{if(current) chart(current.doc,current.a);},90);
});

async function hash(bytes) {
  const raw=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(raw)).map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function start() {
  const bytes=Uint8Array.from(atob(data.image),c=>c.charCodeAt(0));
  const img=verifyKnowledgeImageV5(bytes);
  check(img.valid && img.stateRoot===data.pin.stateRoot && await hash(bytes)===data.pin.sha256,'V5 pin mismatch');
  const source={bytes,store:openKnowledgeImageV5(bytes)};
  for (const entry of examples) {
    const item=data.cases[entry.key],bundle=JSON.parse(item.receipt);
    const result=bindReceipt(source,entry,bundle);
    check(await hash(new TextEncoder().encode(item.receipt))===item.outputs.cite.bundleSha256.slice(7)
      && item.outputs.cite.pack.stateRoot===img.stateRoot && item.outputs.cite.pack.byteSha256===data.pin.sha256,
    'Citation mismatch');
    check(JSON.stringify(result.result)===JSON.stringify(item.outputs.verify),'Replay differs from the archived result');
    checkCertificate(result.input,item.answer);
    check(JSON.stringify(solve(result.input))===JSON.stringify(item.answer),'Recomputed answer differs');
    verified[entry.key]={...result,outputs:item.outputs,bundle};
  }
  $('desk').hidden=false; $('loading').hidden=true;
  choose('window');
}
start().catch(err=>{
  $('desk').hidden=true; $('loading').hidden=false;
  write('loading','Verification stopped. '+err.message+' Use the original file in a modern browser with Web Crypto.');
});
