import {baseFields,mainFields,subFields,buffFields,kinds,custom,agent,action,calculate,stats,skillDamage,reactionDamage,damageDetails} from './engine.js?v=20261117-buff-ledger';

import {catalog,skillGroups,findAgent,effectiveLevel,attackRate,levelLabel,skillName} from './catalog.js';

import {attributes,weapons,weaponByName,weaponLevels,discSets,discLayouts,discSelection,gearLabels,attackAttribute,baseAttribute,
  equipmentStats,discReference,fourPieceConditions} from './equipment.js?v=20261117-buff-ledger';
import {coreBonuses} from './core-upgrades.js';
import {corePassiveValues} from './core-passives.js';
import {effectOptions,resolvedBuffs} from './effect-buffs.js';
import {maxSubRolls} from './optimizer.js';
import {luminizeRows,reactionRows,specialVoidflares,voidflareAttribute} from './reactions.js';

import {assetFor} from './visual-assets.js';
import {prepareSelects,focusSelect} from './ios-select.js';
import {targetProgress} from './target.js';
let allocationWorker=null;
let activeRow=-1;
const $ = id => document.getElementById(id);
const storageKey = 'zzz-damage-lab-v1';
const number = new Intl.NumberFormat('ja-JP',{maximumFractionDigits:0});
const decimal = new Intl.NumberFormat('ja-JP',{maximumFractionDigits:2});
const detailNumber = new Intl.NumberFormat('ja-JP',{maximumFractionDigits:6});
const fmt = n => number.format(n);
const dec = n => decimal.format(n);
const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slotNames = ['01','02','03'];
const palette = ['mint','blue','violet'];
const special = {yaoN:1,turbulence:2,yaoV:2};
const linkedAction = a => Object.hasOwn(special,a.kind);
let scenarios=[custom(),custom()];
let side=0;
let targetHp=0;
let slot=0;
let skillGroup='basic';
let previewLevel=0;
let reactionSource=0;
let voidflareChoices=[-1,-1,-1];
try {
  const data = JSON.parse(localStorage.getItem(storageKey));
  if(data?.scenarios?.length===2) {
    data.scenarios.forEach(calculate);
    scenarios=data.scenarios;
    side=data.side===1?1:0;
    targetHp=Number.isFinite(data.targetHp)?data.targetHp:(data.scenarios[side].enemy.hp??0);
  }
} catch {}
const current = () => scenarios[side];
function save() {
  try { localStorage.setItem(storageKey,JSON.stringify({scenarios,side,targetHp})); } catch {}
}
function validateDamageBackup(data){
  const record=zzzDataTransfer.isRecord;
  const number=value=>typeof value==='number'&&Number.isFinite(value);
  const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
  const numberMap=value=>record(value)&&Object.values(value).every(number);
  const optionalText=value=>value===undefined||typeof value==='string';
  const setSelection=value=>record(value)&&Object.hasOwn(discLayouts,value.mode)&&Array.isArray(value.names)&&
    value.names.length<=discLayouts[value.mode].length&&value.names.every(name=>name===null||typeof name==='string');
  const equipment=value=>value===undefined||(record(value)&&optionalText(value.weapon)&&
    (value.weaponLevel===undefined||weaponLevels.includes(value.weaponLevel))&&
    (value.refine===undefined||integer(value.refine,1,5))&&
    (value.discSelection===undefined||setSelection(value.discSelection))&&
    (value.discLayoutDrafts===undefined||(record(value.discLayoutDrafts)&&Object.entries(value.discLayoutDrafts)
      .every(([mode,names])=>setSelection({mode,names}))))&&
    (value.discs===undefined||(Array.isArray(value.discs)&&value.discs.length<=6&&value.discs.every(piece=>
      record(piece)&&optionalText(piece.set)&&typeof piece.main==='string'&&['S','A','B'].includes(piece.rank)&&integer(piece.level,0,15)))));
  const member=value=>record(value)&&typeof value.name==='string'&&optionalText(value.agentId)&&numberMap(value.base)&&numberMap(value.buffs)&&
    Array.isArray(value.main)&&value.main.length===mainFields.length&&value.main.every(number)&&
    Array.isArray(value.sub)&&value.sub.length<=subFields.length&&value.sub.every(number)&&
    (value.mindscape===undefined||integer(value.mindscape,0,6))&&
    (value.enabledEffects===undefined||(record(value.enabledEffects)&&Object.values(value.enabledEffects).every(v=>typeof v==='boolean')))&&
    (value.effectValues===undefined||numberMap(value.effectValues))&&
    (value.effectKeys===undefined||(record(value.effectKeys)&&Object.values(value.effectKeys).every(v=>typeof v==='string')))&&
    (value.subBudget===undefined||integer(value.subBudget,0,maxSubRolls))&&
    (value.levels===undefined||(record(value.levels)&&Object.entries(value.levels).every(([key,level])=>
      Object.hasOwn(skillGroups,key)&&integer(level,1,key==='core'?7:12))))&&equipment(value.equipment);
  const skill=value=>value===undefined||(record(value)&&typeof value.agentId==='string'&&typeof value.skillId==='string'&&
    (value.level===undefined||integer(value.level,0,16)));
  const reaction=value=>record(value)&&typeof value.agentId==='string'&&typeof value.id==='string'&&
    (value.voidflares===undefined?integer(value.source,0,2):Array.isArray(value.voidflares)&&value.voidflares.length>=1&&
      value.voidflares.length<=3&&value.voidflares.every(source=>[-3,-2,0,1,2].includes(source)));
  const actionRow=row=>record(row)&&integer(row.slot,0,2)&&typeof row.name==='string'&&Object.hasOwn(kinds,row.kind)&&
    number(row.amount)&&integer(row.count,0,10000)&&['normal','stun'].includes(row.phase)&&optionalText(row.attribute)&&
    skill(row.catalog)&&(row.reaction!==undefined||row.kind==='reaction'?reaction(row.reaction):true);
  if(!record(data)||!integer(data.side,0,1)||!Array.isArray(data.scenarios)||data.scenarios.length!==2)throw Error();
  if(data.targetHp!==undefined&&(!number(data.targetHp)||data.targetHp<0||data.targetHp>1000000000000))throw Error();
  for(const scenario of data.scenarios){
    if(!record(scenario)||!Array.isArray(scenario.agents)||scenario.agents.length!==3||!scenario.agents.every(member)||
      !record(scenario.enemy)||!['def','res','stun'].every(key=>number(scenario.enemy[key]))||
      (scenario.enemy.hp!==undefined&&(!number(scenario.enemy.hp)||scenario.enemy.hp<0))||
      (scenario.enemy.damageRes!==undefined&&!numberMap(scenario.enemy.damageRes))||
      !Array.isArray(scenario.actions)||!scenario.actions.every(actionRow))throw Error();
    const result=calculate(scenario);
    if(!number(result.total)||!result.members.every(stats=>['atk','hp','ap','am','sheer','def','res','crit'].every(key=>number(stats[key]))))throw Error();
  }
  return data;
}
function announce(text) { $('status').textContent=text; }
function numeric(value,key,config={}) {
  const {min=0,max=100000000000,step='any',label=''}=config;
  return `<input type="number" inputmode="decimal" step="${step}" min="${min}" max="${max}" value="${value??''}" data-key="${key}"${label?` aria-label="${label}"`:''}>`;
}
function field(label,value,key,config) { return `<label class="field"><span>${label}</span>${numeric(value,key,config)}</label>`; }
function option(value,text,selected) { return `<option value="${escape(value)}"${value===selected?' selected':''}>${escape(text)}</option>`; }
function itemImage(kind,key,extra='') {
  const src=assetFor(kind,key);
  return src?'<img class="item-image '+extra+'" src="'+src+'" alt="" loading="lazy" decoding="async">':'<span class="item-image placeholder '+extra+'" aria-hidden="true">＋</span>';
}
function pickerButton(kind,value,label,index='',suffix=''){
  return `<button type="button" class="visual-choice" data-picker="${kind}" data-pick-index="${index}">
    ${itemImage(kind,value)}<span><small>${label}</small><strong>${escape(suffix||'画像から選ぶ')}</strong></span><b aria-hidden="true">⌄</b>
  </button>`;
}
let pickerKind='agent', pickerIndex=0;
function pickerRows(){
  if(pickerKind==='agent')return catalog.map(x=>[x.id,x.name,[x.attribute,x.specialty,x.rarity].filter(Boolean).join(' · '),x.fullName]);
  if(pickerKind==='weapon')return weapons.map(w=>[w.name,w.name,w.rank+'級 · '+w.role,w.role]);
  return discSets.map(([name,key,value])=>[name,name,'2セット　'+(gearLabels[key]??(key.startsWith('element:')?key.slice(8)+'ダメージ %':''))+' +'+value]);
}
function renderPicker(){
  const e=editAgent().equipment;
  const selection=discSelection(e);
  const active=pickerKind==='agent'?findAgent(editAgent())?.id:pickerKind==='weapon'?e?.weapon:selection.names[pickerIndex];
  const reserved=pickerKind==='disc'?selection.names.filter((_,i)=>i!==pickerIndex):[];
  const query=$('picker-search').value.trim().normalize('NFKC').toLowerCase();
  const rows=pickerRows().filter(row=>row.join(' ').normalize('NFKC').toLowerCase().includes(query));
  const cards=items=>items.map(([id,name,meta])=>`
    <button type="button" class="pick-card" data-pick-value="${escape(id)}" aria-pressed="${id===active}" ${reserved.includes(id)?'disabled':''}>
      ${itemImage(pickerKind,id)}<strong>${escape(name)}</strong><small>${escape(reserved.includes(id)?'別枠で選択中':meta)}</small>
    </button>`).join('');
  const role=pickerKind==='weapon'?findAgent(editAgent())?.specialty:null;
  let content;
  if(role){
    const matching=rows.filter(row=>row[3]===role);
    const others=rows.filter(row=>row[3]!==role);
    content=(matching.length?`<h3 class="picker-section">${escape(role)}の音動機</h3>${cards(matching)}`:'')+
      (others.length?`<h3 class="picker-section">その他の特性</h3>${cards(others)}`:'');
  } else content=cards(rows);
  $('picker-grid').innerHTML=content||'<p class="hint">該当する項目がありません。</p>';
  $('picker-count').textContent=rows.length+'件';
}
function openPicker(button){
  pickerKind=button.dataset.picker;
  pickerIndex=Number(button.dataset.pickIndex||0);
  $('picker-title').textContent={agent:'エージェントを選ぶ',weapon:'音動機を選ぶ',disc:'ディスクセットを選ぶ'}[pickerKind];
  $('picker-clear').textContent=pickerKind==='agent'?'手入力のエージェントを使用':'選択を外す';
  $('picker-search').value='';
  renderPicker();
  $('picker-dialog').showModal();
  $('picker-search').focus();
}
function selectCatalogAgent(value){
  const info=catalog.find(entry=>entry.id===value);
  const prev=editAgent();
  if(info&&findAgent(prev)?.id!==value){
    const next=agent(info.name);
    next.agentId=info.id;
    next.base={...next.base,...Object.fromEntries(Object.entries(info.stats).filter(([,v])=>v!==null)),weaponAtk:0};
    if(info.specialty==='命破')next.base.sheerAtk=30;
    current().agents[slot]=next;
    announce(info.name+'の基礎値を読み込みました');
  } else if(!info)prev.agentId='';
}
function chooseVisual(value){
  const a=editAgent();
  if(pickerKind==='agent')selectCatalogAgent(value);
  else {
    const e=(a.equipment??={});
    if(pickerKind==='weapon')e.weapon=value;
    else {
      const selection=discSelection(e);
      if(value&&selection.names.some((name,i)=>i!==pickerIndex&&name===value))return;
      selection.names[pickerIndex]=value;
      e.discSelection=selection;
    }
  }
  $('picker-dialog').close();
  save();show();
  document.querySelector(`[data-picker="${pickerKind}"][data-pick-index="${pickerKind==='disc'?pickerIndex:''}"]`)?.focus();
}

