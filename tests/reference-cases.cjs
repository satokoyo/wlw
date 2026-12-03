const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {referenceIndex,referenceFor,referenceTotals,referenceValue,referenceCondition}=require('../src/wonder-deck.js');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const data=JSON.parse(read('data/reference-stats.json'));
test('reference data validates; all reviewed entries have fixed public source and finite values or null',()=>{
 const index=referenceIndex(data);assert.equal(index.size,new Set(data.cards.flatMap(r=>[r.name,...(r.aliases||[])].map(n=>r.kind+':'+n.normalize('NFKC').toLocaleLowerCase('ja').replace(/\s/g,'')))).size);
 assert.ok(data.cards.length>=180);
 for(const row of data.cards){assert.ok(referenceFor(row,index));for(const v of Object.values(row.stats)){assert.ok([939,778,788,769,945,1005,984,450,556].includes(v.source));assert.equal(v.strength ?? data.defaults.strength,'unspecified');}}
 assert.deepEqual({...JSON.parse(read('data/reference-stats.json')),acquisition:JSON.parse(read('data/acquisition.json')),effectFilters:JSON.parse(read('data/effect-filters.json')),errata:JSON.parse(read('data/card-errata.json'))},((({dataRevision,...content})=>content)(JSON.parse(read('dist/reference-stats-1.5.10.json')))));
});
test('exact name binding normalizes widths and whitespace, separates kinds and refuses ambiguity',()=>{
 const index=referenceIndex(data);
 assert.ok(referenceFor({name:'戦隊頭目　ゼクス',kind:'soul'},index));
 assert.equal(referenceFor({name:'戦隊頭目 ゼクス',kind:'assist'},index),undefined);
 assert.equal(referenceFor({name:'ゼクス',kind:'soul'},index),undefined);
 const duplicate=referenceIndex({...data,cards:[data.cards[0],data.cards[0]]});
 assert.equal(referenceFor(data.cards[0],duplicate),null);
});
test('totals exclude reserve and inactive levels; missing stats are unknown, never zero',()=>{
 const index=referenceIndex(data),catalog=new Map([['a',{name:'神光の七星剣',kind:'assist',level:4,rarity:3}],['s',{name:'戦隊頭目 ゼクス',kind:'soul',level:1}]]);
 const slots=[{id:'a',type:'assist'},{id:'s',type:'soul'},{id:'a',type:'reserve'}];
 let total=referenceTotals(slots,catalog,index,3,false);assert.equal(total.ss.value,0);assert.equal(total.ss.unknown,0);
 total=referenceTotals(slots,catalog,index,8,false);assert.equal(total.ds.value,9.8);assert.equal(total.ds.unknown,0);
 total=referenceTotals(slots,catalog,index,8,true);assert.equal(total.ds.value,20);assert.equal(total.ss.value,7.5);
 assert.equal(total.skill.value,10);
});
test('special inclusive DS values replace base; negative numbers survive and partial data remains unknown',()=>{
 const row={name:'test',kind:'assist',stats:{ds:{base:10,active:15},ss:{base:-2,active:-4},skill:{base:null,active:null}}};
 const index=referenceIndex({schemaVersion:1,cards:[row]}),slots=[{type:'assist',id:'x'}],catalog=new Map([['x',{...row,level:1}]]);
 const result=referenceTotals(slots,catalog,index,8,true);assert.equal(result.ds.value,15);assert.equal(result.ss.value,-4);assert.equal(result.skill.unknown,1);
 catalog.get('x').level=undefined;assert.equal(referenceTotals(slots,catalog,index).ds.unknown,1);
});
test('reference values do not interpolate strengthening or classify unlisted effects as zero',()=>{
 const index=referenceIndex(data);let values=[];
 for(const overlap of [0,4,10])values.push(referenceTotals([{type:'assist',id:'x'}],new Map([['x',{name:'神光の七星剣',kind:'assist',level:4,overlap}]]),index).ss.value);
 assert.deepEqual(values,[1.5,1.5,1.5]);
 assert.equal(referenceTotals([{type:'assist',id:'x'}],new Map(),index).ss.unknown,1);
 assert.throws(()=>referenceIndex({schemaVersion:1,cards:[{name:'x',kind:'assist',stats:{ds:{base:'12',active:12}}}]}));
});
const code=decodeURIComponent(read('dist/wonder-deck.bookmarklet.txt').trim().slice(11));
function loader(){let script,timer;const alerts=[];const window={};const context=vm.createContext({window,location:{origin:'https://wonderland-wars.net',pathname:'/deck/index.html'},alert:s=>alerts.push(s),setTimeout:f=>(timer=f,1),clearTimeout(){},document:{createElement:()=>({remove(){}}),head:{append:s=>script=s}}});return {run:()=>vm.runInContext(code,context),window,alerts,get script(){return script},timeout:()=>timer()};}
test('short loader locks duplicate launches and resets on error/timeout',()=>{
 const l=loader();l.run();const first=l.script;l.run();assert.equal(l.script,first);assert.equal(l.window.__wonderDeckLoading,true);
 l.script.onerror();assert.equal(l.window.__wonderDeckLoading,undefined);assert.equal(l.alerts.length,1);l.run();assert.notEqual(l.script,first);l.timeout();assert.equal(l.window.__wonderDeckLoading,undefined);
});
test('loader preserves an existing same-version UI and has matching integrity for the versioned script',()=>{
 const l=loader();let shown=0;l.window.__wonderDeck={version:'1.5.10',show:()=>shown++};l.run();assert.equal(shown,1);assert.equal(l.script,undefined);
 delete l.window.__wonderDeck;l.run();
 assert.equal(l.script.src,'https://satokoyo.github.io/wlw/wonder-deck-1.5.10.js');
 assert.equal(l.script.integrity,'sha384-'+crypto.createHash('sha384').update(read('dist/wonder-deck-1.5.10.js')).digest('base64'));
 assert.equal(l.script.crossOrigin,'anonymous');assert.ok(code.length<1600);
});

