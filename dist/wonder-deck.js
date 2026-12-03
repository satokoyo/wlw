/* SPDX-License-Identifier: MIT
 * Copyright (c) 2026 satokoyo
 */
/* WonderLandDeck 1.0 — self-contained Wonder.NET deck editor. */
(function () {
  'use strict';
  const VERSION = '1.5.10';
  const GROUPS = ['skill', 'master', 'assist', 'soul', 'reserve'];
  const TYPES = {1: 'skill', 2: 'assist', 3: 'soul', 8: 'mskill'};
  const LABEL = {skill: 'スキル', assist: 'アシスト', soul: 'ソウル', mskill: 'マスタースキル', reserve: 'リザーブ'};
  const CAT = {1: '攻撃', 2: '回復', 3: '強化', 4: '妨害', 5: '移動・特殊', 7: '武器', 8: '防具', 9: '装飾', 10: '道具', 11: 'ソウル'};
  const RARITY = {1: 'N', 2: 'R', 3: 'SR', 4: 'WR'};
  const CUSTOM_EFFECTS = {evade:'回避距離',skillPower:'スキル攻撃力',killDamage:'撃破ダメージ',expRange:'経験値獲得範囲'};
  const EFFECTS = {1: 'ストレート', 2: 'ドロー', 4: 'スピード', 8: 'HP', 16: 'MP',...CUSTOM_EFFECTS};
  let balanceIndex=new Map();
  let customEffectIndex=new Map(), errataIndex=new Map();
  const VERSIONS = {1: 'Ver.1', 2: 'Ver.2', 3: 'Ver.3', 4: 'Ver.4', 5: 'Ver.5', 9: 'NEW', 19: 'キャスト専用', 20: 'イベント', 50: 'クラフト', 70: '冒険譚', 90: '特典'};
  const WORDS = {sti:'使用可能レベルに達すると、以下の効果を発動する。',zcs:'【全キャスト共通スキル】',ass:'【アシスト】',bka:'【冒険専用アシスト】',bks:'【冒険専用スキル】',ksh:'この効果はストーリーモードでのみ発動する。',kss:'このカードはストーリーモードでのみ使用できる。',fli:'フリックをすると即時発動する。',sau:'▲ストレート攻撃力が上がる',sad:'▼ストレート攻撃力が下がる',dau:'▲ドロー攻撃力が上がる',dad:'▼ドロー攻撃力が下がる',hpu:'▲最大ＨＰが上がる',hpd:'▼最大ＨＰが下がる',mpu:'▲最大ＭＰが上がる',mpd:'▼最大ＭＰが下がる',spu:'▲スピードが上がる',spd:'▼スピードが下がる',sku:'▲スキル防御力が上がる'};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s || '').normalize('NFKC').toLocaleLowerCase('ja');
  function effectParts(raw) {
    const out = []; let color = '';
    for (const p of String(raw || '').split(/(sti|zcs|ass|bka|bks|ksh|kss|fli|sau|sad|dau|dad|hpu|hpd|mpu|mpd|spu|spd|sku|fcr|fcb|fs|bs)/g)) {
      if (p === 'fcr' || p === 'fcb') color = p === 'fcr' ? 'up' : 'down';
      else if (p === 'fs') color = '';
      else if (p) out.push({text: p === 'bs' ? '\n' : WORDS[p] || p, color});
    }
    return out;
  }
  const effectText = raw => effectParts(raw).map(p => p.text).join('');
  const effectHTML = raw => effectParts(raw).map(p => `<span class="${p.color}">${esc(p.text)}</span>`).join('');
  const validID = id => typeof id === 'string' && /^[a-f\d]{32}$/i.test(id);
  function cardErrataIndex(data){
    if(data?.schemaVersion!==1 || !Array.isArray(data.cards))throw Error('エラッタデータの形式が異なります');
    const index=new Map();
    for(const row of data.cards){
      if(!validID(row.id)||index.has(row.id)||row.errata!==true||!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||Number.isNaN(Date.parse(row.date+'T00:00:00Z'))||!['assist','soul'].includes(row.kind)||typeof row.name!=='string'||typeof row.version!=='string'||typeof row.effect!=='string'||!row.effect||!Number.isInteger(row.flags)||row.flags<0||row.flags>31||!Array.isArray(row.unknownActive)||row.unknownActive.some(k=>!['ss','ds','skill'].includes(k)))throw Error('エラッタデータが不正です');
      index.set(row.id,row);
    }
    return index;
  }
  function applyCardErrata(card,index=errataIndex){
    const revision=index.get(card?.id);
    if(!revision || card.kind!==revision.kind)return card;
    // View metadata only: never override ownership, eligibility, slot or card IDs.
    const c={...card,effect:revision.effect,flags:revision.flags,boosts:[],errata:revision};
    c.search=norm(c.name+' '+effectText(c.effect)+' '+(c.peculiar||[]).map(r=>r.na).join(' '));
    return c;
  }
  function validateRelease(data){
    if(data?.schemaVersion!==1 || !/^\d+\.\d+\.\d+$/.test(data.version)||!/^sha384-[A-Za-z0-9+/]{64}$/.test(data.integrity)||!/^[a-f0-9]{16}$/.test(data.dataRevision)||data.script!=='wonder-deck-'+data.version+'.js'||data.reference!=='reference-stats-'+data.version+'.json')throw Error('更新情報が不正です');
    return data;
  }
  function newerRelease(current,latest,currentRevision){
    const a=current.split('.').map(Number),b=latest.version.split('.').map(Number);
    for(let i=0;i<3;i++)if(a[i]!==b[i])return b[i]>a[i];
    return !!currentRevision && currentRevision!==latest.dataRevision;
  }
  function normalizeCard(raw, source, catalog) {
    const base = catalog && catalog.get(raw.ci);
    let kind, category, cast;
    if (source === 'deck') { kind = TYPES[Number(raw.ct)]; category = raw.ca; }
    else if (source === 'skill') { kind = 'skill'; category = raw.ct; cast = String(raw.ca); }
    else if (source === 'mskill') { kind = 'mskill'; category = raw.ct; }
    else { kind = Number(raw.ct) === 11 ? 'soul' : 'assist'; category = raw.ct; }
    const c = {...base, id:raw.ci, name:raw.na || (base && base.name) || '名称未取得', kind,
      category:Number(category == null ? base && base.category : category),
      level:raw.lv == null ? base && base.level : Number(raw.lv),
      overlap:raw.ol == null ? base && base.overlap : Number(raw.ol),
      rarity:raw.ra == null ? base && base.rarity : Number(raw.ra),
      flags:raw.fi == null ? (base && base.flags) || 0 : Number(raw.fi),
      versions:raw.gr || (base && base.versions) || [],
      cast:cast == null ? base && base.cast : cast,
      effect:raw.te == null ? (base && base.effect) || '' : raw.te,
      peculiar:raw.rc || (base && base.peculiar) || [],
      boosts:raw.se || (base && base.boosts) || [],
      equipped:!!raw.set, owned:raw.ha == null ? (base?.owned ?? true) : [true,1,'1','true'].includes(raw.ha),
      mp:raw.mp == null ? base && base.mp : raw.mp,
      uses:raw.uc == null ? base && base.uses : raw.uc,
      first:raw.fst == null ? base && base.first : raw.fst,
      next:raw.nex == null ? base && base.next : raw.nex};
    c.search = norm(c.name + ' ' + effectText(c.effect) + ' ' + c.peculiar.map(r => r.na).join(' '));
    return applyCardErrata(c);
  }
  // Reference data is deliberately independent of official eligibility / save state.
  function acquisitionFor(card,data) {
    if(data?.schemaVersion!==1 || !Array.isArray(data.cards))return [];
    const row=data.cards.find(r=>referenceName(r.name)===referenceName(card.name));
    if(row)return row.methods;
    return card.versions?.some(v=>Number(v)===data.craft?.version)?[data.craft]:[];
  }
  function acquisitionHTML(card,data) {
    if(!data)return '<section class="reference acquisition"><strong>入手方法</strong><p>入手方法データは未取得です。</p></section>';
    const methods=acquisitionFor(card,data);
    return '<section class="reference acquisition"><strong>入手方法（参考）</strong>'+ (methods.length?methods.map(m=>{
      const source=[943,481,769].includes(m.source)?` <a href="https://w.atwiki.jp/wlws/pages/${m.source}.html" target="_blank" rel="noopener noreferrer">出典</a>`:'';
      return `<p>${m.status==='expired'?'【期限切れ】':''}${esc(m.method)}${m.base?'<br>素材：'+esc(m.base)+' ＋ フラグメント':''}${m.note?'<br>'+esc(m.note):''}${source}</p>`;
    }).join(''):'<p>このカードの入手方法は未収録です。</p>')+'<small>確認日：'+esc(data.reviewedAt)+'。最新の提供状況はゲーム内・販売元で確認してください。</small></section>';
  }
  const STAT_LABELS = {ss:'SS',ds:'DS',skill:'スキル'};
  const referenceName = name => norm(name).replace(/\s/g,'');
  function referenceIndex(data) {
    if(data?.schemaVersion!==1 || !Array.isArray(data.cards))throw Error('参考値データの形式が異なります');
    const index=new Map();
    for(const row of data.cards){
      if(!['assist','soul'].includes(row.kind)||typeof row.name!=='string')throw Error('参考カードの形式が異なります');
      for(const [stat,v] of Object.entries(row.stats || {})){
        if(!STAT_LABELS[stat] || !v || !['base','active'].every(k=>v[k]===null || (typeof v[k]==='number' && Number.isFinite(v[k]) && Math.abs(v[k])<=1000)))throw Error('参考値が不正です');
        if(v.castName!=null && (typeof v.castName!=='string'||!v.castName.trim()))throw Error('専用条件が不正です');
        if(v.historicalStates && (!Array.isArray(v.historicalStates)||v.historicalStates.some(s=>!['base','active'].includes(s))))throw Error('旧掲載値の区分が不正です');
        if(v.masterCategory!=null && ![1,2,3,4,5].includes(v.masterCategory))throw Error('MS条件が不正です');
        if(v.role!=null && !['fighter','attacker','supporter'].includes(v.role))throw Error('ロール条件が不正です');
        if(v.stages && (!v.condition || !Array.isArray(v.stages) || v.stages.some((x,i)=>!Number.isInteger(x.count)||x.count<1||x.count>5||(i>0&&x.count<=v.stages[i-1].count)||!(x.value===null||Number.isFinite(x.value)))))throw Error('段階条件が不正です');
        if(v.source!=null && ![939,778,788,769,945,1005,984,450,556].includes(v.source))throw Error('参考値の出典が不正です');
        if(v.condition && (!Number.isInteger(v.condition.count)||v.condition.count<1||v.condition.count>5||Object.keys(v.condition).some(k=>!['count','rarity','category','level','excludeSoul'].includes(k))))throw Error('参考値の条件が不正です');
        for(const [overlap,values] of Object.entries(v.byOverlap || {}))if(!/^(?:[0-9]|10)$/.test(overlap)||!['base','active'].every(k=>values[k]===null||Number.isFinite(values[k])))throw Error('強化値別データが不正です');
      }
      if(row.aliases && (!Array.isArray(row.aliases)||row.aliases.some(n=>typeof n!=='string'||!n.trim())))throw Error('参考名の形式が異なります');
      for(const name of new Set([row.name,...(row.aliases||[])].map(referenceName))){
        const key=row.kind+':'+name;
        // Explicit, reviewed aliases only; collisions must never select another card.
        index.set(key,index.has(key)?null:row);
      }
    }
    return index;
  }
  function referenceFor(card,index){return card && index.get(card.kind+':'+referenceName(card.name));}
  function referenceNoImpact(card,stat,baseOnly=false){
    if(!['assist','soul'].includes(card?.kind) || !STAT_LABELS[stat])return false;
    let text=effectText(card.effect).normalize('NFKC').replace(/\s/g,'');
    // Only a complete official-format effect description qualifies. Unknown
    // shorthand, generic attack buffs and unsupported wording stay unknown.
    if(!text.includes('使用可能レベルに達すると') || !text.includes('【アシスト】'))return false;
    text=text.split('【ソウル】')[0]; // Giant attacks are not the equipped cast's stat modifiers.
    if(baseOnly){const split=text.search(/[〔【\[(]特殊[〕】\])]/);if(split<0)return false;text=text.slice(0,split);}
    // Range, cost, defence and duration are independent of offensive modifiers.
    text=text.replace(/(?:ストレート(?:ショット)?|ドロー(?:ショット)?|スキル)(?:の)?(?:防御力|防御|消費MP|射程距離|射程|サイズ|効果時間|使用可能回数|使用回数|クールタイム|描ける線の長さ)/g,'');
    const attacks='(?:ストレート(?:ショット)?|ドロー(?:ショット)?|スキル|SS|DS)';
    const target={ss:'(?:ストレート(?:ショット)?|SS)',ds:'(?:ドロー(?:ショット)?|DS)',skill:'スキル'}[stat];
    const suffix='(?:(?:と|・|、)'+attacks+')*(?:の)?(?:攻撃力|威力|ダメージ|を強化|が強化|が上がる|が下がる)';
    if(new RegExp(target+suffix,'i').test(text))return false;
    // Remove named attack modifiers before checking generic attack boosts.
    // Merely using a skill, resisting debuffs or boosting link damage is not skill power.
    text=text.replace(new RegExp(attacks+suffix,'gi'),'').replace(/(?:リンク|拠点|城)(?:への)?(?:攻撃力|ダメージ)/g,'');
    if(/攻撃力|威力|パラメータ|能力|攻撃を強化|攻撃が強化|攻撃強化/.test(text))return false;
    if(/[a-z]{2,}/i.test(text.replace(/HP|MP|SS|DS|WS|SR|WR|MAX/gi,'')))return false;
    return true;
  }

  function referenceCondition(rule,subject,slots,catalog,level){
    if(!rule)return null;
    let yes=0,unknown=0;
    for(const slot of slots){
      if(!slot.id||slot.id===subject.id||!['assist','soul'].includes(slot.type)||(rule.excludeSoul&&slot.type==='soul'))continue;
      const card=catalog.get(slot.id);
      if(Number.isFinite(card?.level)&&card.level>level)continue;
      let uncertain=!Number.isFinite(card?.level),mismatch=false;
      for(const key of ['rarity','category','level'])if(rule[key]!=null){
        if(!Number.isFinite(card?.[key]))uncertain=true;
        else if(card[key]!==rule[key])mismatch=true;
      }
      if(mismatch)continue;
      if(uncertain)unknown++;else yes++;
    }
    return yes>=rule.count?true:yes+unknown<rule.count?false:null;
  }
  function referenceValue(entry,card,active=false,context,stat){
    const adjustment=balanceIndex.get(card?.id);
    if(active && adjustment?.unknownActive.includes(stat) && entry?.reviewedVersion!==adjustment.version)return {value:null,approximate:false,calibrated:false};
    if(card?.errata && !entry?.reviewedVersion){
      if(active && card.errata.unknownActive.includes(stat))return {value:null,approximate:false,calibrated:false,errataUnknown:true};
      if(referenceNoImpact(card,stat) || (!active && referenceNoImpact(card,stat,true)))return {value:0,approximate:false,calibrated:false,noImpact:true};
      // All revised special attack modifiers are unknown; unchanged modifiers use
      // their existing base only. Never resurrect old active/overlap/condition data.
      if(entry)entry={base:entry.base,active:entry.base,source:entry.source,byOverlap:entry.byOverlap && Object.fromEntries(Object.entries(entry.byOverlap).map(([k,v])=>[k,{base:v.base,active:v.base}])),historicalStates:entry.historicalStates?.includes('base')?['base','active']:[],approximate:entry.approximate,approximateStates:entry.approximateStates};
    }
    if(!entry?.castName && referenceNoImpact(card,stat))return {value:0,approximate:false,calibrated:false,noImpact:true};
    if(!entry)return {value:null,approximate:false,calibrated:false};
    const calibrated=entry.byOverlap?.[String(card?.overlap)];
    const values=calibrated || entry;
    let useActive=active || !!(entry.automatic && context?.slots && context?.catalog),intermediate=false,allowed=true;
    const unknown=()=>({value:null,approximate:false,calibrated:!!calibrated});
    // Battle assumptions never override cast, role or equipped-MS prerequisites.
    for(const [key,current] of [['castName',context?.castName],['role',context?.role]])if(entry[key]){
      if(!current){if(useActive || entry.condition)return unknown();}
      else if(referenceName(entry[key])!==referenceName(current))allowed=false;
    }
    if(entry.masterCategory!=null && context?.slots && context?.catalog){
      const ms=context.slots.find(s=>s.type==='mskill');
      if(!ms?.id)allowed=false;
      else {const category=context.catalog.get(ms.id)?.category;
        if(!Number.isFinite(category)){if(useActive)return unknown();}
        else if(category!==entry.masterCategory)allowed=false;
      }
    }
    if(entry.stages && allowed && context?.slots && context?.catalog){
      // Work down from the highest stage: an unknown lower stage cannot hide a known higher total.
      for(const stage of [...entry.stages].reverse()){
        const match=referenceCondition({...entry.condition,count:stage.count},card,context.slots,context.catalog,context.level);
        if(match===null)return unknown();
        if(match)return {value:stage.value,approximate:!!entry.approximate,calibrated:!!calibrated};
      }
      useActive=false;
    }else if(entry.condition && allowed && context?.slots && context?.catalog){
      const eligible=referenceCondition(entry.condition,card,context.slots,context.catalog,context.level);
      if(eligible===null)return unknown();
      useActive=eligible && (!entry.battle || active);
      intermediate=eligible && entry.battle && !active && Number.isFinite(entry.equippedBase);
    }
    if(!allowed){useActive=false;intermediate=false;}
    let value=intermediate?entry.equippedBase:values[useActive?'active':'base'];
    if(value==null && referenceNoImpact(card,stat,true)){if(!useActive)value=0;else if(Number.isFinite(entry.specialDelta))value=entry.specialDelta;}
    return {value:Number.isFinite(value)?value:null,historical:Number.isFinite(value)&&!!entry.historicalStates?.includes(useActive?'active':'base'),approximate:!!entry.approximate && (!entry.approximateStates || entry.approximateStates.includes(useActive?'active':'base')),calibrated:!!calibrated};
  }
  function referenceTotals(slots,catalog,index,level=8,active=false,castName,role){
    const result=Object.fromEntries(Object.keys(STAT_LABELS).map(k=>[k,{value:0,known:0,unknown:0,approximate:0,calibrated:0,historical:0}]));
    for(const slot of slots){
      if(!slot.id || !['assist','soul'].includes(slot.type))continue;
      const original=catalog.get(slot.id),card=original && {...original,id:slot.id,overlap:slot.overlap ?? original.overlap},row=referenceFor(card,index);
      if(Number.isFinite(card?.level) && card.level>level)continue;
      for(const stat of Object.keys(result)){
        const v=referenceValue(row?.stats?.[stat],card,active,{slots,catalog,level,castName,role},stat);
        if(!Number.isFinite(card?.level)||!Number.isFinite(v.value)){result[stat].unknown++;continue;}
        result[stat].value+=v.value;result[stat].known++;
        if(v.approximate)result[stat].approximate++;
        if(v.calibrated)result[stat].calibrated++;
        if(v.historical)result[stat].historical++;
      }
    }
    return result;
  }


  function slotsOf(deck) {
    return GROUPS.flatMap(group => (deck[group] || []).map(r => ({type:group === 'master' ? 'mskill' : group,
      slot:Number(r.sl), id:validID(r.ci) ? r.ci : null, overlap:r.lv, kind:TYPES[Number(r.ct)],
      editable:!(group === 'skill' && Number(r.sl) === 0) && !(group === 'reserve' && ![true,1,'1','true'].includes(r.bs))})));
  }
  const slotKey = s => s.type + ':' + s.slot;
  const sameSlot = (a,b) => !!a && !!b && slotKey(a) === slotKey(b);
  const slotLabel = s => s.type === 'skill' && s.slot === 0 ? 'ワンダースキル（固定）'
    : ['mskill','soul'].includes(s.type) ? LABEL[s.type]
    : LABEL[s.type] + ' ' + (s.type === 'reserve' ? s.slot + 1 : s.type === 'assist' ? ({4:1,5:2,6:3,9:4}[s.slot] ?? s.slot) : s.slot)
      + (s.type === 'assist' && s.slot === 9 ? ' · Lv.6以上' : '');
  function slotRule(slot, card, cast) {
    if (!slot || !slot.editable) return 'この枠は変更できません';
    if (!card || !validID(card.id)) return 'カードを選んでください';
    if (!card.owned) return '未所持のカードです';
    if (slot.type === 'reserve') return '';
    if (slot.type === 'mskill' && (slot.slot !== 8 || card.kind !== 'mskill')) return 'slot=8はマスタースキル専用です';
    if (slot.type === 'soul' && (slot.slot !== 7 || card.kind !== 'soul')) return 'slot=7はソウル専用です';
    if (slot.type === 'assist') {
      if (![4,5,6,9].includes(slot.slot) || card.kind !== 'assist') return 'アシストカード専用です';
      if (slot.slot === 9 && !(card.level >= 6)) return '使用可能レベル6以上のアシストが必要です';
    }
    if (slot.type === 'skill' && (card.kind !== 'skill' || ![1,2,3].includes(slot.slot) || (card.cast != null && card.cast !== String(cast)))) return 'このキャストの通常スキル専用です';
    if (!['skill','assist','soul','mskill'].includes(slot.type)) return '不明な枠です';
    return '';
  }
  const categoryKey = c => ['skill','mskill','soul'].includes(c.kind) ? c.kind : c.kind+':'+(c.category || 'unknown');
  const categoryName = key => LABEL[key] || ((key.startsWith('skill:')?'スキル・':'')+(CAT[key.split(':')[1]] || '分類未取得'));
  const masterActivation = c => /サモン(?:待機)?状態/.test(effectText(c.effect)) ? 'サモン' : /即時発動/.test(effectText(c.effect)) ? '即時' : '';
  const cardCategoryText = c => c.kind==='assist' ? CAT[c.category] || '分類未取得' : c.kind==='skill' ? 'スキル・'+(CAT[c.category] || '分類未取得') : c.kind==='mskill' ? 'マスタースキル'+(masterActivation(c)?'・'+masterActivation(c):'') : LABEL[c.kind] || '種別未取得';
  function leadingCards(cards,current,slots=[]) {
    const seen=new Set(), byID=new Map(cards.map(c=>[c.id,c]));
    return [...(current?[current]:[]),...recommendedCards(cards),...slots.map(s=>byID.get(s.id)).filter(Boolean)].filter(c=>{if(seen.has(c.id))return false;seen.add(c.id);return true;});
  }
  const levelOrder = c => c.kind==='mskill' ? 98 : Number.isFinite(c.level) && c.level>0 ? c.level : 99;
  const kindOrder = c => c.kind==='skill'?0:c.kind==='mskill'?2:1;
  const levelLabel = c => c.kind==='skill' ? '通常スキル' : c.kind==='mskill' ? 'マスタースキル（使用レベルなし）' : levelOrder(c)===99 ? '使用レベル未取得' : 'Lv.'+c.level;
  const cardGroup = c => c.kind==='skill'?'skill':kindOrder(c)+':'+levelOrder(c);
  function unavailableReason(c){
    if(!c)return 'カードを選んでください';
    if(!c.owned)return '未所持のためセットできません';
    const missing=[];
    if(!['skill','assist','soul','mskill'].includes(c.kind))missing.push('種別');
    if(!c.name || c.name==='名称未取得')missing.push('カード名');
    if(c.kind!=='mskill' && levelOrder(c)===99)missing.push('使用レベル');
    if(!RARITY[c.rarity])missing.push('レアリティ');
    if(['skill','assist'].includes(c.kind) && !CAT[c.category])missing.push('カテゴリ');
    if(!c.effect)missing.push('効果');
    return missing.length?'情報未取得（'+missing.join('・')+'）のためセットできません':'';
  }
  function effectFilterIndex(data){
    if(data?.schemaVersion!==1 || !Array.isArray(data.cards))throw Error('独自能力データの形式が異なります');
    const index=new Map();
    for(const row of data.cards){
      if(!validID(row.id)||index.has(row.id)||!Array.isArray(row.effects)||row.effects.some(k=>!Object.hasOwn(CUSTOM_EFFECTS,k)))throw Error('独自能力データが不正です');
      index.set(row.id,new Set(row.effects));
    }
    return index;
  }
  function matchesChangeDate(card,date){
    if(!date)return true;
    const dates=[card?.errata?.date,balanceIndex.get(card?.id)?.date];
    return date==='any'?dates.some(Boolean):dates.includes(date);
  }
  const emptyFilter = () => ({q:'',kind:[],categoryTab:'all',level:[],rarity:[],versions:[],effects:[],effectMode:'all',errataDate:'',proper:false,recommended:false});
  const defaultFilter = () => ({...emptyFilter(),rarity:['2','3','4'],keepUnknownRarity:true});
  function filterCards(cards, f, cast, effectIndex=customEffectIndex) {
    const words = norm(f.q).trim().split(/\s+/).filter(Boolean);
    const result = cards.filter(c => {
      if (words.some(w => !c.search.includes(w))) return false;
      if (!matchesChangeDate(c,f.errataDate))return false;
      if (f.categoryTab!=='all' && categoryKey(c)!==f.categoryTab) return false;
      for (const k of ['kind','level','rarity']) if (f[k].length && !(k==='rarity' && f.keepUnknownRarity && !Number.isFinite(c.rarity)) && !f[k].map(String).includes(String(c[k]))) return false;
      if (f.versions.length && !f.versions.some(v => c.versions.includes(Number(v)))) return false;
      if (f.proper && !c.peculiar.some(r => r.ty === 'cast' && String(r.ci) === String(cast))) return false;
      if (f.recommended && !c.rank) return false;
      const hasEffect=v=>Object.hasOwn(CUSTOM_EFFECTS,v)?!!effectIndex.get(c.id)?.has(v):!!(c.flags & Number(v));
      if (f.effects.length && !(f.effectMode === 'all' ? f.effects.every(hasEffect) : f.effects.some(hasEffect))) return false;
      return true;
    });
    result.sort((a,b) => kindOrder(a)-kindOrder(b) || levelOrder(a)-levelOrder(b) || (b.rarity || 0)-(a.rarity || 0));
    return result;
  }
  const recommendedCards = cards => cards.filter(c=>c.rank).sort((a,b)=>(a.recommendationOrder ?? a.rank)-(b.recommendationOrder ?? b.rank));
  function deckSignature(deck) { return JSON.stringify(slotsOf(deck).map(s => [s.type,s.slot,s.id])); }
  // Only equipment-count conditions are evaluated; battle state is unavailable.
  function equipmentConditions(card) {
    const text=effectText(card?.effect).normalize('NFKC').replace(/\s/g,'');
    const clauses=text.match(/(?:このカード以外に|レアリティが|カテゴリが|(?:装備|セット)している|マスタースキル(?:が|の)|ソウルカード(?:が|の)|アシストカード(?:が|の))[^。〔〕]*?場合/g) || [];
    return clauses.map(text=>{
      const m=text.match(/^(このカード以外に)?(?:レアリティが(SR|WR|R|N)の)?(?:カテゴリが(ソウルではない|武器|防具|装飾|道具|ソウル)(?:の)?)?アシストカードが(\d+)枚以上発動している場合$/);
      return m?{text,excludeSelf:!!m[1],rarity:m[2]?Number(Object.keys(RARITY).find(k=>RARITY[k]===m[2])):null,category:m[3]||null,min:Number(m[4])}:{text,unknown:true};
    });
  }
  function equipmentStars(card, deck, catalog) {
    if(!card || !['assist','soul'].includes(card.kind))return {stars:'',title:''};
    const rules=equipmentConditions(card);
    if(!rules.length)return {stars:'',title:''};
    const equipped=slotsOf(deck || {}).filter(s=>s.id && ['assist','soul'].includes(s.type));
    const values=rules.map(rule=>{
      if(rule.unknown)return null;
      let yes=0,unknown=0;
      for(const slot of equipped){
        if(rule.excludeSelf && slot.id===card.id)continue;
        const c=catalog.get(slot.id);let match=true;
        if(rule.rarity){if(!c || !RARITY[c.rarity])match=null;else if(c.rarity!==rule.rarity)continue;}
        if(rule.category){
          const category=rule.category==='ソウルではない' ? (slot.type==='assist') : rule.category==='ソウル' ? (slot.type==='soul') : (!c || !CAT[c.category]?null:CAT[c.category]===rule.category);
          if(category===false)continue;if(category===null)match=null;
        }
        if(match===true)yes++;else unknown++;
      }
      return yes>=rule.min?true:yes+unknown<rule.min?false:null;
    });
    return {stars:values.map(v=>v===null?'？':v?'★':'☆').join(''),title:'装備構成の条件（各カードの使用可能レベル到達時）\n'+rules.map((r,i)=>(values[i]===null?'未判定':values[i]?'満たす':'不足')+'：'+r.text).join('\n')};
  }
  // W1: cast(8), slot presence mask(17), present card indexes(12 each), CRC16.
  // Dictionary indexes are append-only; zero means an empty slot.
  const SHARE_SLOTS=[1,2,3,4,5,6,7,8,9].map(slot=>({type:slot<=3?'skill':slot===7?'soul':slot===8?'mskill':'assist',slot})).concat(Array.from({length:8},(_,slot)=>({type:'reserve',slot})));
  const sharePostURL=(name,code)=>'https://twitter.com/intent/tweet?text='+encodeURIComponent(`wlwの「${name}」のビルドだよ\n${code}\n#WONDERLANDDECK https://satokoyo.github.io/wlw/`);
  const SHARE_ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const shareCRC=bits=>{let crc=65535;for(const bit of bits){const high=(crc>>>15)^Number(bit);crc=(crc<<1)&65535;if(high)crc^=0x1021;}return crc;};
  function validateShareDictionary(data){
    if(data?.schemaVersion!==1 || !Array.isArray(data.cards) || data.cards.length>4095)throw Error('共有辞書を取得できません。再読込してください');
    const seen=new Set();for(const c of data.cards){if(!validID(c.id)||seen.has(c.id)||!['skill','assist','soul','mskill'].includes(c.kind)||typeof c.name!=='string')throw Error('共有辞書の形式が不正です');seen.add(c.id);}return data;
  }
  function encodeBuildV1(cast,slots,data){
    validateShareDictionary(data);if(!/^\d+$/.test(String(cast))||Number(cast)>255)throw Error('未対応のキャストです');
    const indexes=new Map(data.cards.map((c,i)=>[c.id,i+1]));
    const active=slots.filter(s=>s.editable);if(active.some(s=>!SHARE_SLOTS.some(t=>sameSlot(s,t))))throw Error('未対応の枠があります。新版が必要です');
    const ids=active.map(s=>s.id).filter(Boolean);if(new Set(ids).size!==ids.length)throw Error('カードの配置が重複しています');
    let bits=Number(cast).toString(2).padStart(8,'0');const present=SHARE_SLOTS.map(t=>active.find(s=>sameSlot(s,t)));
    bits+=present.map(Boolean).map(Number).join('');
    for(const s of present)if(s){const n=s.id?indexes.get(s.id):0;if(n===undefined)throw Error('共有辞書に未収録のカードがあります：'+s.id);bits+=n.toString(2).padStart(12,'0');}
    bits+=shareCRC(bits).toString(2).padStart(16,'0');bits=bits.padEnd(Math.ceil(bits.length/6)*6,'0');
    return 'W1'+bits.match(/.{6}/g).map(b=>SHARE_ALPHABET[parseInt(b,2)]).join('');
  }
  function decodeBuildV1(code,data){
    validateShareDictionary(data);code=String(code).trim();if(!/^W1[A-Za-z0-9_-]{7,41}$/.test(code))throw Error('共有コードの形式またはバージョンが違います');
    const bits=[...code.slice(2)].map(c=>SHARE_ALPHABET.indexOf(c).toString(2).padStart(6,'0')).join('');
    const mask=bits.slice(8,25),count=[...mask].filter(b=>b==='1').length,bodyLength=25+count*12,total=bodyLength+16;
    if(bits.length!==Math.ceil(total/6)*6 || /1/.test(bits.slice(total)) || parseInt(bits.slice(bodyLength,total),2)!==shareCRC(bits.slice(0,bodyLength)))throw Error('共有コードが途中で切れたか、書き換わっています');
    let offset=25;const slots=[];SHARE_SLOTS.forEach((s,i)=>{if(mask[i]==='1'){const n=parseInt(bits.slice(offset,offset+12),2);offset+=12;if(n>data.cards.length)throw Error('新しいカードの辞書が必要です。新版を再登録してください');slots.push({...s,id:n?data.cards[n-1].id:null,card:n?data.cards[n-1]:null});}});
    if(!slots.length)throw Error('共有コードに枠がありません');
    const ids=slots.map(s=>s.id).filter(Boolean);if(new Set(ids).size!==ids.length)throw Error('同じカードが複数枠に指定されています');
    const cast=String(parseInt(bits.slice(0,8),2));for(const s of slots)if(s.card){const why=slotRule({...s,editable:true},{...s.card,owned:true},cast);if(why)throw Error(slotLabel(s)+'：'+why);}
    return {cast,slots};
  }
  function buildName(value){const name=String(value||'').trim().normalize('NFC');if([...name].length>6 || /[\x00-\x1f\x7f-\x9f]/.test(name))throw Error('ビルド名は改行なしで最大6文字です');return name;}
  const namedCRC=text=>shareCRC([...new TextEncoder().encode(text)].map(n=>n.toString(2).padStart(8,'0')).join('')).toString(16).padStart(4,'0');
  function encodeBuildName(name){const bits=[...new TextEncoder().encode(buildName(name))].map(n=>n.toString(2).padStart(8,'0')).join('');return (bits.padEnd(Math.ceil(bits.length/6)*6,'0').match(/.{6}/g)||[]).map(b=>SHARE_ALPHABET[parseInt(b,2)]).join('');}
  function decodeBuildName(value){
    const bits=[...value].map(c=>SHARE_ALPHABET.indexOf(c).toString(2).padStart(6,'0')).join('');
    try{const name=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from((bits.match(/.{8}/g)||[]).map(b=>parseInt(b,2))));if(encodeBuildName(name)!==value)throw Error();return name;}catch(e){throw Error('ビルド名の符号化が不正です');}
  }
  function encodeBuild(cast,slots,data,name=''){const body='W3'+encodeBuildV1(cast,slots,data).slice(2)+'.'+encodeBuildName(name);return body+'.'+namedCRC(body);}
  function decodeBuild(code,data){code=String(code).trim();if(code.startsWith('W1'))return {...decodeBuildV1(code,data),name:''};const match=code.match(/^W([23])([A-Za-z0-9_-]{7,41})\.(.*)\.([a-f0-9]{4})$/u);if(!match || namedCRC(code.slice(0,-5))!==match[4])throw Error('共有コードまたはビルド名が破損しています');if(match[1]==='3'&&!/^[A-Za-z0-9_-]{0,32}$/.test(match[3]))throw Error('ビルド名の符号化が不正です');return {...decodeBuildV1('W1'+match[2],data),name:buildName(match[1]==='3'?decodeBuildName(match[3]):match[3])};}
  function planImportOperations(actual,rows,catalog,cast){
    const state=actual.map(s=>({...s})),operations=[];
    const lookup=id=>catalog.get(id)||rows.find(r=>r.card?.id===id)?.card;
    for(let guard=0;guard<100;guard++){
      const pending=rows.filter(r=>state.find(s=>sameSlot(r,s)).id!==r.id);if(!pending.length)return operations;
      let selected=null;
      for(const row of pending){
        const dest=state.find(s=>sameSlot(row,s)),from=row.id?state.find(s=>s.id===row.id&&!sameSlot(s,dest)):null;
        if(!row.id){selected={row,dest,from:null};break;}
        if(!from || !dest.id || !slotRule(from,{...lookup(dest.id),owned:true},cast)){selected={row,dest,from};break;}
      }
      if(!selected){
        // All remaining swaps violate a source-slot restriction. Release only
        // one needed card, then retry the direct-set schedule.
        const row=pending.find(r=>r.id),from=state.find(s=>s.id===row.id);
        if(!from?.editable)throw Error('枠の制限によりこの構成へ交換できません');
        operations.push({...from,id:null});from.id=null;continue;
      }
      const {row,dest,from}=selected;operations.push({...row});if(from)from.id=dest.id;dest.id=row.id;
    }
    throw Error('交換順序を決定できません');
  }

  async function prepareImport(api,build,catalog,progress=()=>{},pause=()=>Promise.resolve()){
    let castName='';
    const deck=await api.deck(build.cast),actual=slotsOf(deck),owned=new Set(actual.map(s=>s.id).filter(Boolean)),candidates=new Map(),skipped=[];
    const rows=build.slots.filter(s=>{if(!actual.some(t=>sameSlot(s,t)&&t.editable)){skipped.push(s);return false;}return true;});
    if(!rows.length)throw Error('このアカウントで変更できる枠がありません');
    for(let i=0;i<rows.length;i++){
      progress(i+1,rows.length);const row=rows[i],d=await api.candidates(build.cast,row);
      if(d.setcast && String(d.setcast.id)!==build.cast)throw Error('候補のキャストが一致しません');
      if(d.setcast?.name)castName=d.setcast.name;
      const list=[d.setcard,...(d.card||[])].filter(c=>c&&validID(c.ci)).map(c=>normalizeCard(c,'deck',catalog));
      list.filter(c=>c.owned).forEach(c=>owned.add(c.id));list.forEach(c=>catalog.set(c.id,c));candidates.set(slotKey(row),new Map(list.map(c=>[c.id,c])));if(i+1<rows.length)await pause();
    }
    for(const row of rows){
      row.requestedID=row.id;
      if(row.id && !owned.has(row.id)){
        if(catalog.get(row.id)?.owned)throw Error(row.card.name+'：所持情報と公式候補が一致しません。再読込して確認してください');
        row.id=null;row.missing=true;
      }else if(row.id){const c=candidates.get(slotKey(row)).get(row.id);if(!c || !c.owned)throw Error(row.card.name+'：この枠の公式候補にありません');const why=unavailableReason(c)||slotRule({...row,editable:true},c,build.cast);if(why)throw Error(row.card.name+'：'+why);}
    }
    // Moving a card out of an unmentioned reserve slot leaves that slot empty.
    const moved=[];for(const row of rows)if(row.id){const from=actual.find(s=>s.id===row.id&&!rows.some(t=>sameSlot(s,t)));if(from){if(!from.editable)throw Error('固定枠のカードは移動できません');moved.push({...from,id:null,moved:true});}}
    rows.push(...moved);
    const operations=planImportOperations(actual,rows,catalog,build.cast);
    for(const s of operations.filter(s=>!s.id)){const permission=await api.permission(build.cast,s);if(!permission.remove)throw Error(slotLabel(s)+'：必要な取り外しを公式画面が許可していません');await pause();}
    return {cast:build.cast,castName,deck,before:deckSignature(deck),rows,skipped,operations};
  }
  async function applyImport(engine,plan,progress=()=>{},wait=()=>Promise.resolve()){
    if(!await engine.changeCast(plan.cast))throw Error(engine.error||'キャストを読み込めません');
    if(deckSignature(engine.deck)!==plan.before)throw Error('確認後にデッキが変わりました。再度プレビューしてください');
    for(let i=0;i<plan.operations.length;i++){
      if(i){progress(i,plan.operations.length,true);await wait();}
      const op=plan.operations[i];progress(i,plan.operations.length,false);
      if(!await engine.chooseSlot(op))throw Error(engine.error||'枠を読み込めません');
      if(!await engine.save(op.id||'remove'))throw Error(engine.error||engine.status||'保存できません');
      progress(i+1,plan.operations.length,false);
    }
    const latest=await engine.api.deck(plan.cast);engine.deck=latest;
    const expected=slotsOf(plan.deck).map(s=>({...s,id:plan.rows.find(r=>sameSlot(s,r))?.id ?? (plan.rows.some(r=>sameSlot(s,r))?null:s.id)}));
    const received=slotsOf(latest);
    if(expected.length!==received.length || expected.some(s=>received.find(t=>sameSlot(s,t))?.id!==s.id))throw Error('最終配置が予定と一致しません。表示中のデッキを確認してください');
    engine.emit();return true;
  }

  class Engine {
    constructor(api, catalog, notify) {
      this.api=api; this.catalog=catalog; this.notify=notify || (()=>{});
      this.cast=''; this.deck=null; this.slot=null; this.cards=[]; this.rankings=[]; this.selected=null;
      this.detailAttempts=new Set();this.pending=false; this.loading=false; this.uncertain=null; this.epoch=0; this.status=''; this.error=''; this.disposed=false; this.successes=0;
    }
    emit() { if (!this.disposed) this.notify(this); }
    get locked() { return this.pending || !!this.uncertain; }
    get slots() { return this.deck ? slotsOf(this.deck) : []; }
    get current() { return this.slots.find(s=>sameSlot(s,this.slot)); }
    async changeCast(cast, wanted) {
      if (this.locked || this.disposed) return false;
      const ticket=++this.epoch;this.detailAttempts=new Set(); this.cast=String(cast); this.loading=true; this.deck=null; this.slot=null; this.cards=[];this.rankings=[];this.selected=null;this.error='';this.status='キャストのデッキを読み込み中…';this.emit();
      try {
        const deck=await this.api.deck(this.cast);
        if (ticket!==this.epoch || this.disposed) return false;
        this.deck=deck; this.setRankings();
        const next=this.slots.find(s=>sameSlot(s,wanted)) || this.slots.find(s=>s.editable);
        this.loading=false; return await this.chooseSlot(next);
      } catch(e) { if(ticket===this.epoch){this.loading=false;this.error=e.message;this.status='取得できませんでした';this.emit();} return false; }
    }
    setRankings() {
      this.rankings=['ARANK','ASRANK','MRANK'].flatMap(key => (this.deck[key] || []).map((r,i)=>({...normalizeCard(r,'deck',this.catalog),rank:i+1}))).map((c,i)=>({...c,recommendationOrder:i}));
    }
    async chooseSlot(slot) {
      if(this.locked || this.disposed || !slot || !this.deck) return false;
      const actual=this.slots.find(s=>sameSlot(s,slot)); if(!actual)return false;
      const ticket=++this.epoch, cast=this.cast;
      this.slot=actual;this.selected=null;this.cards=[];this.loading=true;this.error='';this.status='候補を読み込み中…';this.emit();
      try {
        const d=await this.api.candidates(cast,actual);
        if(ticket!==this.epoch || this.disposed)return false;
        if(d.setcast && String(d.setcast.id)!==cast)throw Error('候補のキャストが一致しません');
        this.castName=d.setcast && d.setcast.name;
        this.installCandidates(d);await this.hydrateDeckDetails(cast,ticket);
        if(ticket!==this.epoch || this.disposed)return false;
        this.installCandidates(d);this.loading=false;this.status='枠を選び、カードの詳細を確認してセット';this.emit();return true;
      }catch(e){if(ticket===this.epoch){this.loading=false;this.error=e.message;this.status='候補を取得できませんでした';this.emit();}return false;}
    }
    async hydrateDeckDetails(cast,ticket) {
      // Card names API omits rarity. Fetch detailed candidates once per missing
      // equipped/recommended kind, then reuse static metadata for this session.
      for(const kind of ['skill','assist','soul','mskill']){
        if(ticket!==this.epoch || this.disposed)return;
        const missing=this.slots.find(s=>s.id && s.editable && s.kind===kind && unavailableReason(this.catalog.get(s.id)));
        const ranked=this.rankings.some(c=>c.kind===kind && c.owned && unavailableReason(this.catalog.get(c.id) || c));
        if((!missing && !ranked) || this.detailAttempts.has(kind))continue;
        const target=this.slots.find(s=>s.type===kind && s.editable && (!this.catalog.get(s.id) || unavailableReason(this.catalog.get(s.id)))) || this.slots.find(s=>s.type===kind && s.editable) || missing;
        if(!target)continue;this.detailAttempts.add(kind);
        try{
          const detail=await this.api.candidates(cast,target);
          if(ticket!==this.epoch || this.disposed)return;
          if(detail.setcast && String(detail.setcast.id)!==cast)throw Error('詳細のキャストが一致しません');
          for(const raw of [detail.setcard,...(detail.card || [])])if(raw && validID(raw.ci)){
            const c=normalizeCard(raw,'deck',this.catalog);this.catalog.set(c.id,c);
          }
        }catch(error){if(ticket===this.epoch)this.error='一部のカード情報を補完できません。再読込してください：'+error.message;}
      }
    }
    installCandidates(d) {
      this.currentDetail=d.setcard && validID(d.setcard.ci) ? normalizeCard(d.setcard,'deck',this.catalog) : null;
      if(this.currentDetail)this.catalog.set(this.currentDetail.id,this.currentDetail);
      for(const r of d.card || []){const c=normalizeCard(r,'deck',this.catalog);this.catalog.set(c.id,c);}
      this.setRankings();
      const ranks=new Map(this.rankings.map(c=>[c.id,c]));
      this.cards=(d.card || []).map(r=>{const c=normalizeCard(r,'deck',this.catalog), rank=ranks.get(c.id);return {...c,rank:rank && rank.rank,recommendationOrder:rank && rank.recommendationOrder};});
      this.allowed=new Map(this.cards.map(c=>[c.id,c]));
      const used=new Set(this.cards.map(c=>c.id));
      for(const c of this.rankings)if(!used.has(c.id) && this.slot.editable && !slotRule(this.slot,{...c,owned:true},this.cast))this.cards.push({...c,viewOnly:true});
      if(this.currentDetail)this.selected=this.currentDetail;
    }
    reason(card) {
      if(this.pending)return '保存しています';
      if(this.uncertain)return '保存結果の再照合が必要です';
      if(this.loading || !this.deck)return '読み込み中です';
      const unavailable=unavailableReason(card);if(unavailable)return unavailable;
      const rule=slotRule(this.current,card,this.cast);if(rule)return rule;
      if(this.current.id===card.id)return 'この枠にセット中です';
      if(!this.allowed || !this.allowed.has(card.id))return 'この枠の公式候補に含まれていません';
      return '';
    }
    async save(id) {
      if(this.locked || this.loading || this.disposed || !this.current)return false;
      const remove=id==='remove', card=remove?null:this.allowed && this.allowed.get(id), slot={...this.current};
      if(remove ? (!slot.editable || !slot.id) : !!this.reason(card))return false;
      const op={cast:this.cast,slot,id,before:deckSignature(this.deck)};
      this.pending=true;this.error='';this.status='最新の候補と変更キーを確認中…';this.selected=card;this.emit();
      let sent=false, returned=false, responseError='';
      try {
        const latest=await this.api.deck(op.cast);
        if(deckSignature(latest)!==op.before){
          this.deck=latest;this.setRankings();this.slot=this.slots.find(s=>sameSlot(s,slot));
          this.cards=[];this.allowed=new Map();this.selected=null;
          if(this.slot){const d=await this.api.candidates(op.cast,this.slot);this.installCandidates(d);}
          throw Error('別の画面で配置が変更されています。最新のデッキを表示しました。交換する枠とカードを確認して、もう一度セットしてください');
        }
        const occupied=slotsOf(latest).filter(s=>s.id===id && !sameSlot(s,slot));
        if(occupied.length>1)throw Error('同じカードが複数枠にあるため配置を確認できません');
        op.swapFrom=occupied[0] || null;
        if(op.swapFrom && !op.swapFrom.editable)throw Error('固定枠のカードは移動できません');
        const permission=await this.api.permission(op.cast,slot);
        if(remove && !permission.remove)throw Error('公式画面ではこのカードを外せません');
        const fresh=await this.api.candidates(op.cast,slot);
        if(fresh.setcast && String(fresh.setcast.id)!==op.cast)throw Error('保存先キャストが一致しません');
        const currentID=fresh.setcard && validID(fresh.setcard.ci) ? fresh.setcard.ci : null;
        if(currentID!==slot.id)throw Error('他の画面で構成が変更されています。デッキを再取得してください');
        if(!remove){const raw=(fresh.card || []).find(c=>c.ci===id);if(!raw)throw Error('このカードは現在の公式候補にありません');const c=normalizeCard(raw,'deck',this.catalog),why=unavailableReason(c)||slotRule(slot,c,op.cast);if(why)throw Error(why);}
        if(op.swapFrom && slot.id){const why=slotRule(op.swapFrom,normalizeCard(fresh.setcard,'deck',this.catalog),op.cast);if(why)throw Error('交換元の枠に現在のカードを戻せません：'+why);}
        this.status='保存しています…';this.emit();sent=true;
        try{const res=await this.api.commit(op.cast,slot,id,permission.key);returned=true;responseError=res.error || '';}catch(e){responseError=e.message;}
        this.uncertain=op;
        const ok=await this.reconcile(returned,responseError);
        return ok;
      } catch(e) {
        if(sent)this.uncertain=op;
        this.error=e.message;this.status=sent?'保存結果を確認できません。再照合してください':'保存していません';return false;
      } finally {this.pending=false;this.emit();}
    }
    async reconcile(definite, message) {
      const op=this.uncertain;if(!op)return false;
      this.status='サーバーのデッキと照合中…';this.emit();
      try{
        const deck=await this.api.deck(op.cast), actual=slotsOf(deck).find(s=>sameSlot(s,op.slot));
        const expected=op.id==='remove'?null:op.id;
        if(!actual)throw Error('保存先の枠を確認できません');
        const exchanged=!op.swapFrom || slotsOf(deck).find(s=>sameSlot(s,op.swapFrom))?.id===op.slot.id;
        const ids=slotsOf(deck).map(s=>s.id).filter(Boolean), unique=new Set(ids).size===ids.length;
        const matched=actual.id===expected && exchanged && unique;
        this.deck=deck;this.setRankings();this.slot=actual;
        if(matched || definite){
          this.uncertain=null;this.error=matched?'':(message || '交換結果が予定の配置と一致しません。サーバーの最新構成を表示しました。内容を確認してください');
          this.status=matched?'保存済み · デッキを再取得しました':'変更できませんでした';
          if(matched)this.successes++;
          this.cards=[];this.allowed=new Map();this.selected=null;
          try{const d=await this.api.candidates(op.cast,actual);this.installCandidates(d);}catch(e){this.loading=true;this.error='保存結果は確認済みですが、候補を取得できません。再読込してください：'+e.message;}
          return matched;
        }
        this.error=message || '通信が途切れ、反映の有無が未確定です。少し待って再照合してください';this.status='保存結果が未確定 · 次の保存を停止中';return false;
      }catch(e){this.error=e.message;this.status='保存結果を確認できません。再照合してください';return false;}
      finally{this.emit();}
    }
    dispose(){if(this.locked)return false;this.disposed=true;this.epoch++;return true;}
  }
  if(typeof module==='object' && module.exports){module.exports={validateRelease,newerRelease,cardErrataIndex,applyCardErrata,effectFilterIndex,CUSTOM_EFFECTS,sharePostURL,planImportOperations,SHARE_SLOTS,encodeBuild,decodeBuild,prepareImport,applyImport,validateShareDictionary,acquisitionFor,acquisitionHTML,leadingCards,VERSIONS,referenceNoImpact,referenceCondition,referenceValue,referenceIndex,referenceFor,referenceTotals,equipmentConditions,equipmentStars,Engine,normalizeCard,slotRule,slotsOf,slotKey,filterCards,recommendedCards,emptyFilter,defaultFilter,categoryKey,cardCategoryText,levelOrder,levelLabel,cardGroup,unavailableReason,effectText,effectHTML,deckSignature};return;}
  if(location.origin!=='https://wonderland-wars.net' || !/^\/deck\/(index|deckchange)\.html$/.test(location.pathname)){alert('Wonder.NETのカード編集画面で実行してください。');return;}
  let resume=null;
  if(window.__wonderDeck){
    const previous=window.__wonderDeck;
    if(previous.version===VERSION){previous.show();return;}
    if(previous.state?.locked){previous.show();alert('保存または再照合が完了してから、新しいブックマークを実行してください。');return;}
    resume={cast:previous.state?.cast,slot:previous.state?.slot};previous.close();
    if(window.__wonderDeck)return;
  }
  const aborts=new Set();
  async function request(path,format) {
    const url=new URL(path,location.origin);if(url.origin!==location.origin)throw Error('通信先が一致しません');
    const ctl=new AbortController();aborts.add(ctl);const timer=setTimeout(()=>ctl.abort(),20000);
    try{
      const r=await fetch(url.href,{credentials:'same-origin',cache:'no-store',signal:ctl.signal});
      if(!r.ok)throw Error('通信エラー HTTP '+r.status);
      if(new URL(r.url).origin!==location.origin)throw Error('ログイン状態を確認してください');
      const text=await r.text();
      if(/name=["'](?:segaid|password)["']/i.test(text))throw Error('ログインの有効期限が切れました。再ログインして起動し直してください');
      if(format==='text')return text;
      let d;try{d=JSON.parse(text);}catch(_){throw Error('データを取得できません。ログイン状態を確認してください');}
      if((d.status && d.status!=='OK') || (d.con && d.con!=='OK') || (d.rslt && d.rslt!=='OK'))throw Error('公式サイトがデータ取得を受け付けませんでした');
      return d;
    }catch(e){if(e.name==='AbortError')throw Error('通信がタイムアウトしました');throw e;}
    finally{clearTimeout(timer);aborts.delete(ctl);}
  }
  const params=(cast,slot)=>new URLSearchParams({cast:String(cast),type:slot.type,slot:String(slot.slot)});
  const api={
    deck:async cast=>{const d=await request('/deck/setdeck?cast='+encodeURIComponent(cast));if(d.reserve==null)d.reserve=[];if(!Array.isArray(d.skill)||!Array.isArray(d.reserve))throw Error('デッキの形式が変更されています');return d;},
    candidates:async(cast,slot)=>{const d=await request('/deck/mydeck.json?'+params(cast,slot));if(!Array.isArray(d.card))throw Error('候補カードを取得できません');return d;},
    permission:async(cast,slot)=>{const html=await request('/deck/deckchange.html?'+params(cast,slot),'text'),doc=new DOMParser().parseFromString(html,'text/html'),key=doc.querySelector('#hkey')?.textContent.trim();if(!key)throw Error('変更キーを取得できません。ログイン状態を確認してください');return {key,remove:!!doc.querySelector('#btn_remove')};},
    commit:async(cast,slot,id,key)=>{const q=params(cast,slot);q.set('card',id);q.set('key',key);const html=await request('/deck/deckchange_ok.html?'+q,'text');const doc=new DOMParser().parseFromString(html,'text/html');return {error:[...doc.querySelectorAll('#info_message_box,.text_red')].map(e=>e.textContent.trim()).filter(Boolean).join(' ')};}
  };
  const host=document.createElement('div');host.id='wonder-deck-extension';host.style.cssText='all:initial;position:fixed;inset:0;z-index:2147483646;display:block;';document.body.append(host);
  const background=[...document.body.children].filter(el=>el!==host).map(el=>[el,el.inert]);
  background.forEach(([el])=>el.inert=true);
  const root=host.attachShadow({mode:'open'}), oldOverflow=document.documentElement.style.overflow;
  document.documentElement.style.overflow='hidden';
  let viewport=document.querySelector('meta[name=viewport]'), madeViewport=false, oldViewport=viewport?.getAttribute('content');
  if(!viewport){viewport=document.createElement('meta');viewport.name='viewport';document.head.append(viewport);madeViewport=true;}
  viewport.setAttribute('content','width=device-width, initial-scale=1');
  root.innerHTML=`<style>
:host{color-scheme:light}.app-menu{position:relative;flex:none}.app-menu>.menu-toggle{display:flex;align-items:center;justify-content:center;list-style:none;width:44px;height:44px;cursor:pointer;border:1px solid #a59a86;border-radius:7px;background:#f7f2e8}.app-menu>.menu-toggle::-webkit-details-marker{display:none}.app-menu>.menu-toggle:focus-visible{outline:3px solid #008596;outline-offset:2px}.app-menu[open]>summary,.app-menu>.menu-toggle:hover{background:#e0efeb;border-color:#087f8c}.hamburger{width:20px;height:14px;border-top:2px solid;border-bottom:2px solid;position:relative}.hamburger:after{content:"";position:absolute;left:0;right:0;top:5px;border-top:2px solid}.menu-panel{position:absolute;right:0;top:calc(100% + 6px);z-index:30;width:252px;padding:10px;display:grid;gap:5px;border:1px solid #a59a86;border-radius:8px;background:#faf6ee;box-shadow:0 4px 16px #0003}.menu-panel button{text-align:left;min-height:44px}.result-summary{display:flex;align-items:baseline;gap:8px;margin:8px 0;min-width:0}.result-summary #count{flex:none}.result-summary .conditions{margin:0;min-width:0;line-height:1.5}*{box-sizing:border-box}button,input,select{font:inherit;color:#29251e}button,select,input{border:1px solid #a59a86;border-radius:7px;background:#f7f2e8}button{padding:8px 11px;cursor:pointer}button:hover{border-color:#087f8c;background:#e0efeb}button:disabled{cursor:default;opacity:.45}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #008596;outline-offset:2px}input[type=search]{width:100%;padding:10px 12px;background:#fffdf7}select{padding:7px;max-width:100%}input[type=checkbox]{accent-color:#07848f}h1,h2,h3,h4,p{margin:0}h2{font-size:16px}small,.muted{color:#655e53}.shell{height:100%;height:100dvh;display:flex;flex-direction:column;background:#e9e1d2 url(/common/images/bg_base.jpg) center/cover;color:#27231e;font:14px/1.5 system-ui,-apple-system,"Hiragino Kaku Gothic ProN",sans-serif;color-scheme:light}.top{display:flex;align-items:center;gap:10px;padding:10px 18px;border-bottom:1px solid #897e6c;background:#eee7d9 url(/common/images/bg_body.jpg);flex-wrap:wrap}.brand{display:flex;align-items:center;gap:10px;font-size:16px;font-weight:800}.brand img{width:156px;height:auto;display:block}.brand span{color:#9e1731}.spacer{flex:1}.status{font-size:12px;color:#333c3a;padding:6px 18px;min-height:30px;background:#f2eee4;border-bottom:1px solid #a69a86}.status.error{color:#8f231e}.layout{max-width:1760px;width:calc(100% - 24px);margin:0 auto 12px;border:1px solid #877b64;box-shadow:0 5px 22px #0006;background:#f7f1e7 url(/common/images/bg_body.jpg);display:grid;grid-template-columns:304px minmax(300px,1fr) 300px;flex:1;min-height:0}.pane{min-height:0;overflow:auto;padding:14px;overscroll-behavior:contain}.deck{background:#faf7efeb;border-right:1px solid #b3a68d;padding:10px}.catalog{background:#fffcf6c7}.detail{background:#faf6ee url(/common/images/bg_body.jpg) repeat-y;background-size:100% auto;border-left:1px solid #b3a68d}.deck-row{display:grid;grid-template-columns:3fr 1fr;gap:5px;margin-bottom:8px}.deck-row.equipment{grid-template-columns:4fr 1fr}.deck-group{min-width:0}.section{font-size:11px;color:#fff;background:#282524 url(/common/images/h3_bg01.png) center/100% 100%;text-align:center;padding:3px 1px;margin-bottom:4px;white-space:nowrap}.slot-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px}.single .slot-grid{grid-template-columns:minmax(0,1fr)}.equipment .slot-grid,.reserve .slot-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.equipment .single .slot-grid{grid-template-columns:minmax(0,1fr)}.slot{position:relative;display:flex;flex-direction:column;gap:3px;align-items:center;width:100%;min-width:0;text-align:center;background:#fffaf0;border-color:#d8ccba;padding:4px 2px}.slot.active{border-color:#0c8792;background:#dceddf;box-shadow:inset 0 0 0 1px #0c8792}.slot img{width:34px;height:48px;object-fit:contain}.slot b{font-size:10px;font-weight:600;line-height:1.3;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;min-height:26px}.slot .empty-slot{height:48px;display:grid;place-items:center;color:#796d58;font-size:11px}.slot .restriction{position:absolute;right:0;top:0;background:#d9eadc;border-radius:3px;font-size:9px;padding:0 2px;color:#245142}.foot{font-size:9px;color:#6c6355;margin-top:8px}.toolbar{display:flex;gap:8px;align-items:center;margin:9px 0;flex-wrap:wrap}.toolbar label{font-size:12px;display:flex;align-items:center;gap:4px}.toolbar button{font-size:12px;padding:6px}.toolbar small{font-size:11px}#target{color:#fff;background:#222 url(/common/images/h2_bg.png) center/100% 100%;text-align:center;padding:9px 14px;font-size:15px}.category-tabs{display:flex;flex-wrap:wrap;gap:4px;border-bottom:2px solid #07848f;margin:10px 0 12px;padding-bottom:5px}.category-tabs button{padding:6px 9px;font-size:12px;border-radius:6px 6px 0 0;background:#f4eddf}.category-tabs button[aria-selected=true]{background:#087f8c;border-color:#087f8c;color:white;font-weight:700}.filters{background:#f2ecdf;border:1px solid #b5aa93;border-radius:8px;padding:9px;margin-bottom:10px}.filters summary{cursor:pointer;color:#39342b}.filter-row{margin-top:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}.filter-row strong{font-size:11px;min-width:66px;color:#51483c}.check{font-size:11px;background:#e9e1d1;border-radius:5px;padding:5px;display:inline-flex;align-items:center;gap:2px}.conditions{font-size:11px;color:#245a53;line-height:1.6;margin:8px 0;overflow-wrap:anywhere}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:10px}.group-heading,.level-heading{grid-column:1/-1}.group-heading{font-size:15px;color:#624414;border-bottom:2px solid #bfa66d;margin-top:10px;padding:3px 1px}.group-heading{margin-bottom:8px}.group-heading.other{color:#334c49;border-color:#9baca5}.level-heading{display:flex;align-items:center;gap:9px;font-size:12px;color:#534935;padding:5px 0 0}.level-heading:after{content:'';height:1px;flex:1;background:#c3b59c}.card{position:relative;text-align:left;padding:7px;background:#fffdf6;border-color:#b7ab95;min-width:0;display:flex;flex-direction:column;gap:5px}.card.selected{border-color:#078896;box-shadow:0 0 0 1px #078896}.card img{width:100%;aspect-ratio:120/169;object-fit:contain;min-height:0}.card b{font-size:11px;line-height:1.5;overflow-wrap:anywhere}.card .meta{font-size:10px;color:#625b4f}.rank{position:absolute;left:4px;top:4px;background:#f8d885;color:#362711;padding:2px 4px;border-radius:4px;font-size:10px;font-weight:700}.card.unowned{opacity:.5;filter:grayscale(.6);background:#eee9df;cursor:pointer}.more{width:100%;margin:16px 0}.detail-title{display:flex;justify-content:space-between;gap:8px;margin-bottom:14px}.detail-title button{display:none}.portrait{display:block;width:150px;max-height:225px;object-fit:contain;margin:10px auto}.effect{white-space:pre-wrap;font-size:13px;line-height:1.8;margin:14px 0;overflow-wrap:anywhere}.up{color:#a8261d}.down{color:#185f9b}.data{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.data span{padding:4px 7px;background:#e7dfcf;border-radius:5px;font-size:11px}.actions{position:sticky;bottom:-14px;background:#faf6ee;padding:12px 0;display:grid;gap:8px}.primary{background:#087f8c;border-color:#087f8c;color:#fff;font-weight:800}.primary:hover{background:#066873;color:#fff}.reason{font-size:12px;line-height:1.5;color:#715637}.empty{padding:28px 8px;color:#5e594e;line-height:1.8}.mobile-nav{display:none}.reconcile{background:#ebd4ad}.cast-picker{position:absolute;z-index:5;top:60px;left:12px;right:12px;max-width:740px;max-height:70vh;overflow:auto;background:#f7f1e5;border:1px solid #80765f;border-radius:12px;padding:16px;box-shadow:0 20px 80px #000a}.cast-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:7px;margin-top:12px}.cast-grid button{font-size:12px;display:flex;align-items:center;gap:5px;text-align:left}.cast-icon{display:block;flex:none;width:40px;height:16px;overflow:hidden}.cast-grid .cast-icon img{display:block;width:40px;height:auto;max-width:none}.cast-name{min-width:0;overflow-wrap:anywhere}.cast-grid button[aria-pressed=true]{border-color:#07848f;background:#e0efeb}.cast-picker[hidden]{display:none}.detail-backdrop{display:none}
.card{display:flex;flex-direction:column;gap:0;align-self:start;padding:0;overflow:hidden;isolation:isolate}.card-art{position:relative;display:block;width:100%;aspect-ratio:120/169;overflow:hidden;flex:none}.card .card-art img{position:absolute;top:0;left:0;display:block;width:100%;height:auto;aspect-ratio:120/169;object-fit:contain}.card-caption{position:relative;width:100%;height:77px;flex:none;display:grid;grid-template-rows:14px 12px 12px 24px;gap:2px;padding:5px 5px 4px;background:linear-gradient(#fff9e9e8,#fff9e9fa);color:#24211b;box-shadow:0 -1px 0 #4f463855}.card b{font-size:11px;line-height:14px;display:block;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.card .meta{font-size:9px;line-height:12px;color:#413d32;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.card .category{font-weight:600;letter-spacing:-.3px}.card-check{display:none;position:absolute;right:3px;top:3px;z-index:2;font-size:17px;line-height:22px;width:24px;height:24px;text-align:center;border-radius:5px;background:#fffdf2e8;box-shadow:0 1px 3px #0005;pointer-events:none}.card.equipped .card-check{display:block}.card-state{font-weight:600}.condition-stars{color:#895800;font-weight:800;margin-right:2px}.rank{z-index:1;top:3px;left:3px;padding:2px 3px;font-size:9px}.card.unowned:disabled{opacity:.5}
@media(min-width:1450px){.layout{grid-template-columns:330px minmax(400px,1fr) 350px}.grid{grid-template-columns:repeat(auto-fill,minmax(115px,1fr))}.slot img{width:38px;height:54px}.slot b{font-size:11px}}
@media(max-width:1080px){.layout{grid-template-columns:280px minmax(250px,1fr)}.detail{display:none}.detail.open{display:flex;position:absolute;right:0;top:0;bottom:0;width:min(400px,90vw);z-index:9;box-shadow:-20px 0 60px #0008}.detail-title button{display:block}.detail-backdrop.open{display:block;position:absolute;inset:0;background:#0008;z-index:8}}
@media(max-width:700px){.top{padding:8px 12px;gap:5px}.brand{font-size:11px;gap:4px}.brand img{width:110px}.top button{padding:8px;font-size:12px}.top .version,.top .spacer{display:none}.top{display:grid;grid-template-columns:minmax(0,1fr) auto auto}.top .brand{grid-column:1/3}.top [data-action=close]{grid-column:3;grid-row:1}.top #cast-current{grid-column:1/3;grid-row:2;margin:0;text-align:left}.top [data-action=reload]{grid-column:3;grid-row:2}.status{padding:6px 12px;font-size:11px}.mobile-nav{display:flex;gap:8px;padding:5px 12px;background:#eae2d2}.mobile-nav button{flex:1}.mobile-nav button.active{background:#d1e8e2;border-color:#078796}.layout{display:block;position:relative;width:100%;margin:0;border:0;box-shadow:none}.pane{height:100%;padding:12px}.deck{display:none}.shell[data-tab=deck] .deck{display:block}.shell[data-tab=deck] .catalog{display:none}.slot img{width:38px;height:54px}.slot b{font-size:11px}.grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.card{padding:0}.card b{font-size:10px}.detail.open{top:8%;bottom:0;width:100%;height:92%;border-radius:16px 16px 0 0;padding:18px;padding-bottom:env(safe-area-inset-bottom,16px);background:#faf6ee}.detail .portrait{width:120px}.detail-title h2{font-size:17px}.actions{bottom:-18px;padding-bottom:max(16px,env(safe-area-inset-bottom))}.filter-row strong{width:100%}}
@media(max-height:650px) and (min-width:701px){.deck .slot img{width:29px;height:41px}.deck .slot{padding:3px 2px}.deck .section{padding:2px 1px}.deck-row{margin-bottom:5px}}
.detail{display:flex;flex-direction:column;overflow:hidden}.detail-title{flex:none;align-items:flex-start;margin-bottom:8px}.detail-title h2{font-size:16px;line-height:1.45}.detail-summary{display:flex;align-items:flex-start;gap:8px;flex:none;margin-bottom:7px}.detail .portrait{width:32px;height:45px;max-height:45px;object-fit:contain;margin:0;flex:none}.detail .data{margin:0;gap:4px}.detail .data span{padding:2px 5px;font-size:10px}.detail-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding-right:3px}.detail-body .muted{font-size:11px;line-height:1.5}.detail .effect{font-size:13px;line-height:1.65;margin:8px 0}.detail .actions{position:static;flex:none;padding:8px 0 0;margin-top:8px;gap:6px;border-top:1px solid #ccbea4;background:#faf6ee}.detail .reason{font-size:11px}.detail .actions button{padding:8px 10px}@media(max-width:1080px){.detail{display:none}.detail.open{display:flex}}@media(max-width:700px){.detail .actions{padding-bottom:max(8px,env(safe-area-inset-bottom))}}
.reference{font-size:11px;line-height:1.55;margin:8px 0;padding:8px;background:#f5eddd;border:1px solid #b9a887;border-radius:6px;color:#393024}.reference p{margin:5px 0}.reference a{color:#086777}.reference label{display:block;margin:4px 0}.reference summary{cursor:pointer}.card .ref-line{font-size:9px;line-height:12px;height:24px;overflow:hidden;white-space:normal}
.menu-panel{grid-template-columns:minmax(0,1fr)}.top .menu-panel [data-action]{grid-column:auto;grid-row:auto}.menu-panel button{display:flex;align-items:center;gap:12px;border:0;background:transparent;padding:10px;border-radius:6px}.menu-panel button:hover{background:#e4eee6}.menu-panel button>span:first-child{font-size:22px;color:#087f8c}.menu-panel small{display:block;font-size:11px;color:#71654e}.menu-panel hr{width:100%;border:0;border-top:1px solid #d5c9b3;margin:3px 0}.share-dialog{box-sizing:border-box;width:min(560px,calc(100vw - 24px));max-height:85dvh;overflow:auto;border:1px solid #a69678;border-radius:14px;padding:20px;background:#faf6ed;color:#29251e;font:14px/1.6 system-ui,-apple-system,sans-serif;box-shadow:0 15px 70px #0007}.share-dialog::backdrop{background:#0009}.share-dialog p{margin:12px 0}.share-dialog textarea{box-sizing:border-box;width:100%;margin:8px 0;padding:10px;border:1px solid #b7a989;border-radius:7px;resize:vertical;font:16px/1.6 monospace;background:#fff;color:#25231f;overflow-wrap:anywhere}.share-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}.share-heading h2{font-size:18px}.share-heading button{font-size:20px}.share-build{margin:10px 0}.share-build>div{display:grid;grid-template-columns:110px 1fr;gap:8px;padding:5px;border-bottom:1px solid #dacfba}.share-build span{font-size:12px}.share-buttons{display:flex;gap:10px;justify-content:flex-end}.share-working{display:flex;gap:12px;align-items:center}.share-working progress{width:100%;accent-color:#087f8c}.share-spinner{width:24px;height:24px;flex:none;border:3px solid #d4c7af;border-top-color:#087f8c;border-radius:50%;animation:share-spin 1s linear infinite}@keyframes share-spin{to{transform:rotate(360deg)}}.share-post{display:inline-flex;align-items:center;padding:8px 11px;border-radius:7px;background:#24211e;color:#fff;text-decoration:none}.share-buttons{flex-wrap:wrap}.share-status{white-space:pre-wrap;overflow-wrap:anywhere}
.menu-panel{position:fixed;top:0;bottom:0;right:0;width:min(320px,86vw);padding:20px;align-content:start;border-radius:14px 0 0 14px;z-index:42;transform:translateX(105%);visibility:hidden;transition:transform .25s ease,visibility .25s;overflow:auto}.app-menu.is-open .menu-panel{transform:translateX(0);visibility:visible}.menu-scrim{position:fixed;inset:0;z-index:41;background:#0007;opacity:0;visibility:hidden;transition:opacity .25s,visibility .25s}.app-menu.is-open .menu-scrim{opacity:1;visibility:visible}.share-post[hidden]{display:none}.drawer-heading button{font-size:22px;min-width:44px;justify-content:center}.drawer-heading{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}.menu-toggle svg{display:block;flex:none}.slot.slot-flash{animation:slot-glow .5s ease-out}.slot.slot-flash:after{content:'';position:absolute;inset:0;border-radius:inherit;background:#fff5b1;pointer-events:none;animation:slot-light .5s ease-out forwards}.slot.slot-flash img{animation:slot-image .5s ease-out}@keyframes slot-glow{40%{box-shadow:0 0 18px #e8bf49;border-color:#bd8a00}}@keyframes slot-light{0%,100%{opacity:0}40%{opacity:.85}}@keyframes slot-image{0%{opacity:.2}45%{opacity:.2}100%{opacity:1}}@media(prefers-reduced-motion:reduce){.menu-panel,.menu-scrim{transition:none}.slot.slot-flash,.slot.slot-flash:after,.slot.slot-flash img{animation:none}.slot.slot-flash:after{display:none}}.share-dialog input{width:100%;padding:9px;margin:8px 0;background:white;font:16px sans-serif}
</style><div class="shell" data-tab="deck"><header class="top"><div class="brand"><img src="/common/images/bg_header.jpg" alt="Wonder.NET"><span>カード編集 拡張</span></div><small class="version">${VERSION}</small><button data-action="casts" id="cast-current">読み込み中…</button><div class="spacer"></div><div class="app-menu"><button class="menu-toggle" data-action="menu-toggle" aria-label="メニュー" aria-expanded="false"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button><div class="menu-scrim" data-action="menu-close"></div><div class="menu-panel" inert><div class="drawer-heading"><strong>メニュー</strong><button data-action="menu-close" aria-label="メニューを閉じる">×</button></div><small>ビルドの共有</small><button data-action="share-export"><span aria-hidden="true">↗</span><span>エクスポート<small>共有コードを作成</small></span></button><button data-action="share-import"><span aria-hidden="true">↙</span><span>インポート<small>コードから構成を反映</small></span></button><hr><button data-action="reload"><span aria-hidden="true">↻</span>再読込</button><button data-action="close"><span aria-hidden="true">×</span>閉じる</button></div></div></header><div id="update-notice" class="status" role="status" hidden><span id="update-text"></span> <a href="https://satokoyo.github.io/wlw/" target="_blank" rel="noopener noreferrer">導入ページを開く</a> <button data-action="update-latest">最新版で表示し直す</button></div><div id="status" class="status" role="status" aria-live="polite">カード情報を読み込み中…</div><nav class="mobile-nav"><button data-action="tab" data-value="deck" class="active">デッキ</button><button data-action="tab" data-value="catalog">カード一覧</button></nav><main class="layout"><section class="pane deck" aria-label="現在のデッキ"></section><section class="pane catalog" aria-label="カード一覧"><h2 id="target">編集する枠を選択</h2><div class="toolbar"><input type="search" id="search" placeholder="カード名・効果を検索" aria-label="カード名・効果を検索"></div><nav id="category-tabs" class="category-tabs" role="tablist" aria-label="カードカテゴリ"></nav><details class="filters"><summary>絞り込み条件</summary><div class="toolbar"><label><input type="checkbox" data-filter="recommended">おすすめ限定</label><small>Lv.昇順 → レアリティ降順</small><button data-action="clear">全解除</button></div><div id="filter-controls"></div></details><div class="result-summary"><strong id="count">0枚</strong><span class="conditions" id="conditions"></span></div><section id="recommendations" aria-label="セット中・おすすめカード" hidden><h3 class="group-heading">セット中・おすすめ</h3><div class="grid" id="recommend-grid"></div></section><h3 class="group-heading other">カード一覧</h3><div class="grid" id="card-grid"></div><button class="more" data-action="more">さらに表示</button></section><div class="detail-backdrop" data-action="detail-close"></div><aside class="pane detail" aria-label="カード詳細"></aside></main><div class="cast-picker" hidden><div class="toolbar"><strong>キャストを選択</strong><button data-action="casts-close">閉じる</button></div><div class="cast-grid"></div></div></div>`;
  const $=s=>root.querySelector(s), $$=s=>[...root.querySelectorAll(s)];
  let engine, filter=defaultFilter(), visible=48, castList=[], catalog=new Map(), lastSlot='', lastCast='', observer, booting=false;
  let paintedCast='',paintedSuccess=0,paintedSlots=new Map();
  let listRef, listFilter='', filteredCache=[], drawn=0, deckRenderKey='', searchTimer;
  const img=c=>'/common/img_card_thum/'+({skill:'skill',mskill:'master',assist:'assist',soul:'soul'}[c.kind] || 'assist')+'/'+c.id+'.png';
  const overlap=c=>c.overlap==null?'':c.overlap>=10?('MAX'+(c.kind==='skill' && c.overlap>10?' ＋'+(c.overlap>=30?'MAX':c.overlap-10):'')):('+'+c.overlap);
  function show(){host.style.display='block';}
  function message(text,error){$('#status').textContent=text;$('#status').classList.toggle('error',!!error);}
  let shareData=null,sharePromise=null,shareBusy=false,sharePlan=null,shareExport=null;
  const shareDialog=document.createElement('dialog');shareDialog.className='share-dialog';root.append(shareDialog);
  const shareMessage=message=>{const p=shareDialog.querySelector('.share-status');if(p)p.textContent=message;};
  function shareFrame(title,body){shareDialog.innerHTML=`<div class="share-heading"><h2>${esc(title)}</h2><button data-action="share-close" aria-label="モーダルを閉じる">×</button></div>${body}<p class="share-status" role="status" aria-live="polite"></p>`;if(!shareDialog.open)shareDialog.showModal();}
  function setShareBusy(busy){shareBusy=busy;shareDialog.setAttribute('aria-busy',String(busy));shareDialog.querySelectorAll('button,textarea,input').forEach(el=>el.disabled=busy);}
  shareDialog.addEventListener('cancel',ev=>{if(shareBusy)ev.preventDefault();});
  async function getShareData(){
    if(shareData)return shareData;if(sharePromise)return sharePromise;
    sharePromise=(async()=>{const ctl=new AbortController();aborts.add(ctl);const timer=setTimeout(()=>ctl.abort(),15000);try{
      const res=await fetch('https://satokoyo.github.io/wlw/share-cards-1.json',{credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal});if(!res.ok)throw Error('共有辞書の取得に失敗しました');shareData=validateShareDictionary(await res.json());return shareData;
    }finally{clearTimeout(timer);aborts.delete(ctl);sharePromise=null;}})();return sharePromise;
  }
  async function openShare(mode){
    if(!engine || engine.locked || engine.loading || shareBusy)return;
    $('.app-menu').open=false;sharePlan=null;
    if(mode==='import'){shareFrame('ビルドをインポート','<label>共有コード<textarea id="share-code" rows="3" spellcheck="false" placeholder="W3…"></textarea></label><p>キャスト・構成を確認してから反映します。未所持カードは空欄にします。</p><button class="primary" data-action="share-preview">構成を確認</button>');shareDialog.querySelector('textarea').focus();return;}
    shareFrame('ビルドをエクスポート','<p>サーバーの最新構成から共有コードを作成しています…</p>');setShareBusy(true);
    try{const cast=engine.cast,data=await getShareData(),deck=await api.deck(cast),code=encodeBuild(cast,slotsOf(deck),data);shareExport={cast,slots:slotsOf(deck),data};
      const name=engine.castName||castList.find(c=>c.id===cast)?.name||'キャスト '+cast;
      shareFrame('ビルドをエクスポート',`<h3>${esc(name)}</h3><label>ビルド名（最大6文字）<input id="build-name" placeholder="例：全国用" autocomplete="off"></label><label>共有コード<textarea id="share-code" readonly rows="3" spellcheck="false">${code}</textarea></label><div class="share-buttons"><button class="primary" data-action="share-copy">コードをコピー</button><a class="share-post" href="${esc(sharePostURL(name,code))}" target="_blank" rel="noopener noreferrer">Xで投稿</a></div><p>通常デッキと解放済みリザーブを共有します。強化値・アカウント情報は含みません。</p>`);
    }catch(e){shareMessage(e.message);}finally{setShareBusy(false);}
  }
  async function previewShare(){
    const code=shareDialog.querySelector('#share-code').value;setShareBusy(true);sharePlan=null;
    try{const build=decodeBuild(code,await getShareData());if(!castList.some(c=>c.id===build.cast))throw Error('このアカウントで利用できるキャストではありません');
      sharePlan={build};
      const name=castList.find(c=>c.id===build.cast)?.name||'キャスト '+build.cast;
      shareFrame('インポート内容の確認',`<h3>${esc(name)} · ${esc(build.name||'無題')}</h3><div class="share-build">${build.slots.map(s=>`<div><span>${esc(slotLabel(s))}</span><b>${esc(s.card?.name||'空欄')}</b></div>`).join('')}</div><p>まだ公式サーバーへ確認していません。「反映」後に所持・解放枠を確認し、未所持は空欄、未解放枠はスキップします。コードにない枠は原則維持しますが、カードの移動元は空欄になります。</p><p>保存結果を確認後、1秒待って次を実行します。途中停止までに完了した変更は残ります。</p><div class="share-buttons"><button data-action="share-close">キャンセル</button><button class="primary" data-action="share-run">この構成を反映</button></div>`);
    }catch(e){shareMessage(e.message);}finally{setShareBusy(false);}
  }
  async function runShare(){
    if(!sharePlan || shareBusy)return;const build=sharePlan.build;sharePlan=null;setShareBusy(true);
    const unload=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',unload);
    shareFrame('ビルドを反映中','<div class="share-working"><span class="share-spinner" aria-hidden="true"></span><progress max="'+1+'" value="0"></progress></div><p>サーバー負荷を避けるため、保存を1秒間隔で分割実行しています。この画面を開いたままお待ちください。</p>');setShareBusy(true);
    const before=engine.successes;
    try{const plan=await prepareImport(api,build,catalog,(n,total)=>shareMessage(`所持・解放枠を確認中 ${n} / ${total}`),()=>new Promise(r=>setTimeout(r,300)));shareDialog.querySelector('progress').max=Math.max(1,plan.operations.length);await applyImport(engine,plan,(n,total,waiting)=>{shareDialog.querySelector('progress').value=n;shareMessage(`${n} / ${total} 保存確認済み${waiting?' · 次の保存まで待機中':' · 処理中'}`);},()=>new Promise(r=>setTimeout(r,1000)));
      shareFrame('インポート完了','<p>サーバーの構成と全枠を照合しました。</p><button data-action="share-close">閉じる</button>');
    }catch(e){shareFrame('インポートを停止しました',`<p>${esc(e.message)}</p><p>${engine.successes-before}回の保存は反映済みです。自動で再送しません。${engine.uncertain?'モーダルを閉じ、再照合してください。':'最新の構成を確認してからやり直してください。'}</p><button data-action="share-close">閉じる</button>`);}
    finally{window.removeEventListener('beforeunload',unload);setShareBusy(false);render();}
  }

  const drawer=$('.app-menu');Object.defineProperty(drawer,'open',{get(){return this.classList.contains('is-open');},set(value){this.classList.toggle('is-open',!!value);this.querySelector('.menu-toggle').setAttribute('aria-expanded',String(!!value));this.querySelector('.menu-panel').inert=!value;if(value)this.querySelector('.drawer-heading button').focus();}});
  function setTab(tab){$('.shell').dataset.tab=tab;$$('[data-action=tab]').forEach(b=>b.classList.toggle('active',b.dataset.value===tab));}
  function filterUI(){
    const row=(key,title,values)=>`<div class="filter-row"><strong>${title}</strong>${Object.entries(values).map(([v,t])=>`<label class="check"><input type="checkbox" data-filter="${key}" value="${v}" ${filter[key]?.includes(v)?'checked':''} ${key==='effects' && Object.hasOwn(CUSTOM_EFFECTS,v)?'data-custom-effect disabled title="独自能力データを読み込み中"':''}>${esc(t)}</label>`).join('')}</div>`;
    $('#filter-controls').innerHTML=row('kind','カード種別',{skill:'通常スキル',mskill:'マスタースキル',assist:'アシスト',soul:'ソウル'})+row('level','使用レベル',{1:1,2:2,3:3,4:4,5:5,6:6,7:7})+row('rarity','レアリティ',RARITY)+row('effects','上昇能力',EFFECTS)+`<div class="filter-row"><strong>能力の条件</strong><select id="effect-mode" aria-label="上昇能力の条件"><option value="all">すべて含む</option><option value="any">いずれか含む</option></select></div>`+row('versions','バージョン等',VERSIONS)+`<div class="filter-row"><label for="errata-date"><strong>エラッタ・調整日</strong></label><select id="errata-date" aria-label="エラッタ・調整日" disabled><option value="">すべて</option></select></div>`+`<div class="filter-row"><label class="check"><input type="checkbox" data-filter="proper">選択キャストの専用アシスト</label></div>`;
  }
  let latestRelease=null, updatePending=false, updateCheckedAt=0, updateChecking=false;
  let referenceData=null, referenceMap=new Map(), referenceState='読込中', referenceLevel=8, referenceActive=true;
  const refNumber=n=>(n>=0?'+':'')+Number(n.toFixed(2));
  const referenceCastContext=()=>{const castName=castList.find(c=>c.id===engine?.cast)?.name || engine?.castName;return {castName,role:referenceData?.castRoles?.[castName]};};
  function referenceLine(c){
    if(!['assist','soul'].includes(c.kind))return '';
    const row=referenceFor(c,referenceMap);
    if(!row && referenceState!=='取得済み')return '参考値 '+referenceState;
    return Object.entries(STAT_LABELS).map(([key,label])=>{
      const v=referenceValue(row?.stats[key],c,referenceActive,referenceCastContext(),key),n=v.value;
      return label+(Number.isFinite(n)?(v.historical?'†':'')+(v.approximate?'≈':'')+refNumber(n):'?');
    }).join(' / ');
  }
  function referenceDetail(c){
    if(!['assist','soul'].includes(c.kind))return '';
    const row=referenceFor(c,referenceMap);
    return `<section class="reference"><strong>ステータス参考値（Wiki掲載値）</strong><p>強化値別の記載がある項目のみ補正。実際の威力ではありません。</p>${Object.entries(STAT_LABELS).map(([key,label])=>{
      const v=row?.stats[key],normal=referenceValue(v,c,false,referenceCastContext(),key),special=referenceValue(v,c,true,referenceCastContext(),key),unit='';
      return `<p><b>${label}</b> 通常 ${Number.isFinite(normal.value)?(normal.historical?'旧掲載値 ':'')+(normal.approximate?'約':'')+refNumber(normal.value)+unit:'？'} ／ 特殊込み ${Number.isFinite(special.value)?(special.historical?'旧掲載値 ':'')+(special.approximate?'約':'')+refNumber(special.value)+unit:'？'}${normal.noImpact?'<br>公式効果文にこの能力への影響なし':''}${v && (v.reviewedVersion || (!c.errata && !balanceIndex.get(c.id)?.unknownActive.includes(key)))?`<br>${esc((v.note || '追加条件の記載なし').replace(/[％%]/g,''))}${normal.calibrated?' · 所持強化値の記載あり':''} · <a href="${v.report==='https://x.com/Valefor_game/status/2128048230160380055'?v.report:referenceData.sources[v.source]}" target="_blank" rel="noopener noreferrer">出典</a>`:''}</p>`;
    }).join('')}<p>確認日 ${esc(referenceData?.reviewedAt || '—')}。能力への言及がなければ0。数値不明は最後の掲載値を使用し、旧値は区別します。</p></section>`;
  }
  function referenceDeck(e){
    const values=referenceTotals(e.slots,catalog,referenceMap,referenceLevel,referenceActive,referenceCastContext().castName,referenceCastContext().role);
    return `<section class="reference"><strong>装備の掲載値小計（参考）</strong><div>${Object.entries(values).map(([k,v])=>`${STAT_LABELS[k]} ${v.known?(v.approximate?'≈':'')+refNumber(v.value):'—'} <small>不明${v.unknown}枚${v.calibrated?' · 強化値対応'+v.calibrated+'枚':''}${v.historical?' · 旧値'+v.historical+'枚':''}</small>`).join('<br>')}</div><details><summary>計算条件・注意</summary><label>想定Lv <select id="reference-level">${Array.from({length:8},(_,i)=>`<option ${referenceLevel===i+1?'selected':''}>${i+1}</option>`).join('')}</select></label><label><input id="reference-active" type="checkbox" ${referenceActive?'checked':''}>特殊効果の最大成長・条件達成を仮定</label><p>Wiki掲載値の比較用。記載のない強化値は未補正。装備条件・MSカテゴリ・専用ロールは対応項目のみ判定。≈は概算を含む小計。†は修正後の数値が未判明のため最後の掲載値を使用。影響なしを公式効果文で確認できた項目は0。${referenceActive?'成長型は最大値を使用。森の内外など相反する条件を含む個別最大の小計であり、全効果が同時発動する実戦値ではありません。戦闘条件を仮定しますが、装備条件の不足は除外し、発動する低下効果も差し引きます。':'通常値と対応する装備条件が成立する効果を集計。'}リザーブ・キャスト基礎値・バフ・未収録の増減は含みません。能力間で尺度が異なるため、SS・DS・スキル同士は合算しません。</p><p>${esc(referenceState)} · ${esc(referenceData?.reviewedAt || '')}</p></details></section>`;
  }
  async function loadReference(file='reference-stats-1.5.10.json'){
    const ctl=new AbortController();aborts.add(ctl);const timer=setTimeout(()=>ctl.abort(),12000);
    try{
      const response=await fetch('https://satokoyo.github.io/wlw/'+file,{credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal});
      if(!response.ok)throw Error('HTTP '+response.status);
      const data=await response.json(),index=referenceIndex(data),effects=effectFilterIndex(data.effectFilters),revisions=cardErrataIndex(data.errata);
      // Only fixed, reviewed source links may be rendered.
      for(const page of [939,778,788,769,945,1005,984,450,556])if(data.sources?.[page]!==`https://w.atwiki.jp/wlws/pages/${page}.html`)throw Error('出典が不正です');
      if(!host.isConnected)return;
      balanceIndex=new Map(data.balance.cards.map(row=>[row.id,{...row,date:data.balance.date,version:data.balance.version}]));
      referenceData=data;referenceMap=index;customEffectIndex=effects;errataIndex=revisions;referenceState='取得済み';
      for(const [id,c] of catalog)catalog.set(id,applyCardErrata(c));
      if(engine){engine.cards=engine.cards.map(c=>applyCardErrata(c));engine.rankings=engine.rankings.map(c=>applyCardErrata(c));engine.currentDetail=applyCardErrata(engine.currentDetail);engine.selected=applyCardErrata(engine.selected);if(engine.allowed)engine.allowed=new Map([...engine.allowed].map(([id,c])=>[id,applyCardErrata(c)]));}
      const changes=[...revisions.values(),...balanceIndex.values()];
      $('#errata-date').innerHTML='<option value="">すべて</option><option value="any">収録済みの変更すべて</option>'+[...new Set(changes.map(r=>r.date))].sort().reverse().map(date=>`<option value="${date}">${date.replaceAll('-','/')}（${esc([...new Set(changes.filter(r=>r.date===date).map(r=>r.version))].join(' / '))}）</option>`).join('');$('#errata-date').value=filter.errataDate;$('#errata-date').disabled=false;updateNotice();
    }catch(err){referenceState='取得できません（カード編集は利用できます）';}
    finally{clearTimeout(timer);aborts.delete(ctl);if(host.isConnected){$$('[data-custom-effect]').forEach(el=>{el.disabled=referenceState!=='取得済み';el.title=el.disabled?'独自能力データを取得できません。メニューから再読込してください。':'条件付き・固有の上昇効果を含みます';});deckRenderKey='';listRef=null;render();}}
  }

  function updateNotice(){
    const show=latestRelease && newerRelease(VERSION,latestRelease,referenceData?.dataRevision);
    $('#update-notice').hidden=!show;
    if(show)$('#update-text').textContent='新しい公開版・データがあります（v'+latestRelease.version+'）';
    $('[data-action=update-latest]').disabled=!!(updatePending || shareBusy || engine?.locked || engine?.loading);
  }
  async function checkUpdate(force=false){
    if(updateChecking || (!force && Date.now()-updateCheckedAt<300000))return;
    updateChecking=true;updateCheckedAt=Date.now();
    const ctl=new AbortController();aborts.add(ctl);const timer=setTimeout(()=>ctl.abort(),8000);
    try{const r=await fetch('https://satokoyo.github.io/wlw/release.json',{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:ctl.signal});if(r.ok){const release=validateRelease(await r.json());if(host.isConnected){latestRelease=release;updateNotice();}}}catch{}finally{clearTimeout(timer);aborts.delete(ctl);updateChecking=false;}
  }
  async function updateLatest(){
    if(!latestRelease || updatePending || shareBusy || engine?.locked || engine?.loading)return;
    // The versioned script validates and closes the old UI only after it loads.
    // A failed download leaves the current editor intact.
    if(latestRelease.version===VERSION){await loadReference(latestRelease.reference);return;}
    updatePending=true;updateNotice();host.inert=true;
    const script=document.createElement('script');script.src='https://satokoyo.github.io/wlw/'+latestRelease.script;script.integrity=latestRelease.integrity;script.crossOrigin='anonymous';script.referrerPolicy='no-referrer';
    const finish=()=>{clearTimeout(timer);script.remove();updatePending=false;host.inert=false;if(host.isConnected)updateNotice();};
    script.onload=()=>{finish();if(host.isConnected)message('最新版への切り替えが完了しませんでした。導入ページから再登録してください',true);};
    script.onerror=()=>{finish();message('最新版を取得できませんでした。現在の画面で続けられます',true);};
    const timer=setTimeout(()=>{script.onload=script.onerror=null;finish();if(host.isConnected)message('最新版の読込がタイムアウトしました。通信を確認してください',true);},20000);document.head.append(script);
  }
  function renderDeck(e,busy){
    const group=(type,label,cls='')=>!e.slots.some(s=>s.type===type && (type!=='reserve'||s.editable))?'':`<section class="deck-group ${cls}" aria-label="${label}"><h3 class="section">${label}</h3><div class="slot-grid">${e.slots.filter(s=>s.type===type && !(s.type==='skill' && s.slot===0) && (type!=='reserve'||s.editable)).map(s=>{
      const c=catalog.get(s.id) || e.rankings.find(c=>c.id===s.id) || {id:s.id,name:s.id?'名称未取得':'未設定',kind:s.kind};
      const condition=['assist','soul'].includes(s.type)?equipmentStars(c,e.deck,catalog):{stars:'',title:''};
      return `<button class="slot ${sameSlot(s,e.slot)?'active':''}" data-action="slot" data-value="${slotKey(s)}" title="${esc(slotLabel(s)+'：'+c.name+(condition.title?'\n'+condition.title:''))}" aria-label="${esc(slotLabel(s)+'：'+c.name+(condition.title?' '+condition.title:''))}" ${busy?'disabled':''}>${s.id?`<img src="${img(c)}" alt="">`:'<span class="empty-slot">空き</span>'}${s.type==='assist' && s.slot===9?'<span class="restriction">6+</span>':''}<b>${condition.stars?`<span class="condition-stars">${condition.stars}</span>`:''}${esc(c.name)}</b></button>`;
    }).join('')}</div></section>`;
    $('.deck').innerHTML='<div class="deck-row">'+group('skill','スキル')+group('mskill','マスター','single')+'</div><div class="deck-row equipment">'+group('assist','アシスト')+group('soul','ソウル','single')+'</div>'+group('reserve','リザーブ','reserve')+referenceDeck(e)+'<p class="foot">★装備条件成立／☆不足／？未判定<br>各カードの使用可能Lv到達時の構成判定<br>カード画像・データ ©SEGA</p>';
  }
  function renderCategoryTabs(){
    const keys=[...new Set(engine.cards.map(categoryKey))].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
    const current=['all',...keys];
    if(!current.includes(filter.categoryTab))filter.categoryTab='all';
    const tabs=$('#category-tabs'), key=current.join('|')+'|'+filter.categoryTab;
    if(tabs.dataset.key===key)return;
    tabs.dataset.key=key;
    tabs.innerHTML=current.map(k=>`<button role="tab" aria-selected="${filter.categoryTab===k}" data-action="category" data-value="${esc(k)}">${esc(k==='all'?'すべて':categoryName(k))}</button>`).join('');
  }
  function render(){
    if(!engine)return;
    const e=engine, busy=e.locked;
    $$('.cast-grid button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===e.cast)));
    const cast=castList.find(c=>c.id===e.cast);$('#cast-current').textContent=(cast && cast.name)||e.castName||('キャスト '+e.cast);
    updateNotice();$('#cast-current').disabled=busy;$$('[data-action=reload],[data-action=close],[data-action=share-export],[data-action=share-import]').forEach(b=>b.disabled=busy);
    message((e.error?e.error+' ｜ ':'')+e.status,!!e.error);
    if(e.uncertain){const b=document.createElement('button');b.textContent='保存結果を再照合';b.dataset.action='reconcile';b.disabled=e.pending;b.className='reconcile';$('#status').append(' ',b);}
    const deckKey=e.deck?deckSignature(e.deck)+'|'+e.cast+'|'+(e.slot?slotKey(e.slot):'')+'|'+busy+'|'+e.loading:'';
    if(e.deck && deckKey!==deckRenderKey){
      deckRenderKey=deckKey;
      const continuing=$$('.slot-flash').map(el=>el.dataset.value);
      const flash=e.cast===paintedCast&&e.successes>paintedSuccess?e.slots.filter(s=>paintedSlots.has(slotKey(s))&&paintedSlots.get(slotKey(s))!==s.id).map(slotKey):[];
      renderDeck(e,busy);
      for(const key of new Set([...flash,...continuing])){const el=$$('[data-action=slot]').find(el=>el.dataset.value===key);if(el){el.classList.add('slot-flash');el.addEventListener('animationend',()=>el.classList.remove('slot-flash'),{once:true});}}
      paintedCast=e.cast;paintedSuccess=e.successes;paintedSlots=new Map(e.slots.map(s=>[slotKey(s),s.id]));
    }else if(!e.deck){deckRenderKey='';$('.deck').innerHTML='<div class="empty">'+esc(e.loading?'デッキを読み込み中…':'再読込してください')+'</div>';}
    const key=e.slot?slotKey(e.slot):'';
    if(lastCast!==e.cast || lastSlot!==key){filter.categoryTab='all';visible=48;$('.catalog').scrollTop=0;$('.detail').classList.remove('open');$('.detail-backdrop').classList.remove('open');lastCast=e.cast;lastSlot=key;}
    $('#target').textContent=e.slot?slotLabel(e.slot):'編集する枠を選択';
    if(!e.loading)renderCategoryTabs();
    renderCards();renderDetail();
  }
  function cardMarkup(c,e){
    const unavailable=unavailableReason(c);
    const equipped=e.slots.some(s=>s.id===c.id);
    const current=e.current?.id===c.id;
    const otherSlot=e.slots.find(s=>s.id===c.id);
    const state=!c.owned?'未所持':unavailable?'情報未取得':c.viewOnly && !equipped?'閲覧用':'';
    const stats=[c.kind!=='mskill' && c.level?'Lv.'+c.level:'',RARITY[c.rarity]||'',c.owned?overlap(c):''].filter(Boolean).join(' · ');
    return `<button class="card ${e.selected?.id===c.id?'selected':''} ${equipped?'equipped':''} ${unavailable?'unowned':''}" data-action="card" data-value="${c.id}" aria-pressed="${e.selected?.id===c.id}" aria-label="${esc(c.name)}${unavailable?'（'+esc(unavailable)+'）':'の詳細'}${equipped?'（装備中）':''}" title="${esc(unavailable || c.name+' / '+cardCategoryText(c)+' / '+stats)}" >${current?'<span class="rank">セット中</span>':c.rank?`<span class="rank">おすすめ ${c.rank}</span>`:otherSlot?`<span class="rank">${esc(slotLabel(otherSlot))}に装備中</span>`:''}<span class="card-art"><span class="card-check" aria-hidden="true" title="装備中">✅</span><img loading="lazy" decoding="async" src="${img(c)}" alt=""></span><span class="card-caption"><b>${esc(c.name)}</b><span class="meta category">${esc(cardCategoryText(c))}</span><span class="meta">${esc([stats,state].filter(Boolean).join(" · "))}</span><span class="meta ref-line">${esc(referenceLine(c))}</span></span></button>`;
  }
  function renderCards(){
    if(!engine)return;
    const e=engine, cacheKey=JSON.stringify(filter)+'|'+e.cast+'|'+e.loading+'|'+(e.current?.id || '')+'|'+(e.slot?slotKey(e.slot):'');
    const changed=listRef!==e.cards || listFilter!==cacheKey || visible<drawn;
    if(changed){listRef=e.cards;listFilter=cacheKey;filteredCache=e.loading?[]:filterCards(e.cards,filter,e.cast);drawn=0;$('#card-grid').replaceChildren();const recommended=leadingCards(filteredCache,e.loading || !matchesChangeDate(e.currentDetail,filter.errataDate) || (filter.rarity.length && !filter.rarity.includes(String(e.currentDetail?.rarity)))?null:e.currentDetail,e.slots);$('#recommendations').hidden=!recommended.length;$('#recommend-grid').innerHTML=recommended.map(c=>cardMarkup(c,e)).join('');}
    const list=filteredCache;
    $('#count').textContent=e.loading?'読み込み中…':list.length+'枚';
    const tags=[];if(filter.q)tags.push('検索：'+filter.q);
    for(const k of ['kind','level','rarity','versions','effects'])for(const v of filter[k])tags.push(({kind:LABEL,category:CAT,rarity:RARITY,versions:VERSIONS,effects:EFFECTS}[k]||{})[v] || 'Lv.'+v);
    if(filter.categoryTab!=='all')tags.push(categoryName(filter.categoryTab));
    if(filter.errataDate)tags.push('エラッタ：'+(filter.errataDate==='any'?'収録済みすべて':filter.errataDate.replaceAll('-','/')));
    if(filter.proper)tags.push('選択キャスト専用');if(filter.recommended)tags.push('おすすめ限定');
    $('#conditions').textContent=tags.length?tags.join(' ／ '):'すべての公式候補 ＋ おすすめ（閲覧用を含む）';
    const end=Math.min(visible,list.length);
    if(end>drawn){
      let markup='';
      for(let i=drawn;i<end;i++){
        const c=list[i],prev=list[i-1];
        if(!prev || cardGroup(prev)!==cardGroup(c))markup+=`<h4 class="level-heading">${esc(levelLabel(c))}</h4>`;
        markup+=cardMarkup(c,e);
      }
      $('#card-grid').insertAdjacentHTML('beforeend',markup);drawn=end;
    }
    if(!list.length && changed)$('#card-grid').innerHTML='<p class="empty">'+(e.loading?'候補を読み込み中…':'条件に合うカードがありません')+'</p>';
    $('.more').hidden=visible>=list.length;$('.more').textContent='さらに48枚表示（'+Math.min(visible,list.length)+' / '+list.length+'）';
  }
  function renderDetail(){
    const e=engine,c=e.selected,detail=$('.detail');
    if(!c){detail.innerHTML='<div class="detail-title"><h2>カードの効果</h2><button data-action="detail-close">閉じる</button></div><div class="empty">デッキの枠、または一覧のカードを選んでください。</div>';return;}
    const balance=balanceIndex.get(c.id);
    const why=e.reason(c), current=e.current;
    const equipped=e.slots.filter(s=>s.id===c.id).map(slotLabel);
    detail.innerHTML=`<div class="detail-title"><h2>${esc(c.name)}</h2><button data-action="detail-close">閉じる</button></div><div class="detail-summary"><img class="portrait" src="${img(c)}" alt="${esc(c.name)}"><div class="data"><span>${esc(LABEL[c.kind])}</span>${c.level?`<span>使用可能 Lv.${c.level}</span>`:''}${c.rarity?`<span>${RARITY[c.rarity]||c.rarity}</span>`:''}<span>強化 ${esc(overlap(c))}</span>${c.mp!=null?`<span>MP ${c.mp}</span>`:''}${c.uses!=null?`<span>使用回数 ${c.uses}</span>`:''}${c.first!=null?`<span>初回CT ${c.first}</span>`:''}${c.next!=null?`<span>再使用CT ${c.next}</span>`:''}</div></div><div class="detail-body">${balance?`<p><strong>Ver.${esc(balance.version)} 調整</strong><br>${esc(balance.note)}</p>`:''}${equipped.length?`<p class="muted">装備中：${esc(equipped.join(' ／ '))}</p>`:''}${c.errata?`<p class="muted errata-note">エラッタ ${esc(c.errata.date.replaceAll('-','/'))} · Ver.${esc(c.errata.version)}${new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'})<c.errata.date?'（適用予定の内容）':''}<br>未確認の補正値は？で表示します。</p>`:''}<div class="effect">${c.effect?effectHTML(c.effect):esc(c.previewStatus || '効果情報は未取得です。')}</div>${c.peculiar.map(r=>`<p class="muted">固有効果：${esc(r.na)}のみ適用</p>`).join('')}${c.boosts.length?`<p class="muted">強化対象：${esc(c.boosts.join('・'))}</p>`:''}${referenceDetail(c)}${acquisitionHTML(c,referenceData?.acquisition)}</div><div class="actions"><p class="reason">${esc(why || (c.equipped?'他枠に装備中です。公式の入れ替え処理で構成を更新します。':slotLabel(current)+'にセットします'))}</p><button class="primary" data-action="save" ${why?'disabled':''}>この枠にセット</button>${current?.editable && current.id?`<button data-action="remove" ${e.locked||e.loading?'disabled':''}>この枠のカードをはずす</button>`:''}</div>`;
  }
  let publicPreviewPromise=null;
  async function publicPreviewIndex(){
    if(!publicPreviewPromise)publicPreviewPromise=(async()=>{
      const ctl=new AbortController();aborts.add(ctl);const timer=setTimeout(()=>ctl.abort(),12000);
      try{
        const response=await fetch('/rankdata/cardlist.json',{credentials:'omit',signal:ctl.signal});
        if(!response.ok)throw Error('効果情報を取得できません');
        const data=await response.json();if(!Array.isArray(data))throw Error('効果情報の形式が異なります');
        const index=new Map();for(const group of data)for(const card of group.data || []){
          const id=String(card.ci || '').match(/(?:^|\/)([a-f\d]{32})\.png$/i)?.[1];
          if(id && typeof card.te==='string')index.set(id,{name:card.na,effect:card.te});
        }
        return index;
      }finally{clearTimeout(timer);aborts.delete(ctl);}
    })().catch(error=>{publicPreviewPromise=null;throw error;});
    return publicPreviewPromise;
  }
  async function chooseCard(id){
    if(!engine || engine.loading || engine.locked)return;
    const c=engine.currentDetail?.id===id?engine.currentDetail:engine.cards.find(c=>c.id===id);if(!c)return;
    engine.selected=c;renderDetail();$$('.card').forEach(b=>{const selected=b.dataset.value===id;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));});
    $('.detail').classList.add('open');$('.detail-backdrop').classList.add('open');$('.detail').scrollTop=0;
    if(!c.effect){
      const e=engine,ticket=e.epoch;c.previewStatus='効果を読み込み中…';renderDetail();
      try{
        const info=(await publicPreviewIndex()).get(id);
        if(e!==engine || e.disposed || ticket!==e.epoch || e.selected!==c)return;
        // Public metadata is for this preview only. Never change ownership or official eligibility.
        e.selected={...c,...info,previewStatus:info?'':'公開一覧に効果情報がありません。'};renderDetail();
      }catch(error){
        if(e===engine && !e.disposed && ticket===e.epoch && e.selected===c){c.previewStatus='効果を取得できませんでした。カードを選び直すと再試行します。';renderDetail();}
      }
    }
  }

  function close(){
    if(shareBusy)return;
    if(engine && !engine.dispose())return;
    document.removeEventListener('visibilitychange',updateOnVisible);aborts.forEach(c=>c.abort());observer?.disconnect();clearTimeout(searchTimer);host.remove();background.forEach(([el,inert])=>el.inert=inert);document.documentElement.style.overflow=oldOverflow;
    if(madeViewport)viewport.remove();else if(oldViewport==null)viewport.removeAttribute('content');else viewport.setAttribute('content',oldViewport);
    if(engine && engine.deck && typeof window.setCastCardData==='function'){
      document.querySelectorAll('[data-cast] a').forEach(a=>a.classList.toggle('on',a.parentElement.dataset.cast===engine.cast));
      const role=document.querySelector('[data-cast="'+engine.cast+'"]')?.className.match(/role_(\d)/)?.[1];
      if(role!=null && typeof window.rolesetting==='function')window.rolesetting(Number(role));
      window.setCastCardData(Number(engine.cast));
    }
    delete window.__wonderDeck;
  }
  window.__wonderDeck={version:VERSION,show(){show();checkUpdate();},close,get state(){return engine;}};
  root.addEventListener('click',async event=>{
    const menu=$('.app-menu');
    if(!event.target.closest('.app-menu'))menu.open=false;
    const b=event.target.closest('[data-action]');if(!b || b.disabled)return;
    const action=b.dataset.action;
    if(action==='update-latest'){await updateLatest();return;}
    if(action==='menu-toggle'){menu.open=!menu.open;return;}
    if(action==='menu-close'){menu.open=false;menu.querySelector('.menu-toggle').focus();return;}
    if(shareBusy)return;
    if(action==='share-close'){shareDialog.close();return;}
    if(action==='share-export'||action==='share-import'){await openShare(action==='share-export'?'export':'import');return;}
    if(action==='share-preview'){await previewShare();return;}
    if(action==='share-run'){await runShare();return;}
    if(action==='share-copy'){try{await navigator.clipboard.writeText(shareDialog.querySelector('textarea').value);shareMessage('コピーしました');}catch(e){shareDialog.querySelector('textarea').select();shareMessage('コードを選択しました。コピーしてください');}return;}
    if(action==='close'){if(!engine?.locked && window.confirm('カード編集拡張を閉じますか？\n保存済みのカード設定はそのまま残ります。'))close();return;}
    if(action==='reload')menu.open=false;
    if(action==='detail-close'){$('.detail').classList.remove('open');$('.detail-backdrop').classList.remove('open');return;}
    if(action==='tab'){setTab(b.dataset.value);return;}
    if(action==='casts-close'){$('.cast-picker').hidden=true;return;}
    if(!engine){if(action==='reload')boot();return;}
    if(action==='casts' && !engine.locked){$('.cast-picker').hidden=!$('.cast-picker').hidden;return;}
    if(action==='cast' && !engine.locked){$('.cast-picker').hidden=true;setTab('deck');await engine.changeCast(b.dataset.value);return;}
    if(action==='reload' && !engine.locked){checkUpdate(true);if(referenceState.startsWith('取得できません'))loadReference();await engine.changeCast(engine.cast,engine.slot);return;}
    if(action==='slot'){const s=engine.slots.find(s=>slotKey(s)===b.dataset.value);if(engine.locked)return;setTab('catalog');await engine.chooseSlot(s);return;}
    if(action==='category'){filter.categoryTab=b.dataset.value;visible=48;$('.catalog').scrollTop=0;renderCategoryTabs();renderCards();return;}
    if(action==='card'){chooseCard(b.dataset.value);return;}
    if(action==='save'){await engine.save(engine.selected?.id);return;}
    if(action==='remove'){await engine.save('remove');return;}
    if(action==='reconcile' && !engine.pending){engine.pending=true;engine.emit();await engine.reconcile(false);engine.pending=false;engine.emit();return;}
    if(action==='clear'){filter=emptyFilter();$('#search').value='';$('#effect-mode').value='all';$('#errata-date').value='';$$('[data-filter]').forEach(el=>el.checked=false);visible=48;renderCategoryTabs();renderCards();return;}
    if(action==='more'){visible+=48;renderCards();}
  });
  root.addEventListener('input',ev=>{if(ev.target.id==='build-name' && shareExport){try{const c=encodeBuild(shareExport.cast,shareExport.slots,shareExport.data,ev.target.value);shareDialog.querySelector('#share-code').value=c;const link=shareDialog.querySelector('.share-post');link.href=sharePostURL(engine.castName||('キャスト '+shareExport.cast),c);link.hidden=false;shareDialog.querySelector('[data-action=share-copy]').disabled=false;shareMessage([...c].length+'文字');}catch(e){shareDialog.querySelector('#share-code').value='';shareDialog.querySelector('.share-post').hidden=true;shareDialog.querySelector('[data-action=share-copy]').disabled=true;shareMessage(e.message);}return;}if(ev.target.id==='search'){filter.q=ev.target.value;clearTimeout(searchTimer);searchTimer=setTimeout(()=>{visible=48;renderCards();},150);}});
  root.addEventListener('change',ev=>{
    if(ev.target.id==='reference-level'||ev.target.id==='reference-active'){if(ev.target.id==='reference-level')referenceLevel=Number(ev.target.value);else referenceActive=ev.target.checked;deckRenderKey='';listRef=null;render();$('.reference details')?.setAttribute('open','');return;}
    const el=ev.target,key=el.dataset.filter;
    if(key){if(key==='rarity')filter.keepUnknownRarity=false;if(Array.isArray(filter[key]))filter[key]=$$('[data-filter='+key+']:checked').map(e=>e.value);else filter[key]=el.checked;}
    if(el.id==='errata-date')filter.errataDate=el.value;
    if(el.id==='effect-mode')filter.effectMode=el.value;
    visible=48;renderCards();
  });
  root.addEventListener('keydown',ev=>{if(ev.key==='Tab'&&$('.app-menu').open){const items=$$('.menu-panel button:not(:disabled),.menu-panel a');const first=items[0],last=items[items.length-1];if(ev.shiftKey&&root.activeElement===first){ev.preventDefault();last.focus();}else if(!ev.shiftKey&&root.activeElement===last){ev.preventDefault();first.focus();}}if(ev.key==='Escape'){if(shareDialog.open)return;const menu=$('.app-menu');if(menu.open){menu.open=false;menu.querySelector('.menu-toggle').focus();return;}$('.detail').classList.remove('open');$('.detail-backdrop').classList.remove('open');$('.cast-picker').hidden=true;}});
  filterUI();
  observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting) && !$('.more').hidden){visible+=48;renderCards();}},{root:$('.catalog'),rootMargin:'150px'});observer.observe($('.more'));
  async function boot(){
    if(booting || !host.isConnected)return;booting=true;
    try{
      const q=new URLSearchParams(location.search);
      const selected=document.querySelector('[data-cast] a.on')?.parentElement.dataset.cast;
      const cast=resume?.cast || selected || (/^#\d+$/.test(location.hash)?location.hash.slice(1):q.get('cast')) || document.querySelector('#hcast')?.textContent.trim();
      if(cast==null || !/^\d+$/.test(cast))throw Error('表示中のキャストを特定できません');
      let castDoc=document;
      if(!document.querySelector('[data-cast]'))castDoc=new DOMParser().parseFromString(await request('/deck/index.html?cast='+cast,'text'),'text/html');
      for(const type of ['skill','assist','mskill']){
        const data=await request('/card/mycard?type='+type);if(!Array.isArray(data.card))throw Error('カード名を取得できません');
        data.card.forEach(r=>{const c=normalizeCard(r,type);if(validID(c.id))catalog.set(c.id,c);});
      }
      if(!host.isConnected)return;
      const names=new Map();for(const c of catalog.values())if(c.kind==='skill'){const m=effectText(c.effect).match(/【(.+?)専用スキル】/);if(m)names.set(c.cast,m[1]);}
      castList=[...castDoc.querySelectorAll('[data-cast]')].map(e=>({id:e.dataset.cast,name:names.get(e.dataset.cast)||('キャスト '+e.dataset.cast),image:e.querySelector('img')?.getAttribute('src')}));
      if(!castList.some(c=>c.id===cast))castList.push({id:cast,name:names.get(cast)||'キャスト '+cast});
      $('.cast-grid').innerHTML=castList.map(c=>`<button data-action="cast" data-value="${esc(c.id)}">${c.image?`<span class="cast-icon"><img src="${esc(new URL(c.image,location.href).href)}" alt=""></span>`:''}<span class="cast-name">${esc(c.name)}</span></button>`).join('');
      engine=new Engine(api,catalog,render);
      await engine.changeCast(cast,resume?.slot || (q.has('slot')?{type:q.get('type'),slot:Number(q.get('slot'))}:null));
    }catch(e){message(e.message,true);}finally{booting=false;}
  }
  boot();
  loadReference();
  function updateOnVisible(){if(document.visibilityState==='visible')checkUpdate();}
  document.addEventListener('visibilitychange',updateOnVisible);
  checkUpdate();
})();