function showRoster() {
  $('roster').innerHTML=current().agents.map((a,i)=>`
    <button type="button" class="member ${palette[i]}" data-slot="${i}" aria-pressed="${i===slot}">
      ${itemImage('agent',findAgent(a)?.id??'','party-avatar')}
      <span class="member-text"><small>AGENT ${slotNames[i]}</small><strong>${escape(a.name||'エージェント '+(i+1))}</strong></span>
      <span class="member-arrow" aria-hidden="true">↗</span>
    </button>`).join('');
}
function showAgentControls() {
  const a=current().agents[slot];
  const entry=findAgent(a);
  $('agent-controls').innerHTML=`
    <div class="agent-tools">
      ${pickerButton('agent',entry?.id??'','エージェント', '',entry?.name)}
      <label class="field"><span>心象映画</span>
        <select id="mindscape" ${entry?'':'disabled'}>${Array.from({length:7},(_,i)=>option(String(i),'M'+i,String(a.mindscape??0))).join('')}</select>
      </label>
      <button class="add" id="open-skills" ${entry?'':'disabled'}>スキル別ダメージ</button>
    </div>
    <p class="hint agent-hint">${entry?`収録データ / ${entry.skills.length}項目`:'キャラを選ぶと、基礎ステータスとレベル別のスキル倍率を使えます。'}</p>`;
  prepareSelects($('agent-controls'));
}
function directSkill(entry,skill){
  return skill.group!=='core'&&!(entry.id==='1221'&&skill.label.includes('追加ダメージ倍率'));
}
function damageColumns(values){
  return values.map((value,i)=>`<span class="skill-estimate"><small>${i?'ブレイク中':'通常時'}</small><b>${value===null?'—':fmt(value)}</b></span>`).join('');
}
const selectedVoidflares=()=>voidflareChoices.filter(source=>source!==-1);
const voidflareName=(agents,source)=>specialVoidflares.find(item=>item.id===source)?.label??agents[source]?.name??'—';