test('equipment stat conditions respect assumed level, exclude self/reserve, and remain unknown for missing metadata',()=>{
 const index=referenceIndex(data),subject={id:'s',name:'戦隊頭目 ゼクス',kind:'soul',level:1,rarity:4};
 const slots=[{id:'s',type:'soul'},{id:'a',type:'assist'},{id:'r',type:'reserve'}];
 const catalog=new Map([['s',subject],['a',{id:'a',name:'unknown',kind:'assist',level:6,rarity:3}],['r',{level:1,rarity:3}]]);
 const rule=referenceFor(subject,index).stats.skill.condition;
 assert.equal(referenceCondition(rule,subject,slots,catalog,5),false);
 assert.equal(referenceCondition(rule,subject,slots,catalog,6),true);
 assert.equal(referenceValue(referenceFor(subject,index).stats.skill,subject,false,{slots,catalog,level:6}).value,3.33);
 delete catalog.get('a').rarity;
 assert.equal(referenceCondition(rule,subject,slots,catalog,6),null);
 assert.equal(referenceValue(referenceFor(subject,index).stats.skill,subject,true,{slots,catalog,level:6}).value,null);
});
test('conditional penalties and multi-stage equipment/time effects do not bypass their prerequisites',()=>{
 const index=referenceIndex(data),subject={id:'x',kind:'assist',name:'小刀・童話斬り',level:1,rarity:3};
 const slots=[{id:'x',type:'assist'},{id:'y',type:'assist'},{id:'s',type:'soul'}];
 const catalog=new Map([['x',subject],['y',{level:2,rarity:3}],['s',{level:1,rarity:3}]]);
 const ctx={slots,catalog,level:1},entry=referenceFor(subject,index).stats.skill;
 assert.equal(referenceValue(entry,subject,true,ctx).value,0);
 ctx.level=2;assert.equal(referenceValue(entry,subject,false,ctx).value,-30.83);
 const staged=referenceFor({name:'創聖模写・不変の救難',kind:'assist'},index).stats.skill;
 assert.equal(referenceValue(staged,subject,false,ctx).value,13.33);
 assert.equal(referenceValue(staged,subject,true,ctx).value,19.17);
 ctx.level=1;assert.equal(referenceValue(staged,subject,true,ctx).value,0);
});
test('published strengthening overrides use the equipped slot overlap without interpolation',()=>{
 const index=referenceIndex(data),card={id:'x',name:'茨の王レヴェイエ',kind:'soul',level:3,overlap:10};
 const catalog=new Map([['x',card]]);
 const result=referenceTotals([{type:'soul',id:'x',overlap:0}],catalog,index);
 assert.equal(result.ss.value,6.5);assert.equal(result.ss.calibrated,1);
 assert.equal(referenceValue(referenceFor(card,index).stats.ss,{...card,overlap:4}).value,7);
 assert.equal(referenceValue(referenceFor({name:'魔法怪盗 ロルト',kind:'soul'},index).stats.ss,{overlap:4},true).value,null);
});
test('negative modifiers and approximations are retained rather than becoming exact positive totals',()=>{
 const index=referenceIndex(data),card={id:'x',name:'冷たき女王の氷鏡',kind:'assist',level:4};
 const result=referenceTotals([{type:'assist',id:'x'}],new Map([['x',card]]),index);
 assert.equal(result.skill.value,-5);assert.equal(result.ds.value,3.7);
 const z=referenceFor({name:'戦隊頭目 ゼクス',kind:'soul'},index).stats.ss;
 assert.equal(referenceValue(z,{},true).approximate,true);
 assert.equal(referenceValue(z,{},false).approximate,false);
 assert.throws(()=>referenceIndex({schemaVersion:1,cards:[{kind:'assist',name:'x',stats:{ss:{base:0,active:1,source:'evil'}}}]}));
});

test('official effect text can establish no impact, but generic buffs and incomplete text stay unknown',()=>{
 const card={kind:'assist',effect:'assstibs▲最大HPが上がるbs〔特殊〕▲最大MPが上がる'};
 for(const stat of ['ss','ds','skill'])assert.equal(referenceValue(undefined,card,true,null,stat).value,0);
 for(const effect of ['', '▲最大HPが上がる','assstibs〔特殊〕▲攻撃力が上がる','assstibs〔特殊〕xyz'])assert.equal(referenceValue(undefined,{...card,effect},true,null,'ss').value,null);
 const down={...card,effect:'assstibs▼スキル攻撃力が下がる'};
 assert.equal(referenceValue(undefined,down,true,null,'skill').value,null);
});
test('special-only numbers become totals only when official base effects establish zero',()=>{
 const index=referenceIndex(data),entry=referenceFor({name:'天と獄への土産物',kind:'assist'},index).stats.ss;
 const card={kind:'assist',effect:'assstibs▲最大MPが上がるbs〔特殊〕▲ストレート攻撃力が上がる'};
 assert.equal(referenceValue(entry,card,true,null,'ss').value,5);
 assert.equal(referenceValue(entry,card,false,null,'ss').value,0);
 assert.equal(referenceValue(entry,{...card,effect:'assstibs▲ストレート攻撃力が上がるbs〔特殊〕▲ストレート攻撃力が上がる'},true,null,'ss').value,null);
});

test('reviewed values prefer numeric tables and discard superseded or unverified values',()=>{
 const index=referenceIndex(data),v=(name,stat)=>referenceFor({name,kind:'assist'},index).stats[stat];
 assert.equal(v('宝来の小槌＋','ds').active,12.75);
 assert.equal(v('重い石鉢','ds').base,5.8);
 assert.equal(v('帽子屋のティーカップ','skill').active,0);
 assert.equal(v('踊り続ける玩具の汽車','skill').active,24.17);
 assert.equal(v('花の妖精王子の羽','skill').base,0);
 assert.equal(v('鬼神の指輪','skill').active,10);
 assert.equal(v('乙女が流した神秘の涙','ds').active,8.4);
 assert.equal(v('魔女が示す宝のマント','ds').active,7.7);
});
test('dedicated supplemental effects require the matching cast, retaining unconditional base',()=>{
 const index=referenceIndex(data),card={id:'a',name:'聖火灯す令嬢の小帽子',kind:'assist',level:3,peculiar:[{na:'リン'}],effect:'asssti hpu spu'};
 const entry=referenceFor(card,index).stats.skill;
 assert.equal(referenceValue(entry,card,true,{castName:'リン'},'skill').value,10);
 assert.equal(referenceValue(entry,card,true,{castName:'ミクサ'},'skill').value,0);
 assert.equal(referenceValue(entry,card,true,{},'skill').value,null);
 assert.equal(referenceTotals([{id:'a',type:'assist'}],new Map([['a',card]]),index,8,true,'リン').skill.value,10);
 assert.equal(referenceTotals([{id:'a',type:'assist'}],new Map([['a',card]]),index,8,true,'ミクサ').skill.value,0);
});

test('cast-only preview context does not trigger incomplete equipment evaluation',()=>{
 const index=referenceIndex(data),card={name:'創聖模写・苛烈の究道',kind:'assist'};
 assert.equal(referenceValue(referenceFor(card,index).stats.ds,card,true,{castName:'リン'},'ds').value,27);
});