const effectLabels={
  ...Object.fromEntries(buffFields.map(([key,label])=>[key,label])),
  ...gearLabels,
  atk:'基礎攻撃力',hp:'基礎HP',weaponAtk:'基礎攻撃力',weaponDef:'基礎防御力',impact:'衝撃力 %',energyFlat:'基礎エネルギー自動回復',
  ultimate:'終結の与ダメージ %',basic:'通常攻撃の与ダメージ %',dash:'ダッシュ攻撃の与ダメージ %',
  dashAfter:'ダッシュ・追加攻撃の与ダメージ %',shield:'シールド量 %',daze:'与えるブレイク値 %',
  defPct:'防御力 %',energyGain:'エネルギー獲得効率 %',buildup:'状態異常蓄積効率 %',
};
const displayOnlyStats=new Set(['impact','energy','energyFlat','energyGain','shield','daze','buildup']);
function effectValue(key,value,isCore=false){
  const [type,attribute]=key.split(':');
  let label=effectLabels[key];
  if(attribute){
    const suffix={element:'ダメージ',buildup:'状態異常蓄積効率',sharp:'鋭撃ダメージ'}[type];
    label=attribute+'属性'+suffix+' %';
  }
  if(isCore&&key==='impact')label='基礎衝撃力';
  if(isCore&&key==='am')label='基礎異常掌握';
  label??=key;
  const units=label.endsWith(' %')?'%':key==='energyFlat'?'Pt/秒':'Pt';
  return [label.replace(/ %$/,''),(value>=0?'+':'')+dec(value)+units];
}
function coreReference(info,level){
  if(!info)return '';
  const scales=corePassiveValues[info.id]??[];
  const labels=scales.flatMap(([label,unit,values])=>values[level-1]==null?[]:
    [escape(label)+' '+dec(values[level-1])+unit]);
  if(info.id==='1311')labels.push('コアパッシブの攻撃力アップ上限 1,200Pt（M2で1,600Pt）');
  if(info.id==='1581')labels.push('昇華倍率 +0.02%／異常マスタリー1Pt。異常3人で+10%、M2で+20%。',
    '追加能力の攻撃力アップは異常1／2／3人で開幕攻撃力の6%／12%／40%（上限1,600Pt）。');
  return `<p class="hint">コアパッシブ・追加能力の参照値（${levelLabel('core',level)}）。発動条件は各効果の説明を確認してください。</p>
    ${labels.length?`<ul class="effect-reference">${labels.map(label=>`<li>${label}</li>`).join('')}</ul>`:''}`;
}
function showBuffDetails(member,combat){
  const target=$('buff-detail-content');
  if(!target)return;
  const info=findAgent(member);
  const level=member.levels?.core??7;
  const effects=[];
  const record=(source,key,value,isCore=false)=>{
    if(!value)return;
    const [label,amount]=effectValue(key,value,isCore);
    effects.push([source,label,amount,displayOnlyStats.has(key.split(':')[0])?'効果の参照値':'自動反映']);
  };
  for(const [key,value] of Object.entries(coreBonuses(info,level)))record('コア強化 '+levelLabel('core',level),key,value,true);
  const {counts,weapon}=equipmentStats(member,info,record);
  current().agents.forEach((source,i)=>effectOptions(source).forEach(effect=>{
    if(!source.enabledEffects?.[effect.id]||!effect.key||effect.targets==='self'&&i!==slot)return;
    effects.push([source.name+' · '+effect.label,...effectValue(effect.key,effect.value),'オン']);
  }));
  for(const [key,value] of Object.entries(member.buffs)){
    if(value)effects.push(['手入力',...effectValue(key,value),'手入力値を反映']);
  }
  const discNotes=Object.entries(counts).flatMap(([name,count])=>count>=4&&fourPieceConditions[name]?
    [`<li><strong>${escape(name)} 4セット</strong> ${escape(fourPieceConditions[name])}</li>`]:[]);
  const weaponNotes=weapon?.passives.map(([label,values])=>{
    const value=values[(member.equipment?.refine??1)-1];
    return `<li>${escape(label)} ${value==null?'資料なし':dec(value)}</li>`;
  })??[];
  target.innerHTML=`
    ${effects.length?`<table class="effect-table"><thead><tr><th scope="col">効果元</th><th scope="col">ステータス</th><th scope="col">補正値</th><th scope="col">適用条件</th></tr></thead>
      <tbody>${effects.map(row=>`<tr>${row.map(value=>`<td>${escape(value)}</td>`).join('')}</tr>`).join('')}</tbody></table>`:'<p class="hint">適用している補正はありません。</p>'}
    ${coreReference(info,level)}
    ${discNotes.length?`<p class="hint">ディスクの条件付き効果</p><ul class="effect-reference">${discNotes.join('')}</ul>`:''}
    ${weaponNotes.length?`<p class="hint">${escape(weapon.name)}の効果（★${member.equipment?.refine??1}）${weapon.role!==info?.specialty?' · 特性不一致のため効果無効':''}</p>
      <ul class="effect-reference">${weaponNotes.join('')}</ul>`:''}
    <p class="hint">条件付きの効果を常時適用して比較する場合は、適用済みの補正値を確認し、追加分を「常時バフ・デバフの手入力」に入力してください。</p>`;
}

const specialRows=()=>skillGroup==='luminize'?luminizeRows(current().agents,slot,selectedVoidflares()):reactionRows(current().agents,slot,reactionSource);
const detailButton=(id,key,title)=>`<button type="button" class="quiet detail-toggle" data-damage-detail="${escape(key)}" aria-controls="${escape(id)}" aria-expanded="false" aria-label="${escape(title)}の計算詳細">計算詳細</button>`;
const detailPanel=id=>`<section class="damage-detail" id="${escape(id)}" aria-label="計算詳細" hidden></section>`;

function renderDamageDetails(results){
  if(!results.length)return '<p class="hint">現在の設定で計算できる倍率や参照データがありません。</p>';
  const term=value=>Array.isArray(value)?`${escape(value[0])}（${detailNumber.format(value[1])}）`:
    typeof value==='number'?detailNumber.format(value):escape(value);
  return `<p class="hint">倍率は小数で表示します（450% = 4.5）。途中の表示値は最大6桁まで丸めています。</p>
    ${results.map(({label,total,steps})=>`<section class="damage-detail-phase"><h4>${label} · ${fmt(total)}</h4>
      <ol>${steps.map(({label,value,terms,operator=''})=>`<li><strong>${escape(label)}</strong>
        <span>${terms.map(term).join(operator)} = ${detailNumber.format(value)}</span></li>`).join('')}</ol></section>`).join('')}`;
}

function toggleDamageDetails(button,getDetails){
  const panel=$(button.getAttribute('aria-controls'));
  if(panel.hidden)panel.innerHTML=renderDamageDetails(getDetails());
  panel.hidden=!panel.hidden;
  button.setAttribute('aria-expanded',!panel.hidden);
}

function showSkills() {
  const a=current().agents[slot];
  const entry=findAgent(a);
  if(!entry) return;
  const groups=Object.entries(skillGroups).filter(([id])=>id==='core'||entry.skills.some(row=>row.group===id));
  if(entry.specialty==='異常')groups.push(['reaction','状態異常・特殊ダメージ']);
  if(entry.id==='1581')groups.push(['luminize','耀変ダメージ']);
  if(entry.specialty==='鋭御'&&entry.skills.some(row=>row.label.includes('重傷')))groups.push(['sharp-special','鋭御・重傷']);
  if(!groups.some(([id])=>id===skillGroup)) skillGroup=groups[0][0];
  const rows=entry.skills.filter(row=>skillGroup==='sharp-special'?row.label.includes('重傷'):row.group===skillGroup);
  const reaction=skillGroup==='reaction';
  const luminize=skillGroup==='luminize';
  const specialDamage=reaction||luminize;
  const agents=current().agents;
  const active=specialDamage?0:effectiveLevel(a,rows[0]??{group:skillGroup});
  const reactionOptions=specialDamage?specialRows():[];
  const voidflareSources=luminize?[
    ...agents.flatMap((member,i)=>voidflareAttribute(agents,slot,i)?[[String(i),member.name]]:[]),
    ...specialVoidflares.filter(item=>(a.mindscape??0)>=item.min).map(item=>[String(item.id),item.label]),
  ]:[];
  const max=skillGroup==='core'?7:16;
  const selected=previewLevel||active;
  $('skill-dialog-title').textContent=entry.name+'のスキル別ダメージ';
  $('skill-body').innerHTML=`
    <p class="hint">${escape([entry.attribute,entry.specialty,entry.rarity].filter(Boolean).join(' · '))} / M${a.mindscape??0}。1回分の推定ダメージです。会心のある技は期待値で表示します。</p>
    <div class="skill-levels">${groups.filter(([id])=>Object.hasOwn(skillGroups,id)).map(([id,label])=>`<label class="field"><span>${label}</span>
      <select data-train="${id}" aria-label="${label}の育成レベル">${Array.from({length:id==='core'?7:12},(_,i)=>
        option(String(i+1),levelLabel(id,i+1),String(a.levels?.[id]??(id==='core'?7:12)))).join('')}</select>
    </label>`).join('')}</div>
    <div class="skill-filters">
      <label class="field"><span>技の種類</span><select id="skill-group">${groups.map(([id,label])=>option(id,label,skillGroup)).join('')}</select></label>
      ${reaction?`<label class="field"><span>下地の状態異常を付与するキャラ</span><select id="reaction-source">${agents.map((m,i)=>option(String(i),m.name,String(reactionSource))).join('')}</select></label>`:luminize?'':`<label class="field"><span>倍率の表示レベル</span><select id="preview-level">
        ${option('0','育成設定に連動（'+levelLabel(skillGroup,active)+'）',String(previewLevel))}
        ${Array.from({length:max},(_,i)=>option(String(i+1),levelLabel(skillGroup,i+1),String(previewLevel))).join('')}
      </select></label>`}
    </div>
    ${reaction?'<p class="hint">混沌は下地の状態異常の基礎値に、固定倍率（通常450%、霜烈600%）と残存分を足した倍率を掛けます。下の「基本倍率」は残存分を含まない値、「残存分が最大」は下地の付与直後の値です。複数キャラの蓄積割合や未対応の固有補正は手動で調整してください。</p>':''}
    ${luminize?`<div class="field-grid">${voidflareChoices.map((choice,i)=>`<label class="field"><span>虚光 ${i+1} の付与元</span>
      <select id="voidflare-${i}" data-voidflare="${i}">${option('-1','なし',String(choice))}${voidflareSources.map(([value,name])=>option(value,name,String(choice))).join('')}</select></label>`).join('')}</div>
      <p class="hint">${voidflareSources.length?'各枠の付与元を選択してください。同じ付与元を複数回選べます。':'編成に昇華を起こす味方を追加してください。特殊虚光はレミエールのM1から選べます。'} 現在の設定値で試算します。</p>`:''}
    ${skillGroup==='core'?`<div class="skill-core-effects">
      <p class="hint">コア強化によるステータス上昇（未強化からの合計）</p>
      <ul class="effect-reference">${Object.entries(coreBonuses(entry,selected)).filter(([,value])=>value).map(([key,value])=>
        `<li>${effectValue(key,value,true).join(' ')}</li>`).join('')||'<li>上昇値なし</li>'}</ul>
      ${coreReference(entry,selected)}</div>`:''}
    <div class="skill-list">${skillGroup==='core'?'':specialDamage?reactionOptions.map(row=>{
      const id='detail-skill-'+row.id;
      return `<div class="skill-row"><div><strong>${escape(row.name)}</strong><small>${luminize?`Lv. ${row.level} · スキル倍率 ${dec(row.baseRate)}%`:`${escape(agents[row.source].name)}を参照${row.id.startsWith('disorder-')?' · '+dec(row.amount)+'%':''}`}</small>
        ${row.amount==null?'':detailButton(id,row.id,row.name)}</div>
        ${damageColumns(reactionDamage(current(),slot,row))}<button type="button" class="add" data-reaction="${row.id}" aria-label="${escape(row.name)}を追加" ${row.amount==null?'disabled':''}>追加</button>${detailPanel(id)}</div>`;
    }).join('')||'<p class="hint">状態異常の下地になるキャラを選んでください。</p>':rows.map(row=>{
      const value=row.rates[selected-1];
      const title=skillName(row);
      const direct=directSkill(entry,row);
      const detail=(value==null?'倍率資料なし':dec(value)+'%')+(direct?'':' · 補正値');
      const id='detail-skill-'+row.id;
      return `<div class="skill-row"><div><strong>${escape(title)}</strong><small>${detail}</small>
        ${value==null||!direct?'':detailButton(id,row.id,title)}</div>
        ${damageColumns(direct?skillDamage(current(),slot,row,selected):[null,null])}
        <button type="button" class="add" data-skill="${row.id}" aria-label="${escape(title)}を追加" ${value==null||!direct?'disabled':''}>追加</button>${detailPanel(id)}</div>`;
    }).join('')}</div>
    <div class="skill-foot"><p class="hint">追加した技は編成の「スキル・ダメージ」に入ります。</p>
</div>`;
  prepareSelects($('skill-body'));
}
function diskGroup(title,which,fields,values) {
  return `<section class="edit-group"><h3>${title}</h3><div class="field-grid">${fields.map(([label,increment],i)=>
    field(`${label} <small>× ${increment}</small>`,values[i]??0,`${which}.${i}`,{max:which==='main'?3:100,step:1})
  ).join('')}</div></section>`;
}
function showBuild() {
  const a=current().agents[slot];
  const total=resolvedBuffs(current().agents,slot);
  const options=effectOptions(a);
  $('build-content').innerHTML=`
    <section class="edit-group"><div class="edit-top"><h3>基礎値</h3><label class="field"><span>エージェント名</span><input maxlength="36" value="${escape(a.name)}" data-key="name"></label></div>
      <div class="field-grid">${baseFields.map(([key,label])=>field(key==='atk'&&a.base.weaponAtk!==undefined?'キャラの基礎攻撃力':label,a.base[key]??(key==='ownDef'?findAgent(a)?.stats.ownDef:undefined)??(key==='critSeverity'?250:''),`base.${key}`)).join('')}
      ${a.base.weaponAtk!==undefined?field('音動機の基礎攻撃力',a.base.weaponAtk,'base.weaponAtk'):''}</div>
      ${findAgent(a)?'<p class="hint">キャラの基礎値はコア未強化時の値です。コア強化分は戦闘時ステータスとダメージに加算されます。</p>':''}
    </section>
    <section class="edit-group"><h3>効果のオン・オフ</h3><p class="hint">効果をオンにした分は下の入力欄の合計値に反映されます。条件付き効果は発動時だけオンにしてください。</p>
      <div class="effect-switches">${options.length?options.map(effect=>`<div class="effect-switch"><label><input type="checkbox" data-effect="${escape(effect.id)}" ${a.enabledEffects?.[effect.id]?'checked':''}>
        <span>${escape(effect.label)}${effect.targets==='team'?' · 味方全員':''}</span></label>
        <select data-effect-key="${escape(effect.id)}" aria-label="${escape(effect.label)}の反映先">
          ${option('','計算には反映しない',effect.key??'')}${buffFields.map(([key,label])=>option(key,label,effect.key??'')).join('')}</select>
        <input type="number" inputmode="decimal" step="any" data-effect-value="${escape(effect.id)}" value="${effect.value}" aria-label="${escape(effect.label)}の数値">
      </div>`).join(''):'<p class="hint">選択中の効果はありません。</p>'}</div>
      <p class="hint">技固有の倍率や状態異常蓄積値など、通常のバフ欄に対応しない効果は反映先を選んで数値を設定できます。</p></section>
    <section class="edit-group"><h3>常時バフ・デバフの手入力</h3><p class="hint">表示値は手入力とオンにした効果の合計です。数値を変更すると手入力分だけを調整します。</p><div class="field-grid">
    ${buffFields.map(([key,label])=>field(label,total[key]??0,`buffTotal.${key}`,{min:-1000000})).join('')}
    </div></section>
    <section class="edit-group"><h3>戦闘前ステータス</h3><div class="field-grid" id="precombat-stats"></div>
      <p class="hint">装備の基礎値・上級ステータス、ディスクのメイン効果、コア強化を含みます。ディスクセットとオンにした効果、手入力バフは除外します。</p></section>
    <section class="edit-group"><h3>戦闘時ステータス</h3><div class="field-grid" id="combat-stats"></div>
      <details class="effect-details" id="buff-details"><summary>バフ・デバフ詳細</summary><div id="buff-detail-content"></div></details></section>`;
  prepareSelects($('build-content'));
}
function showEquipment() {
  allocationWorker?.terminate();
  allocationWorker=null;
  const a=current().agents[slot];
  const e=a.equipment??{};
  const info=findAgent(a);
  const weapon=weaponByName.get(e.weapon);
  const selection=discSelection(e);
  const sizes=discLayouts[selection.mode];
  const weaponLevel=e.weaponLevel??60;
  const refine=e.refine??1;
  const wIndex=weaponLevels.indexOf(weaponLevel);
  $('equipment-content').innerHTML=`
    <section class="edit-group gear-group">
      <h3>音動機 <small>S / A</small></h3>
      <div class="gear-row">
        ${pickerButton('weapon',weapon?.name??'','装備する音動機','',weapon?.name)}
        <label class="field"><span>音動機レベル</span><select data-weapon="weaponLevel" ${weapon?'':'disabled'}>${weaponLevels.map(n=>option(String(n),'Lv. '+n,String(weaponLevel))).join('')}</select></label>
        <label class="field"><span>改造段階</span><select data-weapon="refine" ${weapon?'':'disabled'}>${[1,2,3,4,5].map(n=>option(String(n),'★'+n,String(refine))).join('')}</select></label>
      </div>
      ${weapon?`<p class="hint">基礎${weapon.baseKind==='ownDef'?'防御力':'攻撃力'} ${dec(weapon.base[wIndex])} / ${escape(weapon.subName)} ${weapon.sub[wIndex]==null?'資料なし':dec(weapon.sub[wIndex])}${weapon.role!==info?.specialty?' · 特性不一致または未設定のためパッシブ無効':''}</p>
      <div class="gear-chips">${weapon.passives.map(([label,values])=>`<span>${escape(label)} <b>${values[refine-1]==null?'資料なし':dec(values[refine-1])}</b></span>`).join('')}</div>
      <p class="hint">効果はビルドのスイッチから適用できます。</p>`:''}
    </section>
    <section class="edit-group gear-group">
      <h3>ドライバディスク</h3>
      <div class="switch disk-switch" role="group" aria-label="ディスクのセット構成">
        <button type="button" data-disc-layout="pair" aria-pressed="${selection.mode==='pair'}">4セット ＋ 2セット</button>
        <button type="button" data-disc-layout="trio" aria-pressed="${selection.mode==='trio'}">2セット × 3</button>
      </div>
      <div class="disc-choices">${sizes.map((size,i)=>pickerButton('disc',selection.names[i]??'',size+'セット'+(selection.mode==='trio'?' '+(i+1):''),i,selection.names[i])).join('')}</div>
      <p class="hint">メインステータスの個数は下の欄で設定できます。</p>
      ${e.discs?'<p class="hint">以前のディスクメイン効果を適用中</p><button type="button" class="quiet" id="use-manual-discs">メイン効果を手入力に切り替え</button>':''}
    </section>
    ${e.discs?'<p class="hint">以前のディスクメイン効果を適用中です。上の「メイン効果を手入力に切り替え」から変更できます。</p>':diskGroup('ディスクメインステータスの個数','main',mainFields,a.main)}
    ${diskGroup('ディスクのサブステータス（振り数）','sub',subFields,a.sub)}
    <section class="edit-group allocation">
      <div class="allocation-controls">
        ${field('有効ステータス数（合計振り数）',a.subBudget??Math.min(maxSubRolls,a.sub.reduce((sum,n)=>sum+(n??0),0)),'subBudget',{max:maxSubRolls,step:1})}
        <button type="button" class="add" id="optimize-substats">最大ダメージに自動配分</button>
      </div>
      <p class="hint">現在の合計 <strong id="sub-roll-total">0</strong> 振り。S級ディスクの初期値・強化1回をそれぞれ1振りとして換算します。</p>
      <p class="hint">登録済みのスキル・回数で編成の合計ダメージが最大になるよう、選択中のキャラの振り数を置き換えます。ディスク1枚ごとの付与制限は考慮しません。</p>
      <p id="allocation-status" class="hint" role="status"></p>
    </section>`;
  prepareSelects($('equipment-content'));
}
function showEnemy() {
  const e=current().enemy;
  $('enemy-content').innerHTML=`<div class="field-grid edit-group">
    ${field('敵の防御力',e.def,'def')}
    ${field('共通のダメージ耐性 %',e.res,'res',{min:-100,max:100})}
    ${field('ブレイク弱体倍率 %',e.stun,'stun',{max:1000})}
  </div><div class="field-grid edit-group">
  ${attributes.map(attr=>field(attr+'のダメージ耐性 %',e.damageRes?.[attr]??'','damageRes.'+attr,{min:-100,max:100,label:attr+'のダメージ耐性'})).join('')}
  </div><p class="hint inner-hint">属性ごとに手入力できます。空欄には共通値が使われます。弱点は負の数で入力してください。</p>`;
}
function rotationSlots(){
  $('rotation-slots').innerHTML=current().agents.map((a,i)=>`
    <button type="button" class="${palette[i]}" data-rotation-slot="${i}" aria-pressed="${i===slot}">${itemImage('agent',findAgent(a)?.id??'')}<span>${escape(a.name||'枠 '+(i+1))}</span></button>`).join('');
  $('rotation-add-skill').disabled=!findAgent(editAgent());
}
function editRotationRow(index){
  activeRow=activeRow===index?-1:index;
  for(const el of $('rotation').querySelectorAll('[data-row]')){
    const open=Number(el.dataset.row)===activeRow;
    el.querySelector('.rot-edit').hidden=!open;
    el.querySelector('[data-expand-row]').setAttribute('aria-expanded',open);
    el.classList.toggle('rot-open',open);
  }
}