test('temporary DS totals are not unconditional base stats',()=>{
 const index=referenceIndex(data);
 for(const name of ['五光の龍玉','冷気封じの帽子','鶴織の着物＋','ベオウルフ']){
  const kind=name==='ベオウルフ'?'soul':'assist',card={name,kind},entry=referenceFor(card,index).stats.ds;
  assert.equal(referenceValue(entry,card,false).value,0,name);
  assert.ok(referenceValue(entry,card,true).value>0,name);
 }
 const card={name:'義体工房の万能ネジ',kind:'assist'},v=referenceFor(card,index).stats.ss;
 assert.equal(referenceValue(v,card,false).value,0);assert.equal(referenceValue(v,card,true).value,7);
});
test('errata remove obsolete offensive effects and do not reuse pre-nerf DS caps',()=>{
 const index=referenceIndex(data),get=name=>referenceFor({name,kind:'assist'},index).stats;
 const sword=get('意思持つ災厄の魔法剣');
 assert.deepEqual(Object.values(sword).map(v=>[v.base,v.active]),[[2.35,2.35],[2.17,2.17],[0,0]]);
 assert.equal(get('幻炎に映る聖樹').ds.active,3.7);
 assert.equal(get('鍔鳴る人喰いの魔刃').ds.active,17.2);
 assert.equal(get('九環の錫杖').ds.active,10);
});
test('MS category equipment gates survive max-effect assumptions and reserve does not qualify',()=>{
 const index=referenceIndex(data),card={id:'s',name:'破壊少女シヴァ',kind:'soul'},entry=referenceFor(card,index).stats.ss;
 const slots=[{id:'s',type:'soul'},{id:'m',type:'mskill'}],catalog=new Map([['m',{kind:'mskill',category:1}]]),context={slots,catalog,level:8};
 assert.equal(referenceValue(entry,card,false).value,3.5); // Card preview: show actual base separately.
 assert.equal(referenceValue(entry,card,false,context).value,4.5); // Equipment-only effect is automatic.
 catalog.get('m').category=2;
 assert.equal(referenceValue(entry,card,true,context).value,3.5);
 delete catalog.get('m').category;assert.equal(referenceValue(entry,card,true,context).value,null);
 slots[1].type='reserve';catalog.get('m').category=1;
 assert.equal(referenceValue(entry,card,true,context).value,3.5);
 for(const [name,stat,cat,base,total] of [['緑の語り部の扇','skill',2,3.33,24.17],['青の占星師のヴェール','ss',5,0,7.2]]){
  const card={name,kind:'assist'},e=referenceFor(card,index).stats[stat];slots[1].type='mskill';catalog.get('m').category=cat;
  assert.equal(referenceValue(e,card,false,context).value,base);assert.equal(referenceValue(e,card,true,context).value,total);
  catalog.get('m').category=1;assert.equal(referenceValue(e,card,true,context).value,base);
 }
});
test('role and cast restrictions cannot be re-enabled by a generic equipment condition',()=>{
 const index=referenceIndex(data),card={id:'x',name:'武蔵坊の大薙刀＋',kind:'assist'},entry=referenceFor(card,index).stats.ds;
 assert.equal(referenceValue(entry,card,true,{role:'fighter'}).value,6.4);
 assert.equal(referenceValue(entry,card,true,{role:'attacker'}).value,2.2);
 assert.equal(referenceValue(entry,card,true,{}).value,null);
 const mixed={base:2,active:10,castName:'リン',condition:{rarity:3,count:1}};
 const ctx={castName:'ミクサ',slots:[{type:'assist',id:'y'}],catalog:new Map([['y',{level:1,rarity:3}]]),level:8};
 assert.equal(referenceValue(mixed,card,true,ctx).value,2);
 assert.equal(data.castRoles['リン'],'fighter');assert.equal(data.castRoles['ミクサ'],'attacker');assert.equal(data.castRoles['シレネッタ'],'supporter');
});
test('two-stage WR condition chooses one inclusive total and keeps the unmeasured first stage unknown',()=>{
 const index=referenceIndex(data),card={id:'s',name:'凍みる心 カイ',kind:'soul'},entry=referenceFor(card,index).stats.ds;
 const slots=[{id:'s',type:'soul'},{id:'a',type:'assist'},{id:'b',type:'assist'}],catalog=new Map([['a',{rarity:4,level:2}],['b',{rarity:4,level:6}]]),ctx={slots,catalog,level:1};
 assert.equal(referenceValue(entry,card,true,ctx).value,0);
 ctx.level=2;assert.equal(referenceValue(entry,card,true,ctx).value,null);
 ctx.level=6;assert.equal(referenceValue(entry,card,false,ctx).value,12.5);
 slots[2].type='reserve';assert.equal(referenceValue(entry,card,true,ctx).value,null);
});
test('source aliases are explicit, collision-safe, and bind to official names',()=>{
 const index=referenceIndex(data);
 for(const row of data.cards.filter(r=>r.aliases))for(const name of row.aliases)assert.equal(referenceFor({name,kind:row.kind},index),row);
 const row={kind:'assist',name:'正式名',aliases:['資料名'],stats:{ss:{base:1,active:1}}};
 const collided=referenceIndex({schemaVersion:1,cards:[row,{...row,name:'資料名',aliases:[]}]});
 assert.equal(referenceFor({kind:'assist',name:'資料名'},collided),null);
 assert.equal(referenceFor({kind:'assist',name:'正式名'},collided),row);
});
test('published +5 strengthening applies without reviving old growth tables',()=>{
 const index=referenceIndex(data),card={name:'泣き母鬼の赤い果実',kind:'assist',overlap:5},entry=referenceFor(card,index).stats.skill;
 assert.equal(referenceValue(entry,card,true).value,15.8);
 assert.equal(referenceValue(entry,{...card,overlap:10},true).value,17.5);
});


test('unmentioned offensive stats are zero despite giant damage, dedicated metadata and unrelated modifiers',()=>{
 const c={kind:'soul',peculiar:[{na:'リン'}],effect:'assstibs▲最大HPが上がるbs〔特殊〕▲スキル消費ＭＰが減少しストレート射程とドロー防御力が上がるbs【ソウル】巨人召喚 敵城に大ダメージを与える'};
 for(const stat of ['ss','ds','skill'])assert.equal(referenceValue(undefined,c,true,null,stat).value,0,stat);
 const ss={kind:'assist',effect:'assstibs▲ストレート攻撃力が上がる'};
 assert.equal(referenceValue(undefined,ss,true,null,'ds').value,0);
 assert.equal(referenceValue(undefined,ss,true,null,'skill').value,0);
 assert.equal(referenceValue(undefined,ss,true,null,'ss').value,null);
 assert.equal(referenceValue(undefined,{kind:'assist',effect:''},true,null,'ss').value,null);
 assert.equal(referenceValue(undefined,{kind:'assist',effect:'assstibs▲攻撃力が上がる'},true,null,'ss').value,null);
});
test('latest available historical values are flagged and aggregated without reviving removed effects',()=>{
 const index=referenceIndex(data),card={id:'x',name:'鍔鳴る人喰いの魔刃',kind:'assist',level:3},entry=referenceFor(card,index).stats.ds;
 assert.equal(referenceValue(entry,card,true).value,17.2);assert.equal(referenceValue(entry,card,true).historical,true);
 assert.equal(referenceValue(entry,card,false).historical,false);
 const total=referenceTotals([{id:'x',type:'assist'}],new Map([['x',card]]),index,8,true);
 assert.equal(total.ds.value,17.2);assert.equal(total.ds.historical,1);
 const removed=referenceFor({kind:'assist',name:'意思持つ災厄の魔法剣'},index).stats;
 assert.equal(removed.skill.active,0);assert.equal(removed.ds.active,2.17);
 const latest=referenceFor({kind:'assist',name:'九環の錫杖'},index).stats.ds;
 assert.equal(latest.active,10);assert.equal(latest.historicalStates,undefined);
});

test('activation triggers and debuff resistance are not offensive stat changes',()=>{
 for(const effect of ['assstibs▲スキルを一定回数使用するたびにMPが回復する','assstibs▲スキルの妨害効果を無効化する','assstibs▲マスタースキルのカテゴリが強化の場合リンク攻撃力が上がる','assstibs▲スキルとドローショットの消費MPが下がる']){
  for(const stat of ['ss','ds','skill'])assert.equal(referenceValue(undefined,{kind:'assist',effect},true,null,stat).value,0,effect+stat);
 }
 const effect='assstibs▲ストレートショットとドローショットの攻撃力が上がる';
 assert.equal(referenceValue(undefined,{kind:'assist',effect},true,null,'ss').value,null);
 assert.equal(referenceValue(undefined,{kind:'assist',effect},true,null,'ds').value,null);
 assert.equal(referenceValue(undefined,{kind:'assist',effect},true,null,'skill').value,0);
});

test('initial rarity filter excludes N and can be explicitly cleared or include N',()=>{
 const {defaultFilter,emptyFilter,filterCards}=require('../src/wonder-deck.js');
 const cards=[1,2,3,4].map(rarity=>({rarity,kind:'assist',level:1,search:''}));
 assert.deepEqual(filterCards(cards,defaultFilter(),'2').map(c=>c.rarity),[4,3,2]);
 const f=defaultFilter();f.rarity.push('1');assert.equal(filterCards(cards,f,'2').length,4);
 assert.equal(filterCards(cards,emptyFilter(),'2').length,4);
});