function showRotation() {
  const {actions,agents}=current();
  rotationSlots();
  $('rotation').innerHTML=actions.map((a,i)=>{
    const linked=linkedAction(a);
    const catalogRate=a.catalog?attackRate(agents[a.slot],a):null;
    const measured=a.kind==='fixed';
    const reaction=a.kind==='reaction';
    const voidflares=a.reaction?.voidflares;
    const who=linked?special[a.kind]:a.slot;
    const amountLabel=measured?'1回のダメージ':linked?'参照値への倍率 %':'倍率 %';
    return `<article class="rot-row ${palette[who]}${i===activeRow?' rot-open':''}" data-row="${i}">
      <div class="rot-overview">
        <button type="button" class="rot-expand" data-expand-row="${i}" aria-expanded="${i===activeRow}" aria-controls="rot-edit-${i}">
          <span class="rotation-order">${String(i+1).padStart(2,'0')}</span>${itemImage('agent',findAgent(agents[who])?.id??'')}
          <span class="rot-title"><small>${escape(agents[who].name)}</small><strong id="row-name-${i}">${escape(a.name)}</strong></span>
          <span class="rot-chevron" aria-hidden="true">⌄</span>
        </button>
        <div class="rot-dmg"><small>行動合計</small><strong id="row-total-${i}"></strong><small id="row-unit-${i}"></small></div>
      </div>
      <div class="rot-edit" id="rot-edit-${i}" ${i===activeRow?'':'hidden'}>
      <div class="rot-cell"><input aria-label="行動名 ${i+1}" placeholder="行動名" maxlength="42" data-key="name" value="${escape(a.name)}">
      <select data-key="slot" aria-label="担当エージェント ${i+1}" ${linked||a.catalog||reaction?'disabled':''}>${agents.map((m,j)=>option(String(j),m.name||'エージェント '+(j+1),String(who))).join('')}</select></div>
      <div class="rot-cell"><select data-key="kind" aria-label="ダメージ種類 ${i+1}">${Object.entries(kinds).filter(([k])=>reaction?k==='reaction':(Object.hasOwn(special,k)||k==='reaction')?k===a.kind:!a.catalog||k!=='fixed').map(([k,name])=>option(k,name,a.kind)).join('')}</select>
      ${linked||measured?`<span class="rot-static">${linked?'参照式の条件':'補正を適用済み'}</span>`:
      `<select data-key="phase" aria-label="敵の状態 ${i+1}">${option('normal','通常時',a.phase)}${option('stun','ブレイク中',a.phase)}</select>`}</div>
      <div class="rot-cell rot-quantity">
      ${reaction?`<small>${voidflares?'虚光 '+escape(voidflares.map(source=>voidflareName(agents,source)).join(' / ')):'下地 '+escape(agents[a.reaction.source]?.name??'—')}</small>`:a.catalog?`<label><small id="row-rate-${i}">${amountLabel}</small>
      <select data-rate-level aria-label="技のレベル ${i+1}" ${catalogRate?'':'disabled'}>
        ${option('0','育成設定に連動',String(a.catalog.level||0))}
        ${catalogRate?.skill.rates.map((rate,j)=>option(String(j+1),levelLabel(catalogRate.skill.group,j+1)+(rate==null?'（資料なし）':''),String(a.catalog.level||0))).join('')??''}
      </select></label>`:`<label><small>${amountLabel}</small>${numeric(a.amount,'amount',{label:amountLabel+' '+(i+1)})}</label>`}
      <label><small>回数</small>${numeric(a.count,'count',{step:1,max:10000,label:'発動回数 '+(i+1)})}</label></div>
      <div class="rot-meta">
        ${reaction?'':`<label class="field"><span>攻撃属性</span><select data-key="attribute" aria-label="攻撃属性 ${i+1}">${option('','自動（'+(attackAttribute({},findAgent(agents[a.slot]),catalogRate?.skill)||'共通耐性')+'）',a.attribute??'')}${attributes.map(attr=>option(attr,attr,a.attribute)).join('')}</select></label>`}
        ${a.catalog&&catalogRate?.amount==null?`<button type="button" class="quiet" data-use-manual="${i}">倍率を手入力</button>`:''}
      </div>
        <div class="rot-actions">
          ${detailButton('detail-action-'+i,String(i),a.name||'行動 '+(i+1))}
          <button type="button" class="quiet" data-move-row="-1" ${i===0?'disabled':''}>↑ 上へ</button>
          <button type="button" class="quiet" data-move-row="1" ${i===actions.length-1?'disabled':''}>↓ 下へ</button>
          <button type="button" class="quiet" data-copy-row>複製</button>
          <button type="button" class="quiet" data-remove="${i}" aria-label="行動 ${i+1} を削除">削除</button>
        </div>
        ${detailPanel('detail-action-'+i)}
      </div>
    </article>`;
  }).join('')||'<p class="empty">行動を追加してダメージを計算できます。</p>';
  prepareSelects($('rotation'));
}
function showResult() {
  const reports=scenarios.map(calculate);
  const report=reports[side];
  const [a,b]=reports.map(r=>r.total);
  const delta=b-a;
  const relative=a>0 ? `（${delta>0?'+':''}${dec(delta/a*100)}%）` : '';
  $('total').textContent=fmt(report.total);
  const hp=targetHp;
  const target=targetProgress(report,hp);
  const other=targetProgress(reports[1-side],hp);
  $('target-report').innerHTML=target?`<h3>目標HPまで</h3><div class="target-summary"><strong>${target.rotations===null?'計算できません':target.rotations+'巡'}</strong><span>${target.rotations===null?'行動のダメージを確認してください':target.rotations+'巡目・行動 '+target.actionIndex+'「'+escape(current().actions[target.actionIndex-1].name||'名称未設定')+'」で到達'}</span></div>${target.rotations===null?'':`<div class="track" aria-hidden="true"><i style="width:${target.progress}%"></i></div><small>1巡: ${fmt(report.total)} / 目標: ${fmt(target.hp)} · ${target.rotations-1}巡後の残りHP ${fmt(target.remaining)}</small>`}<div class="target-compare">${[0,1].map(i=>`<span>編成 ${i?'B':'A'}: <strong>${(i===side?target:other).rotations===null?'計算不可':(i===side?target:other).rotations+'巡'}</strong></span>`).join('')}</div>`:'<p class="hint">目標HPを入力すると、到達する行動とA/Bの必要巡数を表示します。</p>';
  $('contributions').innerHTML=report.byAgent.map((n,i)=>{
    const percent=report.total>0?100*n/report.total:0;
    return `<div class="contribution ${palette[i]}"><div><span>${escape(current().agents[i].name||'エージェント '+(i+1))}</span><strong>${fmt(n)}</strong></div><div class="track" aria-hidden="true"><i style="width:${percent}%"></i></div></div>`;
  }).join('');
  $('comparison').innerHTML=`<div><span>編成 A</span><strong>${fmt(a)}</strong></div><div><span>編成 B</span><strong>${fmt(b)}</strong></div><div class="delta"><span>B − A</span><strong>${delta>0?'+':''}${fmt(delta)} ${relative}</strong></div>`;
  report.rows.forEach((r,i)=>{
    const a=current().actions[i];
    const rate=a.catalog?attackRate(current().agents[a.slot],a):null;
    const rateLabel=$('row-rate-'+i);
    if(rateLabel) rateLabel.textContent=rate?.amount==null?'倍率資料なし':levelLabel(rate.skill.group,rate.level)+' · '+dec(rate.amount)+'%';
    $('row-name-'+i).textContent=a.name||'名称未設定';
    $('row-total-'+i).textContent=r.each===null?'—':fmt(r.total);
    $('row-unit-'+i).textContent=r.each===null?(linkedAction(a)?'参照編成と異なります':rate?'このLvの倍率資料なし':'参照した技の資料なし'):fmt(r.each)+' / 回（平均）';
    const detail=$('detail-action-'+i);
    if(detail&&!detail.hidden)detail.innerHTML=renderDamageDetails(damageDetails(current(),{index:i}));
  });
  const m=report.members[slot];
  const beforeMember=editAgent();
  const beforeGear=equipmentStats(beforeMember,findAgent(beforeMember),undefined,{passives:false});
  const before=stats({...beforeMember,buffs:{},resolvedBuffs:{}},current().enemy,{gear:{...beforeGear,counts:{}}});
  const beforeDisplay=[['攻撃力',before.atk],['HP',before.hp],['防御力',before.ownDef],
    ['会心率 %',before.rawCr*100],['会心ダメージ %',before.cd*100],
    ['異常マスタリー',before.ap],['異常掌握',before.am],['透徹力',before.sheer]];
  $('precombat-stats').innerHTML=beforeDisplay.map(([label,n])=>`<div class="stat"><span>${label}</span><strong>${dec(n)}</strong></div>`).join('');
  const display=[['攻撃力',m.atk],['基礎攻撃力',m.baseAtk+m.weaponAtk],['HP',m.hp],['防御力',m.ownDef],['会心率 %',m.rawCr*100],['会心ダメージ %',m.cd*100],
    ['異常マスタリー',m.ap],['異常掌握',m.am],['透徹力',m.sheer],['防御補正 %',m.def*100]];
  $('combat-stats').innerHTML=display.map(([label,n])=>`<div class="stat"><span>${label}</span><strong>${dec(n)}</strong></div>`).join('');
  const totalBuffs=resolvedBuffs(current().agents,slot);
  $('build-content').querySelectorAll('[data-key^="buffTotal."]').forEach(input=>{
    if(document.activeElement!==input)input.value=totalBuffs[input.dataset.key.slice(10)]??0;
  });
  if($('buff-details')?.open)showBuffDetails(editAgent(),m);
  $('sub-roll-total').textContent=editAgent().sub.reduce((sum,n)=>sum+(n??0),0);
}
function show() {
  $('select-a').setAttribute('aria-pressed',side===0);
  $('select-b').setAttribute('aria-pressed',side===1);
  $('copy').textContent=side===0?'A を B にコピー':'B を A にコピー';
  $('target-hp').value=targetHp||'';
  showRoster();showAgentControls();showBuild();showEquipment();showEnemy();showRotation();showResult();
}
function readInput(el) {
  if(el.type!=='number') return el.value;
  if(!Number.isFinite(el.valueAsNumber)) return null;
  const n=Math.max(Number(el.min),Math.min(Number(el.max),el.valueAsNumber));
  return el.step==='1'?Math.round(n):n;
}
function setInput(event,resolve) {
  const el=event.target;
  if(!el.dataset.key) return;
  const target=resolve(el);
  const [group,key]=el.dataset.key.split('.');
  const value=readInput(el);
  if(value===null){
    if(group==='damageRes'&&key!==undefined){delete target.damageRes?.[key];save();showResult();}
    return;
  }
  if(key===undefined) target[group]=group==='slot'?Number(value):value;
  else if(group==='buffTotal'){
    const withoutManual={...target,buffs:{}};
    const team=current().agents.map((agent,i)=>i===slot?withoutManual:agent);
    (target.buffs??={})[key]=value-(resolvedBuffs(team,slot)[key]??0);
  } else (target[group]??={})[key]=value;
  save();
  showResult();
}
function normalize(event,resolve) {
  const el=event.target;
  if(el.type!=='number'||!el.dataset.key) return;
  const [group,key]=el.dataset.key.split('.');
  const target=resolve(el);
  el.value=(group==='buffTotal'?resolvedBuffs(current().agents,slot)[key]:key===undefined?target[group]:target[group]?.[key])??(group==='damageRes'?'':el.defaultValue);
}
const editAgent=()=>current().agents[slot];
const editEnemy=()=>current().enemy;
const editAction=el=>current().actions[el.closest('[data-row]').dataset.row];
$('build-content').addEventListener('toggle',event=>{
  if(event.target.id==='buff-details'&&event.target.open)showBuffDetails(editAgent(),calculate(current()).members[slot]);
},true);
$('build-content').addEventListener('input',event=>{
  if(event.target.matches('[data-effect],[data-effect-key],[data-effect-value]')){
    if(event.target.hasAttribute('data-effect-value')){
      const value=event.target.valueAsNumber;
      if(Number.isFinite(value))(editAgent().effectValues??={})[event.target.dataset.effectValue]=value;
      save();showResult();return;
    }
    if(event.target.hasAttribute('data-effect-key')){
      (editAgent().effectKeys??={})[event.target.dataset.effectKey]=event.target.value;
      save();showBuild();showResult();return;
    }
    (editAgent().enabledEffects??={})[event.target.dataset.effect]=event.target.checked;
    save();showBuild();showResult();return;
  }
  setInput(event,editAgent);
  if(event.target.dataset.key==='name') {
    showRoster();
    showRotation();
    showResult();
  }
});
$('enemy-content').addEventListener('input',event=>setInput(event,editEnemy));
$('target-hp').addEventListener('input',event=>{
  const input=event.currentTarget;
  const hp=input.valueAsNumber;
  if(input.value!==''&&(!Number.isFinite(hp)||hp<0||hp>1000000000000))return;
  targetHp=input.value===''?0:hp;
  save();showResult();
});
$('rotation').addEventListener('input',event=>{
  if(event.target.hasAttribute('data-rate-level')) {
    editAction(event.target).catalog.level=Number(event.target.value);
    save();showResult();return;
  }
  setInput(event,editAction);
  if(['kind','slot','attribute'].includes(event.target.dataset.key)){
    const row=event.target.closest('[data-row]').dataset.row;
    showRotation();
    showResult();
    focusSelect($('rotation').querySelector(`[data-row="${row}"] [data-key="${event.target.dataset.key}"]`));
  }
});
for(const [id,resolver] of [['build-content',editAgent],['enemy-content',editEnemy],['rotation',editAction]]) {
  $(id).addEventListener('focusout',event=>normalize(event,resolver));
}
$('roster').addEventListener('click',event=>{
  const button=event.target.closest('button[data-slot]');
  if(!button) return;
  slot=Number(button.dataset.slot);
  const wantsPicker=event.target.closest('.party-avatar')||!findAgent(editAgent());
  if(!wantsPicker)$('build').open=true;
  showRoster();showAgentControls();showBuild();showEquipment();rotationSlots();showResult();
  const trigger=$('roster').querySelector(`[data-slot="${slot}"]`);
  trigger.focus();
  if(wantsPicker)openPicker($('agent-controls').querySelector('[data-picker="agent"]'));
});
$('agent-controls').addEventListener('change',event=>{
  if(event.target.id==='mindscape'){
    editAgent().mindscape=Number(event.target.value);
    save();showBuild();showResult();
  }
});
$('agent-controls').addEventListener('click',event=>{
  if(event.target.id!=='open-skills') return;
  skillGroup='basic';
  previewLevel=0;
  reactionSource=slot;
  voidflareChoices=[-1,-1,-1];
  showSkills();
  $('skill-dialog').showModal();
});
$('close-skills').addEventListener('click',()=>$('skill-dialog').close());
$('skill-body').addEventListener('change',event=>{
  const el=event.target;
  const group=el.dataset.train;
  if(group){
    (editAgent().levels??={})[group]=Number(el.value);
    if(skillGroup!=='luminize')skillGroup=group;
    previewLevel=0;
    save();showBuild();showResult();showSkills();
    focusSelect($('skill-body').querySelector(`[data-train="${group}"]`));
  } else if(el.hasAttribute('data-voidflare')||el.id==='skill-group'||el.id==='preview-level'||el.id==='reaction-source'){
    if(el.id==='skill-group') {
      skillGroup=el.value;
      previewLevel=0;
    } else if(el.hasAttribute('data-voidflare'))voidflareChoices[Number(el.dataset.voidflare)]=Number(el.value);
    else if(el.id==='reaction-source')reactionSource=Number(el.value);
    else previewLevel=Number(el.value);
    showSkills();
    focusSelect($(el.id));
  }
});
$('skill-body').addEventListener('click',event=>{
  const detail=event.target.closest('[data-damage-detail]');
  if(detail){
    const id=detail.dataset.damageDetail;
    toggleDamageDetails(detail,()=>{
      if(skillGroup==='reaction'||skillGroup==='luminize'){
        const reaction=specialRows().find(row=>row.id===id);
        return damageDetails(current(),{slot,reaction});
      }
      const a=editAgent();
      const skill=findAgent(a).skills.find(row=>row.id===id);
      return damageDetails(current(),{slot,skill,level:previewLevel||effectiveLevel(a,skill)});
    });
    return;
  }
  const reactionButton=event.target.closest('[data-reaction]');
  if(reactionButton){
    const voidflares=skillGroup==='luminize'?selectedVoidflares():null;
    const choice=specialRows().find(r=>r.id===reactionButton.dataset.reaction);
    if(choice?.amount==null)return;
    activeRow=current().actions.length;
    const refs=voidflares?{voidflares}:{source:choice.source};
    current().actions.push({...action(slot,choice.name,'reaction'),reaction:{id:choice.id,...refs,agentId:findAgent(editAgent()).id}});
    save();showRotation();showResult();
    reactionButton.textContent='追加済み';
    return;
  }
  const button=event.target.closest('[data-skill]');
  if(!button) return;
  const a=editAgent();
  const entry=findAgent(a);
  const skill=entry.skills.find(row=>row.id===button.dataset.skill);
  const level=previewLevel||effectiveLevel(a,skill);
  if(skill.rates[level-1]==null) return;
  const name=skillName(skill);
  activeRow=current().actions.length;
  current().actions.push({...action(slot,name,skill.kind),
    catalog:{agentId:entry.id,skillId:skill.id,level:previewLevel}});
  save();showRotation();showResult();
  announce(name+'を行動に追加しました');
  button.textContent='追加済み';
});
for(const id of ['select-a','select-b']) $(id).addEventListener('click',event=>{
  side=Number(event.currentTarget.dataset.side);
  activeRow=-1;
  save();show();
});
$('copy').addEventListener('click',()=>{
  scenarios[1-side]=structuredClone(current());
  save();showResult();
  announce('比較先に編成をコピーしました');
});
$('new-lineup').addEventListener('click',()=>{
  const empty=custom();
  if(JSON.stringify(current())!==JSON.stringify(empty)&&!window.confirm('編集中の編成をクリアしますか？'))return;
  scenarios[side]=empty;
  activeRow=-1;
  slot=0;
  save();show();
  announce('空の編成を作成しました');
});
$('add').addEventListener('click',()=>{
  const rows=current().actions;
  activeRow=rows.length;
  rows.push(action(slot));
  save();showRotation();showResult();
  $('rotation').querySelector(`[data-row="${rows.length-1}"] input`).focus();
});
$('rotation-add-skill').addEventListener('click',()=>$('open-skills').click());
$('rotation-slots').addEventListener('click',event=>{
  const button=event.target.closest('[data-rotation-slot]');
  if(!button)return;
  slot=Number(button.dataset.rotationSlot);
  showRoster();showAgentControls();showBuild();showEquipment();rotationSlots();showResult();
  $('rotation-slots').querySelector(`[data-rotation-slot="${slot}"]`).focus();
});
$('rotation').addEventListener('click',event=>{
  const detail=event.target.closest('[data-damage-detail]');
  if(detail){toggleDamageDetails(detail,()=>damageDetails(current(),{index:Number(detail.dataset.damageDetail)}));return;}
  const expand=event.target.closest('[data-expand-row]');
  if(expand){editRotationRow(Number(expand.dataset.expandRow));return;}
  const move=event.target.closest('[data-move-row]');
  const copyRow=event.target.closest('[data-copy-row]');
  if(move||copyRow){
    const index=Number(event.target.closest('[data-row]').dataset.row);
    const {actions}=current();
    if(move){
      const destination=index+Number(move.dataset.moveRow);
      if(destination<0||destination>=actions.length)return;
      [actions[index],actions[destination]]=[actions[destination],actions[index]];
      activeRow=destination;
    } else {
      actions.splice(index+1,0,structuredClone(actions[index]));
      activeRow=index+1;
    }
    save();showRotation();showResult();
    $('rotation').querySelector(`[data-expand-row="${activeRow}"]`).focus();
    return;
  }
  const manual=event.target.closest('[data-use-manual]');
  if(manual){
    const a=current().actions[Number(manual.dataset.useManual)];
    delete a.catalog;
    a.amount=0;
    save();showRotation();showResult();
    $('rotation').querySelector(`[data-row="${manual.dataset.useManual}"] [data-key="amount"]`).focus();
    return;
  }
  const button=event.target.closest('button[data-remove]');
  if(!button) return;
  const index=Number(button.dataset.remove);
  current().actions.splice(index,1);
  if(activeRow===index)activeRow=-1;
  else if(activeRow>index)activeRow--;
  save();showRotation();showResult();
  ($('rotation').querySelector(`[data-expand-row="${index}"]`)??$('add')).focus();
});
$('equipment-content').addEventListener('change',event=>{
  const el=event.target;
  const a=editAgent();
  const config=(a.equipment??={});
  if(!el.dataset.weapon)return;
  config[el.dataset.weapon]=Number(el.value);
  save();showBuild();showEquipment();showResult();
  focusSelect($('equipment-content').querySelector(`[data-weapon="${el.dataset.weapon}"]`));
});
$('equipment-content').addEventListener('click',event=>{
  const layout=event.target.closest('[data-disc-layout]');
  if(layout){
    const e=(editAgent().equipment??={});
    const old=discSelection(e);
    const mode=layout.dataset.discLayout;
    if(old.mode!==mode){
      const drafts=(e.discLayoutDrafts??={});
      drafts[old.mode]=old.names.slice();
      e.discSelection={mode,names:(drafts[mode]??old.names).slice(0,discLayouts[mode].length)};
      save();showBuild();showEquipment();showResult();
      $('equipment-content').querySelector(`[data-disc-layout="${mode}"]`)?.focus();
    }
  } else if(event.target.id==='use-manual-discs'){
    const e=editAgent().equipment;
    e.discSelection??=discSelection(e);
    delete e.discs;
    save();showBuild();showEquipment();showResult();
    $('build').open=true;
  }
});
document.addEventListener('click',event=>{
  const picker=event.target.closest('[data-picker]');
  if(picker)openPicker(picker);
});
$('picker-search').addEventListener('input',renderPicker);
$('picker-grid').addEventListener('click',event=>{
  const card=event.target.closest('[data-pick-value]');
  if(card&&!card.disabled)chooseVisual(card.dataset.pickValue);
});
$('picker-clear').addEventListener('click',()=>chooseVisual(''));
$('picker-close').addEventListener('click',()=>$('picker-dialog').close());
$('equipment-content').addEventListener('input',event=>setInput(event,editAgent));
$('equipment-content').addEventListener('focusout',event=>normalize(event,editAgent));

$('equipment-content').addEventListener('click',event=>{
  if(event.target.id!=='optimize-substats')return;
  const status=$('allocation-status');
  const input=$('equipment-content').querySelector('[data-key="subBudget"]');
  const budget=readInput(input);
  if(budget===null){
    status.textContent='有効ステータス数を入力してください。';
    input.focus();
    return;
  }
  allocationWorker?.terminate();
  const scenario=current();
  const agentSlot=slot;
  const snapshot=JSON.stringify(scenario);
  const button=event.target;
  const worker=new Worker(new URL('./optimizer-worker.js',import.meta.url),{type:'module'});
  allocationWorker=worker;
  button.disabled=true;
  status.textContent='最大ダメージになる配分を計算中…';
  function finish(){
    worker.terminate();
    if(allocationWorker===worker)allocationWorker=null;
    button.disabled=false;
  }
  worker.addEventListener('message',({data:counts})=>{
    finish();
    if(current()!==scenario||slot!==agentSlot||JSON.stringify(scenario)!==snapshot){
      if(status.isConnected)status.textContent='設定が変わりました。もう一度実行してください。';
      return;
    }
    if(!counts){
      status.textContent='このキャラのステータスを使うスキルを追加してください。';
      return;
    }
    scenario.agents[agentSlot].sub=counts;
    scenario.agents[agentSlot].subBudget=budget;
    save();showEquipment();showResult();
    $('allocation-status').textContent=budget+'振りを配分しました。';
    $('optimize-substats').focus();
  });
  worker.addEventListener('error',()=>{
    finish();
    status.textContent='自動配分を完了できませんでした。';
  });
  worker.postMessage({scenario,slot:agentSlot,budget});
});
window.zzzDataTransfer?.install($('damage-transfer'),{
  tool:'damage',label:'ダメージシミュレーター',filename:'zzz-damage',
  snapshot:()=>({scenarios,side,targetHp}),validate:validateDamageBackup,
  restore:data=>{
    localStorage.setItem(storageKey,JSON.stringify(data));
    ({scenarios,side}=data);
    targetHp=data.targetHp??data.scenarios[side].enemy.hp??0;
    slot=0;
    activeRow=-1;
    show();
  },
});
show();
