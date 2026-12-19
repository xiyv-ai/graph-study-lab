'use strict';
const $=(q,root=document)=>root.querySelector(q);
const main=$('#main'), E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), enc=encodeURIComponent;
const emptyProgress=()=>({read:[],attempts:Object.create(null),bookmarks:[],checked:[]});
const S={decisions:[],choiceScene:null,choiceVariant:0,chapters:[],groups:[],topics:[],problems:[],progress:emptyProgress(),draft:Object.create(null),results:Object.create(null),storageOnline:true,step:0,visFor:'',demoMode:'pre',visualChoice:Object.create(null),filters:{chapter:'',group:'',topic:'',kind:'',difficulty:'',priority:false}};
const readset=()=>new Set(S.progress.read), pby=id=>S.problems.find(p=>p.id===id), tby=id=>S.topics.find(t=>t.id===id), groupOf=id=>S.groups.find(g=>g.topics.some(t=>t.id===id)), topicName=id=>tby(id)?.title||id;
const stateNames={accepted:'已答对',wrong_answer:'答案不符'};
const kindName={choice:'选择题',trace:'推演题',c:'C 编程'};
function route(){const text=(location.hash||'#/').slice(1).split('?')[0];try{return text.split('/').filter(Boolean).map(decodeURIComponent)}catch{return []}}
function path(page,id){return '#/'+page+(id!=null?'/'+enc(id):'')}
const pill=(x,c='')=>'<span class="pill '+c+'">'+E(x)+'</span>';
const priority=p=>p.priority?pill('建议重点','hot'):'';
const icon=(k)=>'<svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+(k==='book'?'<path d="M3 4.5c2.7-.9 6.1-.7 9 1.3 2.9-2 6.3-2.2 9-1.3v14c-3.1-.8-6.2-.4-9 1.3-2.8-1.7-5.9-2.1-9-1.3zM12 6v13"/>':'<path d="m7 7-4.5 5L7 17m10-10 4.5 5-4.5 5M14 5l-4 14"/>')+'</svg>';
function note(s){const el=$('#notice');el.textContent=s;el.classList.add('show');clearTimeout(note.timer);note.timer=setTimeout(()=>el.classList.remove('show'),3000)}

const studyStorageKey='graph-study-lab.v1:'+(location.pathname||'/').replace(/index\.html$/i,'').replace(/\/$/,'');
const knownList=(x,ok)=>Array.isArray(x)?[...new Set(x.filter(i=>typeof i==='string'&&ok(i)))]:[];
function loadStudy(){
 try{
  const raw=localStorage.getItem(studyStorageKey);if(!raw)return;
  const saved=JSON.parse(raw);if(!saved||saved.version!==1)return;
  const p=saved.progress||{};
  S.progress={read:knownList(p.read,id=>!!tby(id)),bookmarks:knownList(p.bookmarks,id=>!!pby(id)),checked:knownList(p.checked,id=>pby(id)?.kind==='c'),attempts:Object.create(null)};
  for(const [id,a] of Object.entries(p.attempts||{})){
   const topic=pby(id);
   if(topic&&topic.kind!=='c'&&a&&['accepted','wrong_answer'].includes(a.state)&&Number.isSafeInteger(a.tries)&&a.tries>0)S.progress.attempts[id]={state:a.state,tries:a.tries,everWrong:!!a.everWrong,everAccepted:!!a.everAccepted};
  }
  for(const [id,value] of Object.entries(saved.cDrafts||{}))if(pby(id)?.kind==='c'&&typeof value==='string')S.draft[id]=value.slice(0,80000);
 }catch{S.storageOnline=false}
}
function writeStudy(){
 clearTimeout(writeStudy.timer);writeStudy.timer=null;
 try{
  const cDrafts=Object.create(null);
  for(const [id,text] of Object.entries(S.draft))if(pby(id)?.kind==='c'&&typeof text==='string')cDrafts[id]=text.slice(0,80000);
  localStorage.setItem(studyStorageKey,JSON.stringify({version:1,progress:S.progress,cDrafts}));
  S.storageOnline=true;return true;
 }catch{S.storageOnline=false;return false}
}
function queueStudy(){clearTimeout(writeStudy.timer);writeStudy.timer=setTimeout(writeStudy,360)}
function savedMessage(text){note(writeStudy()?text:'本次已更新；浏览器不允许持久保存，刷新后会丢失。')}
function toggleRecord(list,id){return list.includes(id)?list.filter(x=>x!==id):[...list,id]}
function scoreNorm(s){return String(s??'').normalize('NFKC').trim()}
function traceNorm(s){
 return scoreNorm(s).replace(/[−–—]/gu,'-').replace(/\s*\/\s*/gu,'/').replace(/[,、;→]+/gu,' ').replace(/\s+/gu,' ').trim().toUpperCase();
}
function publicObjective(p){
 if(!p||p.kind==='c'||typeof p.answerDisplay!=='string')return null;
 const row=scoreNorm(p.answerDisplay.split(/\r?\n/u)[0]).replace(/^答案\s*:\s*/u,'');
 if(p.kind==='choice'){
  const m=row.match(/^([A-Z])\s*[.。):、]\s*/u),index=m?m[1].charCodeAt(0)-65:-1;
  return Number.isInteger(index)&&index>=0&&index<(p.options||[]).length?{kind:'choice',option:index}:null;
 }
 if(p.kind!=='trace')return null;
 const answer=traceNorm(row.split('。',1)[0]);
 if(!answer||!answer.split(' ').every(x=>/^(?:[-+]?\d+(?:\.\d+)?(?:\/[-+]?\d+(?:\.\d+)?)?|[A-Z]+)$/u.test(x)))return null;
 return {kind:'trace',answer};
}
function checkObjective(p,answer){
 const key=publicObjective(p);if(!key)return null;
 if(key.kind==='choice'){
  const x=scoreNorm(answer).toUpperCase(),v=/^[A-Z]$/u.test(x)?x.charCodeAt(0)-65:/^\d+$/u.test(x)?Number(x):-1;
  return key.option===v;
 }
 return traceNorm(answer)===key.answer;
}
function storeAttempt(id,correct){
 const old=S.progress.attempts[id]||{},state=correct?'accepted':'wrong_answer';
 S.progress.attempts[id]={state,tries:(old.tries||0)+1,everWrong:!!old.everWrong||!correct,everAccepted:!!old.everAccepted||correct};
 return state;
}
function localBadge(){return '<span class="local-badge" title="不登录。本浏览器保存进度，不跨设备同步。">仅本机记录</span>'}
function groupTitle(g){return String(g?.title||'').replace(/^\d+[\s·.、/|]+/,'')}

const fallbackChapter={id:'graph',title:'图',description:'从图的表示到遍历、路径和图的应用。'};
function courseChapters(){return S.chapters.length?S.chapters:[fallbackChapter]}
function chapterOf(g){return courseChapters().find(c=>c.id===g?.chapter)||courseChapters().find(c=>c.id==='graph')||courseChapters()[0]}
const chapterGroups=id=>S.groups.filter(g=>chapterOf(g).id===id);
const chapterTopics=id=>chapterGroups(id).flatMap(g=>g.topics);
const chapterForTopic=id=>chapterOf(groupOf(id));
const chapterProblems=id=>S.problems.filter(p=>chapterForTopic(p.topic).id===id);
const clearFilters=(chapter='',group='',topic='')=>({chapter,group,topic,kind:'',difficulty:'',priority:false});

const usableDecisions=()=>S.decisions.filter(x=>x&&typeof x.id==='string'&&x.id&&Array.isArray(x.variants)&&x.variants.length>0);
function chosenDecision(id){const ds=usableDecisions();return ds.find(x=>x.id===id)||ds.find(x=>x.id==='graph-path-weights')||ds[0]}
function findDecisions(id){const chapter=chapterForTopic(id).id,rank=s=>Number(s.chapter===chapter)*2+Number(s.variants[0]?.topic===id);return usableDecisions().filter(s=>s.topicIds?.includes(id)||s.variants.some(v=>v.topic===id)).sort((a,b)=>rank(b)-rank(a))}
const choiceChapter=scenario=>courseChapters().find(c=>c.id===scenario.chapter)?.title||'综合场景';

const scenarioHref=(c,index)=>path('choices',c.id)+(Number.isInteger(index)&&index>0?'?condition='+index:'');
function choicePromo(place='home'){
 const count=usableDecisions().length;if(!count)return '';
 const scenario=chosenDecision(),directory=place==='directory';
 return `<section class="choice-promo ${directory?'choice-promo-dir':'choice-promo-home'}" aria-label="从题设选算法">
 <div class="choice-promo-head"><div><div class="choice-kicker">先选，再学，再练</div><h2>选算法：先看题设变了什么</h2><p><strong>${E(scenario.title)}</strong></p></div><div class="choice-promo-action"><a class="btn primary" href="${scenarioHref(scenario,0)}">打开这组场景</a><span>共 ${count} 组对照</span></div></div>
 <div class="choice-preview" aria-label="三种题设下的选法">${scenario.variants.slice(0,3).map((v,i)=>`<a class="choice-preview-cell" href="${scenarioHref(scenario,i)}"><span>${E(v.label)}</span><strong>${E(v.recommend)}</strong></a>`).join('')}</div>
 ${directory?'':`<nav class="choice-learning-path" aria-label="期末复习顺序"><a href="${scenarioHref(scenario,0)}"><b>识别题设</b><span>选算法</span></a><span class="choice-flow" aria-hidden="true">›</span><a href="#/learn"><b>理解实现</b><span>进讲义</span></a><span class="choice-flow" aria-hidden="true">›</span><a href="#/practice"><b>检验理解</b><span>去刷题</span></a></nav>`}
 </section>`;
}
function lessonChoiceStrip(id){
 const cases=findDecisions(id);if(!cases.length)return '';
 const c=cases[0],index=Math.max(0,c.variants.findIndex(v=>v.topic===id)),v=c.variants[index];
 return `<aside class="choice-strip choice-topic" id="lesson-choice" tabindex="-1" aria-label="这道题为什么这样选">
 <div class="choice-topic-head"><div><div class="choice-kicker">先看使用场景</div><h2>${E(c.title)}</h2></div><a class="btn primary" href="${scenarioHref(c,index)}">切换条件比较</a></div>
 <dl class="choice-topic-flow"><div><dt>条件</dt><dd>${E(v.changed)}</dd></div><div><dt>推荐</dt><dd>${E(v.recommend)}</dd></div><div><dt>为什么</dt><dd>${E(v.reason)}</dd></div></dl>
 ${cases.length>1?`<div class="choice-strip-links" aria-label="其他相关场景">${cases.slice(1).map(c1=>`<a class="btn" href="${scenarioHref(c1,Math.max(0,c1.variants.findIndex(v1=>v1.topic===id)))}">${E(c1.title)}</a>`).join('')}</div>`:''}
 </aside>`;
}
function choiceGroups(){
 const m=new Map();
 for(const s of usableDecisions()){
  const key=choiceChapter(s);
  if(!m.has(key))m.set(key,[]);
  m.get(key).push(s);
 }
 return [...m];
}
function choiceSidebar(active){
 const groups=choiceGroups(),count=usableDecisions().length;
 const mobile=`<div class="choice-mobile"><label for="scene-select">切换场景</label><select id="scene-select" data-scene-select>${groups.map(([name,scenes])=>`<optgroup label="${E(name)}">${scenes.map(c=>`<option value="${E(c.id)}" ${active===c.id?'selected':''}>${E(c.title)}</option>`).join('')}</optgroup>`).join('')}</select></div>`;
 const desk=`<aside class="choice-side" aria-label="场景目录"><div class="choice-side-head"><strong>场景目录</strong><span>${count} 组</span></div><nav aria-label="按章选择题设">${groups.map(([name,scenes])=>`<details ${scenes.some(c=>c.id===active)?'open':''}><summary>${E(name)}<span>${scenes.length}</span></summary><div>${scenes.map(c=>`<a href="${path('choices',c.id)}" class="${active===c.id?'active':''}" ${active===c.id?'aria-current="page"':''}>${E(c.title)}</a>`).join('')}</div></details>`).join('')}</nav></aside>`;
 return mobile+desk;
}

function sceneGraph(raw){
 if(!raw||!Array.isArray(raw.vertices)||!Array.isArray(raw.edges))return '';
 const pts=new Map(raw.vertices.filter(v=>v&&typeof v.id==='string'&&typeof v.x==='number'&&typeof v.y==='number'&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&v.x>=0&&v.x<=320&&v.y>=0&&v.y<=185).map(v=>[v.id,v]));
 if(pts.size<2)return '';
 const edges=raw.edges.filter(e=>e&&e.from!==e.to&&pts.has(e.from)&&pts.has(e.to));
 if(!edges.length)return '';
 const selected=Array.isArray(raw.path)?raw.path.filter(p=>typeof p==='string'&&pts.has(p)):[];
 const directed=raw.directed!==false;
 const allMarks=edges.map(e=>selected.some((v,i)=>i+1<selected.length&&(v===e.from&&selected[i+1]===e.to||!directed&&v===e.to&&selected[i+1]===e.from)));
 const caption=typeof raw.caption==='string'?raw.caption.trim():'';
 const drawable=edges.map((edge,index)=>{
  const a=pts.get(edge.from),b=pts.get(edge.to),dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  if(len<1)return '';
  const off=directed&&edges.some(e=>e.from===edge.to&&e.to===edge.from)?4:0;
  const fx=-dy*off/len,fy=dx*off/len,mark=allMarks[index],w=edge.w;
  return `<line class="scene-edge ${mark?'path-edge':''}" x1="${a.x+fx+dx*12/len}" y1="${a.y+fy+dy*12/len}" x2="${b.x+fx-dx*14/len}" y2="${b.y+fy-dy*14/len}" ${directed?'marker-end="url(#scene-'+(mark?'focus':'arrow')+')"':''}/>${typeof w==='number'||typeof w==='string'?`<text class="scene-weight" x="${(a.x+b.x)/2+fx}" y="${(a.y+b.y)/2+fy-5}" text-anchor="middle">${E(w)}</text>`:''}`;
 }).join('');
 const accessible='图中顶点：'+[...pts.keys()].join('、')+(allMarks.some(Boolean)?'。高亮路线：'+selected.join(' → ')+'。':'。没有高亮路线。');
 return `<figure class="scene-graph"><svg viewBox="0 0 320 185" role="img" aria-label="${E(accessible)}"><defs>
 <marker id="scene-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z"/></marker>
 <marker id="scene-focus" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z"/></marker></defs>
 ${drawable}${[...pts].map(([id,v])=>`<g class="scene-node ${allMarks.some(Boolean)&&selected.includes(id)?'path-node':''}" transform="translate(${v.x} ${v.y})"><circle r="11"/><text text-anchor="middle" y="4">${E(id)}</text></g>`).join('')}</svg>${caption?`<figcaption>${E(caption)}</figcaption>`:''}${allMarks.some(Boolean)?`<div class="scene-path"><span>粗线为示例路线</span><strong>${E(selected.join(' → '))}</strong></div>`:''}</figure>`;
}
function sceneTrace(raw){
 const states=Array.isArray(raw)?raw.filter(x=>x&&typeof x.label==='string'&&typeof x.value==='string'):[];
 if(!states.length)return '';
 return `<section class="scene-trace" aria-label="操作过程示意"><div class="choice-label">看一眼过程</div><ol>${states.map(x=>`<li><strong>${E(x.label)}</strong><span>${E(x.value)}</span></li>`).join('')}</ol></section>`;
}
function choiceOutput(c,index){
 const v=c.variants[index]||c.variants[0],t=tby(v.topic),graph=sceneGraph(v.graph),trace=sceneTrace(v.trace),cues=Array.isArray(v.cues)?v.cues.filter(word=>typeof word==='string'&&word.trim()):[];
 return `<div class="choice-delta"><span>当前条件</span><div>${bodyText(v.changed)}</div></div>
 <section class="choice-verdict" aria-labelledby="choice-winner"><div><div class="choice-label">选谁</div><h3 id="choice-winner">${E(v.recommend)}</h3>${cues.length?`<ul class="choice-cues" aria-label="识别词">${cues.map(x=>'<li>'+E(x)+'</li>').join('')}</ul>`:''}</div>${t?`<a class="btn primary choice-learn-link" href="${path('learn',t.id)}">去学习${t.title?' '+E(t.title):''}</a>`:''}</section>
 ${graph||trace?`<div class="choice-example ${graph&&trace?'two':''}">${graph}${trace}</div>`: ''}
 <div class="choice-reasoning"><section class="choice-reason"><h3>为什么用它</h3><div class="choice-prose">${bodyText(v.reason)}</div></section><section class="choice-reason choice-alternative"><h3>为什么不用常见替代</h3><div class="choice-prose">${bodyText(v.avoid)}</div></section></div>`;
}
function choiceScreen(id){
 const c=chosenDecision(id);
 if(!c)return head('从题设到算法','选算法','本轮还没有可用的选法案例。')+'<a class="btn" href="#/learn">回到知识讲义</a>';
 if(S.choiceScene!==location.hash){S.choiceScene=location.hash;const n=new URLSearchParams((location.hash||'').split('?')[1]||'').get('condition');const idx=n&&/^\d+$/.test(n)?Number(n):0;S.choiceVariant=idx>=0&&idx<c.variants.length?idx:0}
 return head('从题设到算法','选算法','保持题目的主要任务不变，只换一个条件。观察选择何时改变、为什么改变。')+
 `<div class="choice-layout">${choiceSidebar(c.id)}
 <article class="choice-workbench" aria-labelledby="scene-title">
 <section class="choice-problem"><div class="choice-label">${E(choiceChapter(c))} / 题设</div><h2 id="scene-title">${E(c.title)}</h2><div class="choice-prose">${bodyText(c.premise)}</div>
 <div class="choice-controls"><h3 id="choice-controls-title">把题设换成</h3><div class="choice-options" role="group" aria-labelledby="choice-controls-title">${c.variants.map((v,i)=>`<button type="button" class="choice-option" data-choice-index="${i}" aria-controls="choice-output" aria-pressed="${i===S.choiceVariant}"><span class="choice-mark" aria-hidden="true">${i===S.choiceVariant?'✓':'○'}</span><span>${E(v.label)}</span></button>`).join('')}</div></div></section>
 <div id="choice-live" class="visually-hidden" role="status" aria-live="polite"></div><div id="choice-output" class="choice-output" role="region" aria-label="当前选法分析">${choiceOutput(c,S.choiceVariant)}</div>
 </article></div>`;
}
function updateChoice(idx){
 const c=chosenDecision(route()[1]);
 if(!c||location.hash!==S.choiceScene||!Number.isInteger(idx)||idx<0||idx>=c.variants.length||idx===S.choiceVariant)return;
 const panel=$('#choice-output');if(!panel)return;
 S.choiceVariant=idx;
 main.querySelectorAll('[data-choice-index]').forEach(b=>{const selected=Number(b.dataset.choiceIndex)===idx;b.setAttribute('aria-pressed',String(selected));const mark=b.querySelector('.choice-mark');if(mark)mark.textContent=selected?'✓':'○'});
 panel.innerHTML=choiceOutput(c,idx);
 const status=$('#choice-live');if(status)status.textContent='当前条件：'+c.variants[idx].label+'。推荐：'+c.variants[idx].recommend+'。';
}

function chrome(page){
 const nav=[['','首页'],['learn','知识讲义'],...(usableDecisions().length?[['choices','选算法']]:[]),['practice','刷题中心'],['wrong','错题本'],['progress','进度']];
 $('#nav').innerHTML=nav.map(([key,title])=>{const active=page===key||page==='solve'&&key==='practice';return '<a '+(active?'class="active" aria-current="page" ':'')+'href="'+path(key)+'">'+title+'</a>'}).join('');
 $('#account').innerHTML=localBadge();
}
function head(k,t,d){return '<div class="pagehead"><div class="kicker">'+k+'</div><h1>'+t+'</h1><p>'+d+'</p></div>'}

function poster(){
 const pts=[[37,129],[121,60],[120,208],[220,99],[253,189],[329,61]],edges=[[0,1],[0,2],[1,2],[1,3],[2,3],[2,4],[3,4],[3,5],[4,5]],route=[0,3,7],routed=[0,1,3,5];
 return `<figure class="plate"><div class="plate-top"><span>有限无向图<span class="hero-dot" aria-hidden="true"></span></span><span>6 个顶点 · 9 条边</span></div>
 <svg viewBox="0 0 367 248" role="img" aria-label="无向图示例，蓝白色边标出路径 A 到 B 到 D 到 F">${edges.map(([a,b],i)=>`<line class="${route.includes(i)?'poster-path':'poster-edge'}" x1="${pts[a][0]}" y1="${pts[a][1]}" x2="${pts[b][0]}" y2="${pts[b][1]}"/>`).join('')}${pts.map(([x,y],i)=>`<g class="${routed.includes(i)?'poster-on':'poster-off'}"><circle cx="${x}" cy="${y}" r="16"/><text x="${x}" y="${y+4}" text-anchor="middle">${String.fromCharCode(65+i)}</text></g>`).join('')}</svg>
 <figcaption><span><i aria-hidden="true"></i> 高亮是一条路径</span><strong>A · B · D · F</strong></figcaption></figure>`;
}

function home(){
 const chapters=courseChapters().filter(c=>chapterTopics(c.id).length);
 return `${choicePromo()}<section class="hero course-hero"><div class="hero-copy"><div class="kicker">课程复习 / 期末备考</div><h1>数据结构<small>期末复习</small></h1><p>从线性表到树和图，再到排序、查找。可以按课程顺序复习，也可以直接按考点刷题。</p><dl class="hero-meta"><div><dt>${chapters.length}</dt><dd>个章节</dd></div><div><dt>${S.topics.length}</dt><dd>个知识点</dd></div><div><dt>${S.problems.length}</dt><dd>道练习</dd></div></dl></div>${poster()}</section>
 <section class="routes" aria-label="选择学习方式"><a class="route" href="#/learn"><span class="ico">${icon('book')}</span><div><h2>知识讲义</h2><p>按算法学原理、看推演与 C 实现。</p></div><span class="route-action">打开讲义</span></a><a class="route" href="#/practice"><span class="ico">${icon('code')}</span><div><h2>刷题中心</h2><p>按章节和考点选题，校对客观题或练习 C。</p></div><span class="route-action">打开题库</span></a></section>
 <div class="section-head"><h2>全课知识地图</h2><span class="hint">按课程顺序 · 可自由跳读</span></div><section class="catalog course-catalog">${chapters.map((c,i)=>{const topics=chapterTopics(c.id),problemN=chapterProblems(c.id).length;return `<article class="cat course-card"><span class="count">${String(i+1).padStart(2,'0')}</span><div><h3>${E(c.title)}</h3><p>${E(c.description||chapterGroups(c.id).map(groupTitle).join('、'))}</p><div class="chapter-links"><a href="${path('learn',topics[0].id)}">看讲义<span>${topics.length} 个知识点</span></a><a href="${path('practice',c.id)}">练习<span>${problemN} 道</span></a></div></div></article>`}).join('')}</section><p class="note-inline">「建议重点」是复习建议，不是老师划的考点。「典型变式」用于举一反三，不代表今年题型。</p>`;
}
const algorithmTerms=/\b(?:BFS|DFS|KMP|BM|Dijkstra|Floyd|Prim|Kruskal|SPFA|Huffman|Warshall|PageRank|AVL)\b|遍历|最短[路径]|最小支撑树|插入排序|归并|划分|贪心|建堆|快速选择|拓扑|关键路径|判环|线索化|并查集|折半|开放定址|开放地址删除|拉链法|后缀求值|单调(?:栈|队列)|快慢指针|快速转置|前缀和|模式匹配|模糊匹配|二叉排序树|锦标赛|冒泡|选择排序|堆排序|快排|分布排序|外排序|分块查找|字典树|插值定位|克隆|最大流|后进先出/iu;
function isAlgorithm(t){
 if(typeof t?.algorithm==='boolean')return t.algorithm;
 if(!t)return false;
 return !!(t.visual||algorithmTerms.test(t.title||'')||validWalk(t.walkthrough)||algorithmTerms.test(t.source||''));
}
function rawLearnView(){
 const q=(location.hash||'').split('?')[1]||'';
 try{return new URLSearchParams(q).get('view')==='other'?'other':'algorithm'}catch{return 'algorithm'}
}
function viewTopics(view){return S.topics.filter(t=>view==='algorithm'?isAlgorithm(t):!isAlgorithm(t))}
function views(t){return t?(isAlgorithm(t)?'algorithm':'other'):rawLearnView()}
function learnNav(current){
 const view=views(tby(current)),algNum=viewTopics('algorithm').length,otherNum=S.topics.length-algNum;
 return `<nav class="learn-switch" aria-label="选择学习方式"><a class="${view==='algorithm'?'active':''}" ${view==='algorithm'?'aria-current="page"':''} href="#/learn?view=algorithm">算法学习 <span>${algNum}</span></a><a class="${view==='other'?'active':''}" ${view==='other'?'aria-current="page"':''} href="#/learn?view=other">其他知识点 <span>${otherNum}</span></a></nav>`;
}

function learnIndex(){
 const view=rawLearnView(),all=viewTopics(view),isAlgo=view==='algorithm',shown=new Set(all.map(t=>t.id));
 const chapters=courseChapters().map(ch=>[ch,chapterGroups(ch.id).map(g=>[g,g.topics.filter(t=>shown.has(t.id))]).filter(([,ts])=>ts.length)]).filter(([,gs])=>gs.length);
 const jump=id=>'learn-chapter-'+id;
 return choicePromo('directory')+head('按课程 PPT 复习',isAlgo?'按算法学习':'其他知识点',isAlgo?'按课件讲次找算法。进入先看原理与步骤，再按需看逐步演算、注释 C 和相关习题。':'术语、表示方法与基本性质仍按课件顺序整理，可以随时切回算法。')+learnNav()+
 `<nav class="on-page course-jumps" aria-label="选择章节"><span>跳到章节</span>${chapters.map(([ch])=>`<button data-jump="${E(jump(ch.id))}">${E(ch.title)}</button>`).join('')}</nav>
 ${chapters.map(([ch,groups])=>`<section id="${E(jump(ch.id))}" class="algorithm-index-chapter" tabindex="-1"><div class="section-head"><h2>${E(ch.title)}</h2><span class="hint">${groups.reduce((n,[,ts])=>n+ts.length,0)} 个条目</span></div><div class="panel algorithm-index-panel">${groups.map(([g,ts])=>`<div class="algorithm-index-group"><h3>${E(groupTitle(g))}</h3>${ts.map(t=>{const hasCode=(t.details||[]).some(d=>d.code);return `<a class="algorithm-index-row" href="${path('learn',t.id)}"><div><strong>${E(t.title)}</strong>${t.source?`<small>${E(t.source)}</small>`:''}</div><span class="meta">${priority(t)}${lessonVisual(t)?pill('可演算'):''}${hasCode?pill('C 实现','green'):''}<span class="learn-open">${isAlgo?'查看原理':'查看讲解'}</span></span></a>`}).join('')}</div>`).join('')}</div></section>`).join('')||'<p class="empty">该学习分类暂未收录。</p>'}`;
}
function tree(current){
 const t=tby(current),view=views(t),group=groupOf(t?.id),chapter=chapterOf(group),read=readset(),filter=t1=>view==='algorithm'?isAlgorithm(t1):!isAlgorithm(t1);
 const available=courseChapters().map(c=>[c,chapterGroups(c.id).map(g=>[g,g.topics.filter(filter)]).filter(([,ts])=>ts.length)]).filter(([,gs])=>gs.length);
 return `<aside class="tree lesson-tree" aria-label="知识导航"><div class="tree-title">${view==='algorithm'?'算法目录':'知识目录'} <span>${viewTopics(view).length} 个条目</span></div>${available.map(([c,groups],i)=>`<details class="tree-chapter" ${c.id===chapter.id?'open':''}><summary><span class="tree-num">${String(courseChapters().findIndex(x=>x.id===c.id)+1||i+1).padStart(2,'0')}</span><span>${E(c.title)}</span><span class="chapter-count">${groups.reduce((n,[,ts])=>n+ts.length,0)}</span></summary><div class="tree-groups">${groups.map(([g,ts])=>`<details class="tree-group" ${g.id===group?.id?'open':''}><summary>${E(groupTitle(g))}</summary><div class="tree-items">${ts.map(t1=>`<a class="topic-link ${t1.id===current?'active':''}" ${t1.id===current?'aria-current="page"':''} href="${path('learn',t1.id)}">${E(t1.title)}${read.has(t1.id)?'<span title="已读" aria-label="已读">✓</span>':''}</a>`).join('')}</div></details>`).join('')}</div></details>`).join('')}</aside>`;
}
function bodyText(s){return String(s??'').trim().split(/\n\s*\n/u).filter(Boolean).map(x=>'<p>'+E(x)+'</p>').join('')}
const cTokens=/(\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|^\s*#[ \t]*[A-Za-z]+|\b(?:int|void|char|size_t|double|short|unsigned|long|bool|float|struct|enum|typedef|const|static|if|else|for|while|do|return|break|continue|switch|case|default|sizeof|NULL|true|false)\b|\b\d+(?:\.\d+)?\b)/gm;
function highlight(code){
 let prev=0,out='';
 for(const m of code.matchAll(cTokens)){const token=m[0],kind=token.startsWith('/')?'comment':/^["']/.test(token)?'string':/^\s*#/.test(token)?'directive':/^\d/.test(token)?'number':'keyword';out+=E(code.slice(prev,m.index))+`<span class="syn-${kind}">${E(token)}</span>`;prev=m.index+token.length}
 return out+E(code.slice(prev));
}
function codeBlock(code,caption='C 代码'){if(typeof code!=='string'||!code.trim())return '';return `<figure class="code-figure"><div class="code-bar"><figcaption>${E(caption)}</figcaption><button type="button" class="copy-btn" data-do="copy-code">复制代码</button></div><pre class="code-reader" tabindex="0" aria-label="${E(caption)}"><code>${highlight(code)}</code></pre></figure>`}

const primaryDetail=t=>(t?.details||[]).find(d=>d.primary===true&&d.code?.trim())||(t?.details||[]).find(d=>d.code?.trim());
function motionData(t){
 const d=t?.motion;
 return d&&Array.isArray(d.frames)&&d.frames.length>1?d:null;
}
function visualModes(t){
 return [...(motionData(t)?[['motion','图形变化','motion']]:[]),...(hasVisual(t?.visual)?[['built','图形演算',t.visual]]:[]),...(validWalk(t?.walkthrough)?[['walk','状态表','walkthrough']]:[])];
}
function lessonVisual(t){
 const modes=visualModes(t);if(!modes.length)return '';
 const selected=S.visualChoice[t.id];
 if(modes.some(([, ,mode])=>mode===selected))return selected;
 if(motionData(t))return 'motion';
 const built=hasVisual(t?.visual)?t.visual:'';
 return built&&(['bfs','topo','dijkstra','kmp'].includes(built)||!validWalk(t.walkthrough))?built:'walkthrough';
}
function visualSwitch(t,type){
 const modes=visualModes(t);if(modes.length<2)return '';
 return '<div class="view-mode" aria-label="演示方式">'+modes.map(([key,label,mode])=>`<button class="${type===mode?'active':''}" data-v-mode="${key}" aria-pressed="${type===mode}">${label}</button>`).join('')+'</div>';
}
function moduleNotes(t,d){
 if(!Array.isArray(t?.codeMap))return [];
 const result=[];
 for(const item of t.codeMap){
    if(!item||!item.title||!item.job||!item.detail)continue;
    const at=codeLine(d.code,[item.anchor]);if(!at)continue;
    result.push({...item,number:at.number});
 }
 return result.sort((a,b)=>a.number-b.number);
}
function numberedSource(d,active,modules=[]){
 const raw=d.code.split(/\r?\n/);if(raw.at(-1)==='')raw.pop();
 const comments=new Map(modules.map(x=>[x.number,'// ' +x.title+'：'+x.detail.replace(/[\r\n]/g,' ')]));
 return `<figure class="code-figure live-code"><div class="code-bar"><figcaption>${E(d.title||'带注释的 C 实现')}</figcaption><button type="button" class="copy-btn" data-do="copy-code">复制代码</button></div><pre class="code-reader source-scroll" tabindex="0" aria-label="算法主 C 源码"><code data-numbered>${raw.map((line,i)=>(comments.has(i+1)?`<span class="source-row lesson-code-comment"><span aria-hidden="true" class="line-num">·</span><span class="source-text">${E(comments.get(i+1))}</span></span>`:'')+`<span class="source-row${active===i+1?' active-line':''}" data-source-line="${i+1}" ${active===i+1?'aria-current="step"':''}><span class="line-num" aria-hidden="true">${i+1}</span><span class="source-text">${highlight(line)}</span></span>`).join('')}</code></pre></figure>`;
}
function renderCodeMap(items){
 if(!items.length)return '';
 return `<section class="code-module-map" aria-label="按模块读代码"><h3>按模块读代码</h3><ol>${items.map(n=>`<li><div><strong>${E(n.title)}</strong><button type="button" data-code-target="${n.number}" aria-label="${E('定位「'+n.title+'」到第 '+n.number+' 行')}">第 ${n.number} 行</button></div><p>${E(n.job)}</p><p class="code-module-detail"><span>实现：</span>${E(n.detail)}</p></li>`).join('')}</ol></section>`;
}

const firstLookText=x=>typeof x==='string'?x.trim():'';
function readFirstLook(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const setup=firstLookText(raw.setup),input=firstLookText(raw.input),output=firstLookText(raw.output),idea=firstLookText(raw.idea);
 return setup&&input&&output&&idea?{setup,input,output,idea}:null;
}
function firstLookPanel(t){
 const raw=t.firstLook,x=readFirstLook(raw);if(!x)return '';
 const kmp=t.id==='f-kmp',motion=motionData(t),exam=firstLookText(raw.exam),source=firstLookText(raw.source);
 return `<section id="first-look" class="first-look" tabindex="-1" aria-labelledby="first-look-title">
 <header class="first-look-head"><span class="first-look-tag">入门先看</span><h2 id="first-look-title">这个算法解决什么问题？</h2></header>
 <div class="first-look-setup">${bodyText(x.setup)}</div>
 <dl class="first-look-flow"><div class="first-look-step"><dt>给你的输入</dt><dd>${bodyText(x.input)}</dd></div><div class="first-look-step first-look-result"><dt>要得到的结果</dt><dd>${bodyText(x.output)}</dd></div></dl>
 <div class="first-look-idea"><strong>核心做法</strong><div>${bodyText(x.idea)}</div></div>
 ${kmp?`<div class="first-look-links"><button type="button" class="example-step-link" data-jump="visual">跟着例子逐步比较</button><a href="https://leetcode.cn/problems/find-the-index-of-the-first-occurrence-in-a-string/" target="_blank" rel="noopener noreferrer">同类真题：力扣第 28 题</a>${source?`<span>${E(source)}</span>`:''}</div>`:motion?`<div class="first-look-links"><button type="button" class="example-step-link" data-jump="visual">看节点和连线怎么变</button></div>`:''}
 ${exam?`<div class="first-look-exam"><strong>复习抓手</strong><div>${E(exam)}</div></div>`:''}
 </section>`;
}
function codeBasisBlock(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return '';
 const label=firstLookText(raw.label),note=firstLookText(raw.note);
 if(!label&&!note)return '';
 return `<div class="code-basis" role="note"><span class="code-basis-caption">代码依据</span><div>${label?`<strong class="code-basis-label">${E(label)}</strong>`:''}${note?bodyText(note):''}</div></div>`;
}
function mainSource(t,type){
 const d=primaryDetail(t);if(!d)return '';
 const mark=stageCode(t,type),modules=moduleNotes(t,d);
 return `<section id="implementation" class="lesson-card code-section primary-source code-module-scope" tabindex="-1"><div class="panel-label">代码主讲</div><h2>带注释的 C 实现</h2>${codeBasisBlock(t.codeBasis)}${renderCodeMap(modules)}<details open><summary>${E(d.title||'主算法代码')}</summary><div class="source-body">${pptNote(d.source)}${numberedSource(d,mark?.number,modules)}${d.text?`<div class="prose source-context">${bodyText(d.text)}</div>`:''}</div></details></section>`;
}
const otherSectionTerms=/^(?:复杂度|时空代价|成本与边界|时间、空间|空间与删除|边界|易错|高频失误|考法|常见考|卷面常问|卷面四列|复杂度复盘|课件扩展|延伸阅读|反例|稳定性与复杂度|习题)/u;
function readingSections(details){
 const buckets={principle:[],code:[],other:[]};
 for(const entry of details){
  const kind=entry.kind||(/^(?:完整 C|C 代码|C 实现|C 模板|基础代码|辅助函数|.*骨架.*[｜（])/.test(entry.title)&&entry.code?'code':otherSectionTerms.test(entry.title)?'other':entry.code?'code':'principle');
  (buckets[kind]||buckets.principle).push(entry);
  if(kind!=='code'&&entry.code)buckets.code.push(entry);
 }
 return buckets;
}
function pptNote(source){return typeof source==='string'&&source.trim()?`<div class="ppt-detail"><span>PPT 对照</span><span>${E(source)}</span></div>`:''}
function explains(items,{id,label,title,first=false,code=false,description=''}){
 if(!items.length)return '';
 return `<section id="${id}" class="lesson-card details-list ${code?'code-section':''}" tabindex="-1"><div class="panel-label">${label}</div><h2>${title}</h2>${description?`<p class="section-explainer">${description}</p>`:''}${items.map((d,i)=>`<details ${first&&i===0?'open':''}><summary>${E(d.title)}${d.code?(code?'<span class="has-code">C</span>':'<span class="has-code">可对照 C</span>'):''}</summary><div class="detail-body prose">${pptNote(d.source)}${bodyText(d.text)}${d.code&&d.codeMap?`<div class="code-module-scope">${renderCodeMap(moduleNotes(d,d))}${numberedSource(d,undefined,moduleNotes(d,d))}</div>`:code||id==='deep'&&label==='理解层'?codeBlock(d.code,code&&(d.annotated===true||d.annotated!==false&&/\/\/|\/\*/.test(d.code||''))?'C 实现 · 对照注释':'C 实现'):''}</div></details>`).join('')}</section>`;
}

const guideText=x=>typeof x==='string'?x.trim():'';
const guideList=x=>Array.isArray(x)?x.map(guideText).filter(Boolean):[];
function readGuide(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const principle=guideText(raw.principle),time=guideText(raw.time),space=guideText(raw.space),note=guideText(raw.note),source=guideText(raw.source);
 const scenarios=[],notFor=guideList(raw.notFor);
 for(const item of guideList(raw.scenarios)){
  const explicit=item.match(/^不适用(?:的?场景)?[:：]\s*(.+)$/su);
  if(explicit)notFor.push(explicit[1]);
  else{const scenario=item.replace(/^适用(?:的?场景)?[:：]\s*/u,'').trim();if(scenario)scenarios.push(scenario)}
 }
 const columns=Number(!!principle)+Number(!!(scenarios.length||notFor.length))+Number(!!(time||space));
 return columns?{principle,scenarios:scenarios.filter(Boolean),notFor:[...new Set(notFor)],time,space,note,source,columns}:null;
}

function costInline(text){
 const heads=/(?<![A-Za-z_])(?:O|Θ|Ω)[^\S\n]*\(/gu;let out='',at=0;
 for(let m;(m=heads.exec(text));){
  let depth=1,j=heads.lastIndex;
  while(j<text.length&&j-m.index<160&&text[j]!=='\n'&&depth){if(text[j]==='(')depth++;else if(text[j]===')')depth--;j++}
  if(depth)continue;
  out+=E(text.slice(at,m.index))+`<strong class="complexity-formula">${E(text.slice(m.index,j))}</strong>`;at=j;heads.lastIndex=j;
 }
 return out+E(text.slice(at));
}
function costText(text){return text.trim().split(/\n\s*\n/u).filter(Boolean).map(p=>'<p>'+costInline(p)+'</p>').join('')}
function renderGuide(g){
 if(!g)return '';
 const cases=(label,list,negative=false)=>list.length?`<div class="guide-cases ${negative?'guide-caveat':''}"><h4>${label}</h4><ul>${list.map(x=>`<li>${E(x)}</li>`).join('')}</ul></div>`:'';
 return `<section class="algorithm-guide" id="algorithm-guide" tabindex="-1" aria-labelledby="algorithm-guide-title">
 <header class="guide-header"><h2 id="algorithm-guide-title">算法要点</h2><p>${g.principle&&(g.scenarios.length||g.notFor.length)&&(g.time||g.space)?'理解做法，判断场景，估算代价。':'按本节已整理的要点复习。'}</p></header>
 <div class="guide-grid guide-grid-${g.columns}">
 ${g.scenarios.length||g.notFor.length?`<section class="guide-item guide-scenarios" aria-labelledby="guide-scenarios-title"><h3 id="guide-scenarios-title">使用场景</h3>${cases('适用',g.scenarios)}${cases('不适用',g.notFor,true)}</section>`:''}
 ${g.principle?`<section class="guide-item guide-principle" aria-labelledby="guide-principle-title"><h3 id="guide-principle-title">原理</h3><div class="guide-copy">${bodyText(g.principle)}</div></section>`:''}
 ${g.time||g.space?`<section class="guide-item guide-complexity" aria-labelledby="guide-complexity-title"><h3 id="guide-complexity-title">复杂度</h3><dl class="guide-cost">${g.time?`<div><dt>时间</dt><dd>${costText(g.time)}</dd></div>`:''}${g.space?`<div><dt>空间</dt><dd>${costText(g.space)}</dd></div>`:''}</dl></section>`:''}
 </div>
 ${g.note||g.source?`<footer class="guide-details">${g.note?`<div><strong>${g.time||g.space?'复杂度口径':'说明'}</strong><span>${E(g.note)}</span></div>`:''}${g.source?`<div><strong>PPT 对照</strong><span>${E(g.source)}</span></div>`:''}</footer>`:''}
 </section>`;
}
function learn(id){
 if(id==null)return learnIndex();
 const requested=tby(id),view=views(requested),t=requested||viewTopics(view)[0];
 if(!t)return head('知识讲义',view==='algorithm'?'算法学习':'其他知识点','这个分类暂时没有讲义。')+learnNav();
 const g=groupOf(t.id),ch=chapterOf(g),done=readset().has(t.id),type=lessonVisual(t),visual=!!type,algorithm=isAlgorithm(t),ps=S.problems.filter(p=>p.topic===t.id||(p.related||[]).includes(t.id)),summary=t.summary||[],details=t.details||[],b=readingSections(details),codeCount=algorithm?b.code.filter(d=>d.code).length:details.filter(d=>d.code).length;
 const principles=b.principle.length?b.principle:details.filter(d=>!d.code&&d.kind!=='other');
 const primary=primaryDetail(t),codeFirst=(algorithm||!!t.walkthrough||!!t.codeMap)&&!!primary,guide=readGuide(t.guide),caseLink=findDecisions(t.id)[0];prepareVisual(t.id,type);
 const wideVisual=!!motionData(t),viz=visual?`<section id="visual" tabindex="-1" class="lesson-card visual${wideVisual?' motion-wide':''}">${renderVisual(type,t.id)}</section>`:'';
 return `<nav class="crumb" aria-label="当前位置"><a href="#/">首页</a><span>知识讲义</span><span>${E(ch.title)}</span></nav>${learnNav(t.id)}<div class="grid-learn">${tree(t.id)}<article class="lesson">
 <header class="lessonhead"><div class="kicker">${E(ch.title)} / ${E(groupTitle(g))}</div><h1>${E(t.title)}</h1><div class="meta">${pill(algorithm?'算法学习':'知识点')}${priority(t)}${codeCount?pill(codeCount+' 段 C','green'):''}</div>
 ${t.source?`<div class="ppt-source"><span class="ppt-label">课程 PPT</span><p>${E(t.source)}</p></div>`:''}</header>
 ${firstLookPanel(t)}
 ${lessonChoiceStrip(t.id)}
 <nav class="on-page" aria-label="本页章节"><span>本页</span>${codeFirst?'<button data-jump="implementation">C 实现</button>':''}${visual?'<button data-jump="visual">逐步演算</button>':''}${guide?'<button class="guide-jump" data-jump="algorithm-guide">'+(guide.columns===3?'原理 · 场景 · 复杂度':'算法要点')+'</button>':''}<button data-jump="quick">${algorithm?'算法速记':'考前速记'}</button>${!algorithm||principles.length?'<button data-jump="deep">'+(algorithm?'文字原理':'理解与推演')+'</button>':''}${algorithm&&b.other.length?'<button data-jump="extras">其他要点</button>':''}<button data-jump="related-work">同考点练习</button>${caseLink?`<a class="scene-shortcut" href="#lesson-choice" data-jump="lesson-choice">场景对照</a>`:''}</nav>
 ${wideVisual?viz:''}
 ${renderGuide(guide)}
 ${!codeFirst?codeBasisBlock(t.codeBasis):''}
 ${codeFirst||(visual&&!wideVisual)?`<div class="code-workbench ${codeFirst&&visual&&!wideVisual?'with-visual':''}">${codeFirst?mainSource(t,type):''}${wideVisual?'':viz}</div>`:''}
 <section id="quick" class="lesson-card quick-card" tabindex="-1"><div class="panel-label">文字辅助 · 速记</div><h2>${algorithm?'复盘算法关键点':'考前先记这几条'}</h2><ul>${summary.map(x=>'<li>'+E(x)+'</li>').join('')}</ul></section>
 ${algorithm?explains(principles,{id:'deep',label:'文字辅助 · 原理',title:'算法原理与步骤'}):explains(details.filter(d=>!codeFirst||d!==primary),{id:'deep',label:'理解层',title:'理解与推演'})}
 ${algorithm?explains(b.code.filter(d=>d!==primary),{id:'additional-code',label:'补充编程',title:'其他 C 实现与变式',code:true}):''}
 ${algorithm?explains(b.other,{id:'extras',label:'再核对',title:'其他要点与易错边界'}):''}
 <section id="related-work" class="lesson-card" tabindex="-1"><div class="panel-label">考点对练</div><h2>这个知识点怎么考？</h2>${ps.length?ps.map(p=>`<a class="row-link" href="${path('solve',p.id)}"><span>${E(p.title)}</span><span class="meta">${priority(p)}${pill(kindName[p.kind])}</span></a>`).join(''):'<p class="hint">本知识点暂无直接关联题，可前往刷题中心选题。</p>'}</section>
 <div class="line-actions lesson-actions"><button class="btn ${done?'':'primary'}" data-do="mark-read" data-topic="${E(t.id)}" ${done?'disabled':''}>${done?'✓ 已标记为读过':'标记为已读'}</button><button class="btn" data-practice-topic="${E(t.id)}">练这个考点</button><a class="btn" href="${path('practice',ch.id)}">浏览本章题目</a></div></article></div>`;
}
const nodes=['A','B','C','D','E'];
const graphs={
 bfs:{name:'广度优先遍历 BFS',edges:[[0,1],[0,2],[1,3],[2,3],[2,4],[3,4]],coords:[[40,107],[127,49],[127,164],[224,67],[285,159]],intro:'从 A 开始；邻接点按字母序，首次入队即标记。',stateLabel:'队列（左侧为队首）',doneLabel:'出队序列'},
 dijkstra:{name:'Dijkstra 最短路径',edges:[[0,1,2],[0,2,5],[1,2,1],[1,3,4],[2,4,4],[3,4,1]],coords:[[40,108],[125,50],[125,163],[240,50],[284,152]],intro:'以 A 为源点；边上数字是非负权值。选最小暂定距离，再松弛相邻边。',stateLabel:'当前暂定距离',doneLabel:'已确定的点'},
 topo:{name:'拓扑排序',edges:[[0,2],[1,2],[1,3],[2,4],[3,4]],coords:[[47,63],[47,150],[155,63],[155,150],[280,108]],intro:'用队列处理入度为零的点。同一轮新出现的零入度点按字母序入队。',stateLabel:'当前剩余入度',doneLabel:'已输出序列'}
};
function frames(type,stack=false){
 const g=graphs[type],out=[],adj=nodes.map(()=>[]),done=new Set(),n=nodes.length;
 g.edges.forEach(([u,v,w=1])=>{adj[u].push([v,w]);if(type!=='topo')adj[v].push([u,w])});adj.forEach(a=>a.sort((a,b)=>a[0]-b[0]));
 const add=(active,line,values=[],queue=[],changes=[])=>out.push({active,line,values:[...values],queue:[...queue],done:[...done],changes:[...changes]});
 if(type==='dijkstra'){
  const d=nodes.map(()=>Infinity);d[0]=0;add(-1,'起点距离为 0，其余暂为 ∞。',d,[0]);
  while(done.size<n){let u=-1;for(let v=0;v<n;v++)if(!done.has(v)&&(u<0||d[v]<d[u]))u=v;if(u<0||!Number.isFinite(d[u]))break;
   done.add(u);const changes=[];for(const[v,w]of adj[u])if(!done.has(v)&&d[u]+w<d[v]){d[v]=d[u]+w;changes.push(v)}
   add(u,'确定 '+nodes[u]+'；'+(changes.length?'更新 '+changes.map(v=>nodes[v]+'='+d[v]).join('、')+'。':'没有更短的候选路径。'),d,nodes.map((_,i)=>i).filter(i=>!done.has(i)&&Number.isFinite(d[i])),changes);
  }return out;
 }
 if(type==='bfs'){
  const q=[0],seen=new Set(q);add(-1,'A 已标记，等待出队。',[],q);
  while(q.length){const u=q.shift(),fresh=[];done.add(u);for(const[v]of adj[u])if(!seen.has(v)){seen.add(v);q.push(v);fresh.push(v)}
   add(u,nodes[u]+' 出队；'+(fresh.length?'新发现 '+fresh.map(v=>nodes[v]).join('、')+'，依次入队。':'没有未发现的邻接点。'),[],q,fresh);
  }return out;
 }
 const indeg=nodes.map(()=>0);g.edges.forEach(([,v])=>indeg[v]++);
 const q=nodes.map((_,i)=>i).filter(i=>indeg[i]===0),container=stack?'栈':'队列';add(-1,'先把入度为零的点放进'+container+'。',indeg,q);
 while(q.length){const u=stack?q.pop():q.shift(),fresh=[];done.add(u);for(const[v]of adj[u])if(--indeg[v]===0){q.push(v);fresh.push(v)}
  add(u,'输出 '+nodes[u]+'，移除它的出边；'+(fresh.length?fresh.map(v=>nodes[v]).join('、')+' 入度归零。':'无新零入度点。'),indeg,q,adj[u].map(([v])=>v));
 }return out;
}
function renderGraphVisual(type,id){
 const reset=id+':'+type;if(S.visFor!==reset){S.step=0;S.visFor=reset}
 const t=tby(id),stack=type==='topo'&&showTopoStack(t),all=frames(type,stack),idx=Math.min(S.step,all.length-1),f=all[idx],g=graphs[type],positions=g.coords;
 const chip=(i,label=nodes[i])=>`<span class="state-chip ${f.active===i?'current':f.changes.includes(i)?'changed':''}">${label}</span>`;
 const svg=`<svg class="visual-graph" viewBox="0 0 325 210" role="img" aria-label="${E(g.name)}示例图，边：${E(g.edges.map(([u,v,w])=>nodes[u]+(type==='topo'?'指向':'连到')+nodes[v]+(w?'，权'+w:'')).join('；'))}">
 <defs><marker id="arrowg" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto"><path d="M0 0 10 5 0 10z" fill="#8794aa"/></marker><marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto"><path d="M0 0 10 5 0 10z" fill="#3550d1"/></marker></defs>
 ${g.edges.map(([u,v,w])=>{const[x,y]=positions[u],[a,b]=positions[v],dx=a-x,dy=b-y,len=Math.hypot(dx,dy),changed=(u===f.active&&f.changes.includes(v))||(type!=='topo'&&v===f.active&&f.changes.includes(u)),spent=type==='topo'&&f.done.includes(u)&&!changed;return `<line class="graph-edge ${changed?'live':spent?'spent':''}" x1="${x+dx*19/len}" y1="${y+dy*19/len}" x2="${a-dx*22/len}" y2="${b-dy*22/len}" ${type==='topo'?'marker-end="url(#'+(changed?'arrow-active':'arrowg')+')"':''}/>`+(w?`<text class="edge-weight" x="${(x+a)/2+4}" y="${(y+b)/2-3}">${w}</text>`:'')}).join('')}
 ${nodes.map((x,i)=>`<g class="graph-node ${i===f.active?'current':f.done.includes(i)?'settled':f.queue.includes(i)?'queued':''}" transform="translate(${positions[i].join(' ')})">${i===f.active?'<circle class="halo" r="23"/>':''}<circle class="vertex" r="17"/><text text-anchor="middle" y="5">${x}</text></g>`).join('')}</svg>`;
 const queue=f.queue.map(i=>chip(i)).join('')||'<span class="state-empty">空</span>',values=f.values.map((n,i)=>chip(i,nodes[i]+' '+(type==='topo'&&f.done.includes(i)?'✓':n===Infinity?'∞':n))).join('');
 return `<div class="viz-head"><div><div class="panel-label">交互图解</div><h2>${E(g.name)}</h2></div><span class="stepno">${idx} / ${all.length-1} 步</span></div>
 <p class="hint">${E(stack?'用栈处理入度为零的点；同一轮按字母顺序进栈，栈顶优先弹出。':g.intro)}</p>
 <div class="visual-grid"><figure class="viz-board">${svg}<figcaption><span><i class="dot-current"></i>当前</span><span><i class="dot-done"></i>已处理</span><span><i class="dot-queue"></i>${type==='dijkstra'?'候选点':stack?'已入栈':'已入队'}</span></figcaption></figure>
 <div class="vstat" aria-live="polite"><p class="step-note">${E(f.line)}</p><div class="state-row"><b>${E(g.stateLabel)}</b><div class="state-chips">${type==='bfs'?queue:values}</div></div>${type==='topo'?'<div class="state-row"><b>'+(stack?'当前栈（右侧为栈顶）':'当前队列（左侧为队首）')+'</b><div class="state-chips">'+queue+'</div></div>':''}<div class="state-row"><b>${E(g.doneLabel)}</b><div class="state-chips">${f.done.map(i=>chip(i)).join('')||'<span class="state-empty">无</span>'}</div></div></div></div>
 <div class="viz-controls"><div class="timeline" aria-label="跳到某一步">${all.map((_,i)=>`<button class="${i===idx?'current':i<idx?'past':''}" data-v-step="${i}" ${i===idx?'aria-current="step"':''} aria-label="${i===0?'初始状态':'第 '+i+' 步'}">${i}</button>`).join('')}</div><div class="line-actions"><button class="btn" data-v="-1" ${!idx?'disabled':''}>上一步</button><button class="btn primary" data-v="1" ${idx===all.length-1?'disabled':''}>下一步</button><button class="quiet" data-v="reset">重置</button></div></div>`;
}

const demoKeys=new Set(['kmp','tree','sort','hash']);
const hasVisual=type=>Object.hasOwn(graphs,type)||demoKeys.has(type);
const treeModes={pre:'先序',in:'中序',post:'后序',level:'层序'};
const treeChildren={A:['B','C'],B:['D','E'],C:[null,'F'],D:[],E:[],F:[]};
function kmpFixture(){
 const text='abcxabcxabcy',pattern='abcxabcy',next=Array(pattern.length).fill(0),out=[];
 next[0]=-1;
 for(let j=0,k=-1;j+1<pattern.length;){if(k===-1||pattern[j]===pattern[k])next[++j]=++k;else k=next[k]}
 const record=(i,j,line,operation='start')=>out.push({i,j,line,operation,text,pattern,next});
 let i=0,j=0;record(i,j,'从主串下标 i = 0、模式下标 j = 0 开始。');
 while(i<text.length&&j<pattern.length){
  const a=i,b=j;
  if(j===-1){i++;j=0;record(a,b,'j = −1 是哨兵，不访问模式串。i 前进到 '+i+'，j 恢复为 0。','advance')}
  else if(text[i]===pattern[j]){i++;j++;if(j===pattern.length){record(a,b,'匹配完成：模式长度为 '+pattern.length+'，主串匹配起点是 i − m = '+(i-j)+'。','return');break}record(a,b,'字符相同：i 进到 '+i+'，j 进到 '+j+'。','advance')}
  else{j=next[j];const why=a===7&&b===7?'（开头和结尾的 abc 可以重合，模式右移 4 格）':'';record(a,b,'失配：i 保持 '+i+'；j = next['+b+'] = '+(j===-1?'−1':j)+why+'。','fallback')}
 }return out;
}
function treeFixture(mode){
 const out=[],visited=[],live=[];
 const record=(node,line)=>out.push({node,line,live:[...live],visited:[...visited]});
 if(mode==='level'){
  live.push('A');record('','起点 A 入队。');while(live.length){const u=live.shift(),kids=treeChildren[u].filter(Boolean);visited.push(u);live.push(...kids);record(u,u+' 出队并输出。'+(kids.length?'依次加入 '+kids.join('、')+'。':'没有孩子入队。'))}return out;
 }
 record('','从根 A 开始，递归栈为空。');
 const emit=u=>{visited.push(u);record(u,'输出 '+u+'。')};
 function go(u){if(!u)return;live.push(u);record(u,'进入 '+u+'，压入递归栈。');const[l,r]=treeChildren[u];if(mode==='pre')emit(u);go(l);if(mode==='in')emit(u);go(r);if(mode==='post')emit(u);live.pop();record(u,'离开 '+u+'，回到上一层。')}
 go('A');return out;
}
function sortFixture(){
 const arr=[3,5,2,4],out=[];
 const record=(active,bound,key,line)=>out.push({arr:[...arr],active,bound,key,line});
 record(-1,0,null,'第一个元素所在的前缀天然有序。');
 for(let i=1;i<arr.length;i++){
  const key=arr[i];let j=i-1;arr[i]=null;record(i,i-1,key,'先取出 A['+i+'] = '+key+'，为插入留出空位。');
  while(j>=0&&arr[j]>key){const v=arr[j];arr[j+1]=v;arr[j]=null;record(j,j-1,key,v+' 大于 '+key+'：向右移动一格。');j--}
  arr[j+1]=key;record(j+1,i,null,'把 '+key+' 插入 A['+(j+1)+']；A[0…'+i+'] 现在有序。');
 }return out;
}
function hashFixture(){
 const slots=Array(7).fill(null),out=[];
 const record=(key,at,line)=>out.push({slots:[...slots],key,at,line});
 record(null,-1,'初始表长为 7。插入时先计算 h(k) = k mod 7。');
 for(const key of [10,17,24,5,12]){
  let at=key%7,start=at;
  while(slots[at]!==null){const next=(at+1)%7;record(key,at,'插入 '+key+'：槽 '+at+' 已有 '+slots[at]+'，检查槽 '+next+'。');at=next}
  slots[at]=key;record(key,at,'插入 '+key+'：起点 '+start+'，最终放在槽 '+at+'。');
 }
 const query=24;let at=query%7;
 while(slots[at]!==query&&slots[at]!==null){record(query,at,'查找 '+query+'：槽 '+at+' 的键是 '+slots[at]+'，继续探测。');at=(at+1)%7}
 record(query,at,'查找 '+query+'：在槽 '+at+' 命中。');return out;
}
const demoSpecs={
 kmp:{name:'KMP：失配后从哪里继续？',intro:'找 abcxabcy 第一次出现的位置。蓝色是当前比较的两个字符，绿色是已经对上的部分。',make:kmpFixture},
 tree:{name:'二叉树的遍历顺序',intro:'用同一棵树对比四种顺序，观察访问节点与输出时机。',make:treeFixture},
 sort:{name:'直接插入排序',intro:'从第 2 个元素开始，取出关键字，把比它大的元素右移，再把它写回空位。',make:sortFixture},
 hash:{name:'哈希表：线性探测',intro:'表长固定为 7。碰撞时检查下一槽，超过末尾就从 0 继续。',make:hashFixture}
};

function validWalk(w){
 return !!(w&&typeof w.name==='string'&&Array.isArray(w.frames)&&w.frames.length&&w.frames.every(f=>f&&typeof f.stage==='string'));
}
function prepareVisual(id,type){
 const key=id+':'+type;
 if(type&&S.visFor!==key){S.step=0;S.demoMode='pre';S.visFor=key}
}
function showTopoStack(t){return !!codeLine(primaryDetail(t)?.code,['s[--top]'],true)}
function visualFrames(type,t){
 return type==='motion'?(motionData(t)?.frames||[]):type==='walkthrough'?(validWalk(t?.walkthrough)?t.walkthrough.frames:[]):Object.hasOwn(graphs,type)?frames(type,type==='topo'&&showTopoStack(t)):demoSpecs[type]?.make(S.demoMode)||[];
}
function codeLine(code,tokens,compact=false){
 if(typeof code!=='string'||!code.trim())return null;
 const lines=code.split(/\r?\n/);
 const norm=compact?x=>x.replace(/\s+/g,''):x=>x;
 for(const token of tokens){
  if(typeof token!=='string'||!token.trim()||token.includes('\n'))continue;
  const needle=norm(token.trim()),hits=[];
  lines.forEach((line,i)=>{
   const tested=compact?line.replace(/\/\/.*$|\/\*.*?\*\//g,''):line;
   if(norm(tested).includes(needle))hits.push({number:i+1,text:line.trim()});
  });
  if(hits.length===1)return hits[0];
 }
 return null;
}
const eventCode={
 kmp:{start:['int i=0,j=0;'],advance:['if (j==-1 || S[i]==P[j]) { ++i; ++j; }'],fallback:['else j=next[j];'],return:['return j==m ? i-m : -1;']},
 bfs:{start:['Q[rear++] = s;','queue[end++] = s;'],fresh:['Q[rear++] = w;','queue[end++] = v;'],visit:['int v = Q[front++];','const int u = queue[first++];']},
 topo:{start:['if (count[j] == 0) s[top++] = j;','if (in[u] == 0) q[end++] = u;'],fresh:['if (--count[k] == 0) s[top++] = k;','if (--in[p->to] == 0) q[end++] = p->to;'],visit:['Topo[i] = j;','order[count++] = u;']},
 dijkstra:{start:['dist[s] = 0;'],fresh:['dist[w] = candidate;','dist[v] = alt;'],visit:['S[v] = true;','fixed[u] = 1;']}
};
function stageCode(t,type){
 const code=primaryDetail(t)?.code,all=visualFrames(type,t),at=all[Math.min(S.step,all.length-1)];
 if(!at||!code)return null;
 if(type==='walkthrough'||type==='motion')return codeLine(code,[at.line]);
 const known=eventCode[type];if(!known)return null;
 const step=type==='kmp'?at.operation:at.active<0?'start':at.changes.length?'fresh':'visit';
 return codeLine(code,known[step]||[],true);
}
function stepCodeCaption(t,type){
 const match=stageCode(t,type);
 return match?`<div class="sync-caption"><span>对应 C · 第 ${match.number} 行</span><code>${E(match.text)}</code></div>`:'';
}
function syncCodeFocus(t,scroll=false){
 const scope=$('#implementation');if(!scope)return;
 const match=stageCode(t,lessonVisual(t)),rows=[...scope.querySelectorAll('[data-source-line]')];
 for(const row of rows){const active=match?.number===Number(row.dataset.sourceLine);row.classList.toggle('active-line',active);if(active)row.setAttribute('aria-current','step');else row.removeAttribute('aria-current')}
 if(!match||!scroll)return;
 const target=rows.find(el=>Number(el.dataset.sourceLine)===match.number),pane=scope.querySelector('.source-scroll');
 if(target&&pane&&pane.clientHeight){const r=target.getBoundingClientRect(),b=pane.getBoundingClientRect();if(r.top<b.top||r.bottom>b.bottom)pane.scrollTop+=r.top-b.top-pane.clientHeight*.32}
}
function rerenderVisual(t){
 const el=$('#visual');if(!el)return;
 const prior=el.querySelector('.motion-svg')?.getAttribute('data-step-index');
 el.innerHTML=renderVisual(lessonVisual(t),t.id,prior==null?-1:Number(prior));syncCodeFocus(t,true);
}
function customBoard(f){
 const entries=Array.isArray(f.values)?f.values.map((x,i)=>Array.isArray(x)?[x[0]??String(i+1),x[1]]:[String(i+1),x]):Object.entries(f.values&&typeof f.values==='object'?f.values:{});
 return `<div class="walk-stage">${E(f.stage)}</div><div class="walk-grid">${entries.map(([k,value])=>`<div class="walk-cell"><b>${E(k)}</b><span>${E(value??'—')}</span></div>`).join('')}</div>${f.note?`<p class="demo-explain">${E(f.note)}</p>`:''}`;
}
function demoBoard(type,f){
 const tile=(x,cl='')=>`<span class="demo-tile ${cl}">${E(x??'空')}</span>`;
 const band=(name,vals)=>`<div class="demo-band"><strong>${E(name)}</strong><div>${vals}</div></div>`;
 if(type==='kmp'){
  const off=f.i-f.j;
  return '<div class="kmp-alignment" tabindex="0" aria-label="字符对齐，可横向滚动">'+band('主串下标',f.text.split('').map((_,i)=>tile(i,i===f.i?'current':'blank')).join(''))+band('主串 S',f.text.split('').map((x,i)=>tile(x,i===f.i?'current':i>=off&&i<f.i?'known':'')).join(''))+band('模式串 P',f.text.split('').map((_,i)=>i<off||i>=off+f.pattern.length?tile('·','blank'):tile(f.pattern[i-off],i===f.i?'current':i<f.i?'known':'')).join(''))+'</div>'+band('模式串 next',f.next.map((v,j)=>tile(v===-1?'−1':v,j===f.j?'current':'')).join(''))+band('本步开始下标',tile('i = '+f.i)+tile('j = '+(f.j===-1?'−1':f.j)));
 }
 if(type==='sort')return band('数组',f.arr.map((x,i)=>tile(x,i===f.active?'current':i<=f.bound?'known':'')).join(''))+band('暂存关键字',tile(f.key??'无'));
 if(type==='hash')return band('槽号',f.slots.map((_,i)=>tile(i,i===f.at?'current':'')).join(''))+band('槽中键值',f.slots.map((x,i)=>tile(x,i===f.at?'current':x==null?'blank':'known')).join(''))+band('当前键',tile(f.key??'无'));
 const pos={A:[152,29],B:[85,79],C:[219,79],D:[39,131],E:[116,131],F:[269,131]};
 const links=Object.entries(treeChildren).flatMap(([u,children])=>children.filter(Boolean).map(v=>[u,v]));
 const svg=`<svg class="tree-demo-svg" viewBox="0 0 307 157" role="img" aria-label="A 的孩子是 B 和 C；B 的孩子是 D 和 E；C 的右孩子是 F">${links.map(([u,v])=>`<line class="graph-edge tree-travel-edge${S.demoMode!=='level'&&f.live.includes(u)&&f.live.includes(v)?' tree-travel-active':f.visited.includes(u)&&f.visited.includes(v)?' tree-travel-done':''}" x1="${pos[u][0]}" y1="${pos[u][1]}" x2="${pos[v][0]}" y2="${pos[v][1]}"/>`).join('')}${Object.entries(pos).map(([u,[x,y]])=>`<g class="graph-node ${u===f.node?'current':f.visited.includes(u)?'settled':f.live.includes(u)?'queued':''}" transform="translate(${x} ${y})"><circle class="vertex" r="14"/><text text-anchor="middle" y="5">${u}</text></g>`).join('')}</svg>`;
 return svg+band(S.demoMode==='level'?'队列（左为队首）':'递归栈（右为栈顶）',f.live.map(x=>tile(x)).join('')||tile('空','blank'))+band('已输出',f.visited.map(x=>tile(x,'known')).join('')||tile('无','blank'));
}
const motionStates=new Set(['focus','done','pending','removed']);
const motionState=state=>motionStates.has(state)?state:'pending';
function motionSVG(d,f,previous,idx){
 const vertex=new Map(f.nodes.map(n=>[n.id,n])),old=new Map((previous?.nodes||[]).map(n=>[n.id,n]));
 const clamp=(num,upper)=>Math.min(upper,Math.max(0,Number(num)||0));
 const coord=n=>[clamp(n.x,640),clamp(n.y,320)];
 const [vx0,vy0,vw,vh]=Array.isArray(d.viewBox)&&d.viewBox.length===4?d.viewBox.map((v,i)=>clamp(v,i%2===0?640:320)):[0,0,640,320];
 const directed=!!d.directed, oldEdges=new Map((previous?.edges||[]).map(e=>[e.from+'→'+e.to,e.state]));
 const visible=new Set(f.edges.map(e=>e.from+'→'+e.to));
 const defs=directed?`<defs>${[...motionStates].map(state=>`<marker id="motion-arrow-${state}" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto" markerUnits="userSpaceOnUse" viewBox="0 0 10 10"><path d="M1 1L9 5L1 9Z" class="motion-arrow is-${state}"/></marker>`).join('')}</defs>`:'';
 const edge=(e,ghost=false)=>{
   const a=vertex.get(e.from),b=vertex.get(e.to);if(!a||!b)return '';
   const [x,y]=coord(a),[ex,ey]=coord(b),dx=ex-x,dy=ey-y,len=Math.hypot(dx,dy);if(len<1)return '';
   const ux=dx/len,uy=dy/len,st=ghost?'removed':motionState(e.state);
   const pad=directed?27:22, opposite=directed&&visible.has(e.to+'→'+e.from),bend=opposite?24:0;
   const xx=x+ux*23, yy=y+uy*23,tx=ex-ux*pad,ty=ey-uy*pad;
   const mx=(x+ex)/2-uy*bend,my=(y+ey)/2+ux*bend;
   const arrow=directed?` marker-end="url(#motion-arrow-${st})"`:'';
   const changed=previous&&!ghost&&oldEdges.get(e.from+'→'+e.to)!==e.state?' is-changing':'';
   return `<g class="motion-edge is-${st}${changed}" data-motion-edge="${E(e.from)}:${E(e.to)}"><path class="motion-line" d="M${xx} ${yy} Q${mx} ${my} ${tx} ${ty}"${arrow}/>${!ghost&&e.label!=null?`<text class="motion-weight" x="${mx-uy*12}" y="${my+ux*12}" text-anchor="middle" dominant-baseline="middle">${E(String(e.label))}</text>`:''}</g>`;
 };
 const lines=f.edges.map(e=>edge(e)).join('');
 const points=f.nodes.map(n=>{
   const [x,y]=coord(n),q=old.get(n.id),[ox,oy]=q?coord(q):[x,y];
   const moving=x!==ox||y!==oy;
   return `<g class="motion-node is-${motionState(n.state)}${moving?' is-moving':previous&&!q?' is-arriving':''}" data-motion-node="${E(n.id)}" transform="translate(${x} ${y})"><g style="--motion-x:${ox-x}px;--motion-y:${oy-y}px"><circle r="23"/><text dominant-baseline="central" text-anchor="middle">${E(String(n.label??n.id))}</text></g></g>`;
 }).join('');
 return `<svg class="motion-svg" data-step-index="${idx}" viewBox="${vx0} ${vy0} ${vw||640} ${vh||320}" role="img" aria-label="${E(f.title)}">${defs}${lines}${points}</svg>`;
}
function renderMotion(t,switcher,prior){
 const d=motionData(t),last=d.frames.length-1,idx=Math.max(0,Math.min(S.step,last)),f=d.frames[idx],previous=prior!==idx?d.frames[prior]:null;
 const labels=d.legend&&typeof d.legend==='object'?d.legend:{focus:'当前处理',done:'已确定',pending:'待处理',removed:'排除或移除'};
 const metrics=Object.entries(f.metrics||{});
 return switcher+`<div class="viz-head"><div><div class="panel-label">图形变化</div><h2>${E(d.title)}</h2></div><span class="stepno">${idx} / ${last} 步</span></div>
 <div class="demo-origin"><strong>例子依据</strong> ${E(d.provenance||'站内设计小例，步骤对照课件。')}</div>
 <div class="motion-stage">${motionSVG(d,f,previous,idx)}
 <ul class="motion-legend" aria-label="图例">${Object.entries(labels).filter(([k])=>motionStates.has(k)).map(([k,v])=>`<li><i class="is-${k}" aria-hidden="true"></i>${E(String(v))}</li>`).join('')}</ul></div>
 <div class="motion-step" role="status"><strong>${E(f.title)}</strong><p>${E(f.note)}</p></div>
 ${metrics.length?`<dl class="motion-metrics">${metrics.map(([k,v])=>`<div><dt>${E(k)}</dt><dd>${E(String(v))}</dd></div>`).join('')}</dl>`:''}
 <div class="viz-controls"><label class="demo-scrub">跳到步骤<input type="range" data-demo-seek min="0" max="${last}" value="${idx}" aria-valuetext="第 ${idx} 步，共 ${last} 步"></label><div class="line-actions"><button class="btn" data-v="-1" ${!idx?'disabled':''}>上一步</button><button class="btn primary" data-v="1" ${idx===last?'disabled':''}>下一步</button><button class="quiet" data-v="reset">重置</button></div></div>${stepCodeCaption(t,'motion')}`;
}
function renderVisual(type,id,prior=-1){
 const t=tby(id),switcher=visualSwitch(t,type);
 const detail=type==='kmp'?' 第6讲 p.31 的字符串；按 p.41 的 KMP 与 p.62 的 next 建表代码演算。':type==='topo'?(showTopoStack(t)?' 使用课件的栈式入度法；按字母序压栈，后进先出。':' 当前代码与示例使用队列式入度法；课件正文亦可用栈处理零入度点。'):' 使用另选例子观察过程，课件例题见上方 PPT 依据。';
 const demoNotice='<div class="demo-origin"><strong>'+(type==='kmp'?'复演课件例子':'站内辅助示例')+'</strong>'+detail+'</div>';
 prepareVisual(id,type);
 if(type==='motion'&&motionData(t))return renderMotion(t,switcher,prior);
 if(Object.hasOwn(graphs,type))return switcher+demoNotice+renderGraphVisual(type,id)+stepCodeCaption(t,type);
 const supplied=type==='walkthrough',d=supplied?t?.walkthrough:demoSpecs[type];if(!d)return '';
 const all=visualFrames(type,t),idx=Math.min(S.step,all.length-1),f=all[idx],last=all.length-1;if(!f)return '';
 return switcher+demoNotice+`<div class="viz-head"><div><div class="panel-label">逐步演算</div><h2>${E(d.name)}</h2></div><span class="stepno">${idx} / ${last} 步</span></div>
 ${d.intro?`<p class="hint">${E(d.intro)}</p>`:''}
 ${type==='tree'?'<div class="tree-modes" aria-label="遍历方法">'+Object.entries(treeModes).map(([key,name])=>`<button class="btn ${S.demoMode===key?'primary':''}" data-demo-mode="${key}" aria-pressed="${S.demoMode===key}">${name}</button>`).join('')+'</div>':''}
 <div class="demo-board" aria-live="polite">${supplied?customBoard(f):demoBoard(type,f)+`<p class="demo-explain">${E(f.line)}</p>`}</div>
 <div class="viz-controls">${last>0?`<label class="demo-scrub">跳到步骤<input type="range" data-demo-seek min="0" max="${last}" value="${idx}" aria-valuetext="第 ${idx} 步，共 ${last} 步"></label>`:''}<div class="line-actions"><button class="btn" data-v="-1" ${!idx?'disabled':''}>上一步</button><button class="btn primary" data-v="1" ${idx===last?'disabled':''}>下一步</button><button class="quiet" data-v="reset">重置</button></div></div>${stepCodeCaption(t,type)}`;
}
const opts=(data,selected)=>data.map(([value,text])=>'<option value="'+E(value)+'" '+(value===selected?'selected':'')+'>'+E(text)+'</option>').join('');
function row(p,i){const a=S.progress.attempts[p.id];return '<a class="problem-row" href="'+path('solve',p.id)+'"><span class="count">'+String(i+1).padStart(2,'0')+'</span><div><h3>'+E(p.title)+'</h3><div class="meta">'+pill('主考点：'+topicName(p.topic))+pill(kindName[p.kind]||p.kind)+pill(p.difficulty)+priority(p)+(p.variant?pill('典型变式'):'')+(a?pill(a.state==='accepted'?'✓ 最近答对':'最近：'+(stateNames[a.state]||a.state),a.state==='accepted'?'green':''):'')+'</div></div></a>'}

function filtered(){
 const f=S.filters,gt=S.groups.find(g=>g.id===f.group);
 return S.problems.filter(p=>(!f.chapter||chapterForTopic(p.topic).id===f.chapter)&&(!gt||[p.topic,...p.related||[]].some(x=>gt.topics.some(t=>t.id===x)))&&(!f.topic||p.topic===f.topic||p.related?.includes(f.topic))&&(!f.kind||p.kind===f.kind)&&(!f.difficulty||p.difficulty===f.difficulty)&&(!f.priority||p.priority));
}
function practice(){
 const f=S.filters,group=S.groups.find(g=>g.id===f.group),cgs=f.chapter?chapterGroups(f.chapter):S.groups,top=(group?.topics||(f.chapter?chapterTopics(f.chapter):S.topics)),sel=(id,label,values)=>`<label>${label}<select data-filter="${id}">${opts([['','全部'],...values],f[id])}</select></label>`,ps=filtered(),visible=ps.slice(0,S.practiceLimit||30);
 return head('按考点练习','刷题中心','先选章节，再按知识点、题型或层次缩小范围。每道题都可以回到对应讲义。')+`<section class="panel filters" aria-label="筛选题目">${sel('chapter','章节',courseChapters().filter(c=>chapterTopics(c.id).length).map(c=>[c.id,c.title]))}${sel('group','知识单元',cgs.map(g=>[g.id,groupTitle(g)]))}${sel('topic','知识点',top.map(t=>[t.id,t.title]))}${sel('kind','题型',Object.entries(kindName))}${sel('difficulty','练习层次',['基础','进阶','综合'].map(x=>[x,x]))}<label class="check"><input type="checkbox" data-filter="priority" ${f.priority?'checked':''}>只看重点</label><button class="quiet" data-do="clear-filter">重置筛选</button></section><p class="result-count">共 <strong>${ps.length}</strong> 道符合条件${ps.length>visible.length?` · 当前显示 ${visible.length} 道`:''}</p><div class="problem-list">${ps.length?visible.map(row).join(''):'<div class="empty">没有匹配的练习，试试取消一个筛选条件。</div>'}</div>${ps.length>visible.length?'<button class="btn more-practice" data-do="more-practice">继续显示题目</button>':''}`;
}
function resultHtml(r){
 if(!r)return '';
 const correct=r.state==='accepted';
 return `<div class="result ${correct?'good':'bad'}" role="status"><h3>${correct?'浏览器校对 · 答对了':'浏览器校对 · 答案不符'}</h3><p>${E(r.message||'')}</p></div>`;
}
function solve(id){
 const p=pby(id);if(!p)return missing();
 const c=p.kind==='c',draft=S.draft[p.id]??(c?p.starter||'':''),book=S.progress.bookmarks.includes(id),r=S.results[id],stem=c?(p.examPrompt||p.prompt):p.prompt,hasOJStem=c&&p.examPrompt&&p.examPrompt!==p.prompt,answer=p.answerDisplay||p.explanation||'',reason=p.answerDisplay&&p.explanation&&p.explanation.trim()!==p.answerDisplay.trim()?p.explanation:'',objective=publicObjective(p),checked=S.progress.checked.includes(id);
 const samples=p.sample?`<div class="sample-grid"><div><span class="sample-label">样例输入</span><pre>${E(p.sample.input)}</pre></div><div><span class="sample-label">期望输出</span><pre>${E(p.sample.expected)}</pre></div></div>`:'';
 let input;
 if(c)input=`<div class="editor-shell"><div class="editor-top"><label for="codebox">源代码</label><span>C · stdin / stdout</span></div><textarea class="editor" id="codebox" data-draft maxlength="80000" spellcheck="false" autocapitalize="off" autocomplete="off" aria-describedby="editor-info">${E(draft)}</textarea></div>`;
 else if(p.kind==='choice')input=`<fieldset class="options"><legend class="visually-hidden">答案选项</legend>${(p.options||[]).map((x,i)=>{const letter=String.fromCharCode(65+i),label=String(x).replace(/^[A-Z][.、．)）]\s*/,'');return `<label class="option"><input name="choice" type="radio" data-answer value="${i}" ${String(draft)===String(i)?'checked':''}><span><b class="option-letter">${letter}</b>${E(label)}</span></label>`}).join('')}</fieldset>`;
 else input=`<label for="traceanswer" class="hint">按题目要求填写答案或序列</label><textarea rows="4" class="answer-input" id="traceanswer" data-draft maxlength="8192">${E(draft)}</textarea>`;
 return `<nav class="crumb" aria-label="当前位置"><a href="#/">首页</a><a href="#/practice">刷题中心</a><span>${E(kindName[p.kind])}</span></nav>
 <header class="solvehead"><div class="kicker">${c?'C 语言 · 笔试与自测':'知识练习'}</div><h1>${E(p.title)}</h1><div class="meta">${pill(p.difficulty)}${pill(kindName[p.kind])}${priority(p)}${p.variant?pill('典型变式'):''}<a class="topic-chip" href="${path('learn',p.topic)}">主考点：${E(topicName(p.topic))}</a></div></header>
 <div class="split">
 <div class="question-stack">
 <section class="panel question-card"><div class="question-heading"><h2>${c?'笔试题面':'题目'}</h2><button class="btn show-workspace" data-jump="workspace">${c?'去代码区':'去作答'}</button></div><div class="prose">${bodyText(stem)}</div>${p.hint?`<details class="addon hint-fold"><summary>看一条提示</summary><div class="prose">${bodyText(p.hint)}</div></details>`:''}</section>
 ${hasOJStem||samples?`<section id="judge-spec" class="panel judge-spec" tabindex="-1"><div class="panel-label">本地编程规范</div><h2>输入格式、输出要求与样例</h2>${hasOJStem?`<div class="prose">${bodyText(p.prompt)}</div>`:''}${samples}</section>`:''}
 <section class="reference-answer reference-folders" aria-labelledby="answer-title"><header><h2 id="answer-title">参考与解析</h2></header><details id="reference-detail" class="reference-fold"><summary>查看参考答案与解析</summary><div class="reference-content"><div class="prose answer-text">${answer?bodyText(answer):'<p>本题暂未整理参考答案。</p>'}</div>${reason?`<div class="prose answer-reason"><h3>为什么这样做</h3>${bodyText(reason)}</div>`:''}</div></details>${c&&p.solutionCode?`<details class="reference-fold reference-code"><summary>查看参考 C 代码</summary><div class="reference-content">${codeBlock(p.solutionCode,'参考 C 实现')}</div></details>`:''}</section>
 <section class="panel link-panel"><h2>回到知识讲义</h2>${[...new Set([p.topic,...p.related||[]])].map(t=>`<a class="row-link" href="${path('learn',t)}"><span>${t===p.topic?'主考点':'关联'}</span>${E(topicName(t))}</a>`).join('')}</section></div>
 <section id="workspace" class="panel workspace" tabindex="-1">

 <div class="workspace-header"><div><div class="panel-label">${c?'本地 C 草稿':'浏览器校对'}</div><h2>${c?'代码工作区':'我的作答'}</h2></div>${c&&p.sample?'<button class="quiet" data-jump="judge-spec">查看样例</button>':''}</div>${input}
 ${c?'<p class="judge-off"><strong>这个静态页面不编译或运行 C。</strong> 可复制草稿到本地编译器，用公开样例核对，再手动标记。</p>':!objective?'<p class="judge-off">此题没有可直接比对的公开答案格式，请自行看参考解析核对。</p>':''}
 <div class="line-actions problem-actions">${c?`<button class="btn primary" data-do="copy-draft">复制草稿</button><button class="btn" data-do="self-check" aria-pressed="${checked}">${checked?'✓ 已自查（取消标记）':'标记为已自查'}</button>`:objective?'<button class="btn primary" data-run="check">校对答案</button>':'<button class="btn" data-do="open-reference">展开参考解析</button>'}<button class="quiet" data-do="bookmark" data-problem="${E(id)}">${book?'✓ 已手动收藏':'加入错题本'}</button></div>
 <p class="hint editor-info" id="editor-info">${c?'草稿只保存在当前浏览器；自查不计入客观题答对统计。':'按公开参考答案做格式归一化后比对；结果只记录在当前浏览器。'}</p><div id="verdict">${resultHtml(r)}</div></section></div>`;
}

function wrong(){
 const ps=S.problems.filter(p=>S.progress.bookmarks.includes(p.id)||S.progress.attempts[p.id]?.everWrong);
 return head('只保存在当前浏览器','个人错题本','包括客观题校对中答错过的题，以及你手动加入的题。重新答对不会自动移出。')+'<div class="problem-list">'+(ps.length?ps.map(row).join(''):'<div class="empty">目前没有错题或收藏。<a class="btn" href="#/practice">前往刷题中心</a></div>')+'</div>';
}
function progressPage(){
 const a=S.progress.attempts,read=readset(),checked=new Set(S.progress.checked),passed=p=>!!(a[p.id]?.everAccepted||a[p.id]?.state==='accepted'),objective=S.problems.filter(p=>p.kind!=='c'&&publicObjective(p)),programs=S.problems.filter(p=>p.kind==='c'),allDone=objective.filter(passed).length;
 return head('只保存在当前浏览器','知识点进度','手动标记讲义已读；用浏览器校对客观题；C 编程可标记为已自查，不算答对。清除网站数据会清除记录。')+
 `<div class="progress-summary local-progress"><div class="metric"><strong>${read.size}/${S.topics.length}</strong>知识点已读</div><div class="metric"><strong>${objective.filter(p=>a[p.id]).length}</strong>已校对客观题</div><div class="metric"><strong>${allDone}/${objective.length}</strong>客观题答对</div><div class="metric"><strong>${checked.size}/${programs.length}</strong>C 题手动自查</div></div>
 <div class="chapter-progress">${courseChapters().filter(c=>chapterTopics(c.id).length).map(c=>{const ts=chapterTopics(c.id),all=chapterProblems(c.id),qs=all.filter(p=>p.kind!=='c'&&publicObjective(p)),cs=all.filter(p=>p.kind==='c'),done=qs.filter(passed).length;return `<details class="panel"><summary><span>${E(c.title)}</span><span class="hint">已读 ${ts.filter(t=>read.has(t.id)).length}/${ts.length} · 答对 ${done}/${qs.length}${cs.length?' · 自查 '+cs.filter(p=>checked.has(p.id)).length+'/'+cs.length:''}</span></summary><div class="progress-chapter-actions"><a class="btn" href="${path('practice',c.id)}">练本章</a></div>${ts.map(t=>{const ps=qs.filter(p=>p.topic===t.id||p.related?.includes(t.id)),doneC=cs.filter(p=>checked.has(p.id)&&(p.topic===t.id||p.related?.includes(t.id))),ok=ps.filter(passed).length;return `<div class="progress-row"><div><a href="${path('learn',t.id)}"><b>${E(t.title)}</b></a><div class="track" aria-hidden="true"><i style="width:${ps.length?100*ok/ps.length:0}%"></i></div></div><span class="hint">${read.has(t.id)?'✓ 已读':'未标记'} · 答对 ${ok}/${ps.length}${doneC.length?' · C 自查 '+doneC.length:''}</span><button class="btn" data-practice-topic="${E(t.id)}">练这个点</button></div>`}).join('')}</details>`}).join('')}</div>`;
}
function missing(){return head('NOT FOUND','这里没有这条记录','这个知识点或练习可能已更新。')+'<a class="btn" href="#/">返回首页</a>'}
function render(){const [page='',id]=route();if(page!=='choices'){S.choiceScene=null;S.choiceVariant=0}chrome(page);main.innerHTML=page===''?home():page==='learn'?learn(id):page==='choices'?choiceScreen(id):page==='practice'?practice():page==='solve'?solve(id):page==='wrong'?wrong():page==='progress'?progressPage():missing();document.title=({choices:chosenDecision(id)?.title||'选算法',learn:tby(id)?.title||'知识讲义',practice:'刷题中心',solve:pby(id)?.title||'练习',wrong:'个人错题本',progress:'知识点进度'}[page]||'数据结构期末复习')+' | 图谱自习室';if(page==='learn'&&id&&tby(id))syncCodeFocus(tby(id),true)}

function preserveDraft(t){
 const[page,id]=route();if(page==='solve'&&id&&t.matches?.('[data-draft],[data-answer]')){
  S.draft[id]=t.value;
  if(pby(id)?.kind==='c')queueStudy();
 }
}
async function copyLocal(value,anchor){
 try{if(!navigator.clipboard)throw Error();await navigator.clipboard.writeText(value);note('代码已复制。')}
 catch{
  const input=document.createElement('textarea');input.value=value;input.className='copy-fallback';document.body.append(input);input.select();let ok=false;
  try{ok=document.execCommand('copy')}catch{}
  if(ok){input.remove();anchor.focus();note('代码已复制。')}
  else{input.addEventListener('blur',()=>input.remove(),{once:true});note('可按 Ctrl+C 或 ⌘C 复制选中的代码。')}
 }
}
document.addEventListener('input',e=>preserveDraft(e.target));
document.addEventListener('change',e=>{const b=e.target;preserveDraft(b);if(b.hasAttribute('data-scene-select')){location.hash=path('choices',b.value);return}if(b.hasAttribute('data-demo-seek')){const t=tby(route()[1])||viewTopics(rawLearnView())[0];if(t&&lessonVisual(t)){S.step=Number(b.value);rerenderVisual(t);$('[data-demo-seek]')?.focus()}return}if(b.dataset.filter){const f=b.dataset.filter;S.filters[f]=f==='priority'?b.checked:b.value;S.practiceLimit=30;if(f==='chapter'){S.filters.group='';S.filters.topic='';history.replaceState(null,'',path('practice',b.value||undefined))}if(f==='group')S.filters.topic='';render();document.querySelector('[data-filter="'+f+'"]')?.focus()}});

document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-do],[data-run],[data-v],[data-v-step],[data-v-mode],[data-demo-mode],[data-choice-index],[data-jump],[data-code-target],[data-practice-topic],#skip-main');if(!b)return;
 const action=b.dataset.do,[page,id]=route();
 if(b.dataset.choiceIndex!=null){if(page==='choices')updateChoice(Number(b.dataset.choiceIndex));return}
 if(b.id==='skip-main'){e.preventDefault();main.focus();return}
 if(b.dataset.jump){e.preventDefault();const target=document.getElementById(b.dataset.jump);if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'start'})}return}
 if(b.dataset.codeTarget){
  const wrap=b.closest('.code-module-scope'),n=Number(b.dataset.codeTarget),target=wrap?.querySelector('[data-source-line="'+n+'"]');
  if(!target||!Number.isInteger(n))return;const block=target.closest('details');if(block)block.open=true;
  wrap.querySelector('.module-line')?.classList.remove('module-line');target.classList.add('module-line');target.setAttribute('tabindex','-1');target.focus({preventScroll:true});target.scrollIntoView({block:'nearest',inline:'nearest'});return;
 }
 if(action==='copy-code'){const code=b.closest('.code-figure')?.querySelector('code');if(!code)return;const value=code.hasAttribute('data-numbered')?([...code.querySelectorAll('[data-source-line] .source-text')].map(x=>x.textContent).join('\n')):code.textContent;await copyLocal(value,b);return}
 if(action==='copy-draft'){const p=pby(id),text=$('#codebox')?.value??S.draft[id]??'';if(p?.kind==='c'&&text.trim())await copyLocal(text,b);else note('草稿为空。');return}
 if(action==='open-reference'){const ref=$('#reference-detail');if(ref){ref.open=true;ref.querySelector('summary')?.focus();ref.scrollIntoView({block:'nearest'})}return}
 if(b.dataset.vMode){const t=tby(id);const option=visualModes(t).find(([key])=>key===b.dataset.vMode);if(t&&option){S.visualChoice[t.id]=option[2];rerenderVisual(t);$('[data-v-mode="'+b.dataset.vMode+'"]')?.focus()}return}if(b.dataset.demoMode){const t=tby(id)||viewTopics(rawLearnView())[0];if(lessonVisual(t)==='tree'&&Object.hasOwn(treeModes,b.dataset.demoMode)){S.demoMode=b.dataset.demoMode;S.step=0;rerenderVisual(t);$('[data-demo-mode="'+b.dataset.demoMode+'"]')?.focus()}return}if(b.dataset.v!=null||b.dataset.vStep!=null){const t=tby(id)||viewTopics(rawLearnView())[0];if(!t||!lessonVisual(t))return;const dir=b.dataset.v;S.step=b.dataset.vStep!=null?Number(b.dataset.vStep):dir==='reset'?0:Math.max(0,Math.min(visualFrames(lessonVisual(t),t).length-1,S.step+Number(dir)));rerenderVisual(t);const dest=$('[data-v="'+dir+'"]');(dest&&!dest.disabled?dest:$('[data-v="reset"]'))?.focus();return}if(b.dataset.practiceTopic){S.filters=clearFilters('',groupOf(b.dataset.practiceTopic)?.id||'',b.dataset.practiceTopic);S.practiceLimit=30;location.hash='#/practice';return}if(action==='clear-filter'){S.filters=clearFilters();S.practiceLimit=30;if(route()[1])location.hash='#/practice';else render();return}
 if(action==='mark-read'&&tby(b.dataset.topic)){
  if(!S.progress.read.includes(b.dataset.topic))S.progress.read.push(b.dataset.topic);
  savedMessage('已标记为读过。');render();return;
 }
 if(action==='bookmark'&&pby(b.dataset.problem)){
  S.progress.bookmarks=toggleRecord(S.progress.bookmarks,b.dataset.problem);
  b.textContent=S.progress.bookmarks.includes(b.dataset.problem)?'✓ 已手动收藏':'加入错题本';
  savedMessage('错题本已更新。');return;
 }
 if(action==='self-check'&&pby(id)?.kind==='c'){
  S.progress.checked=toggleRecord(S.progress.checked,id);
  const checked=S.progress.checked.includes(id);
  b.textContent=checked?'✓ 已自查（取消标记）':'标记为已自查';
  b.setAttribute('aria-pressed',String(checked));savedMessage(checked?'已记录为手动自查，未运行代码。':'已取消自查标记。');return;
 }
 if(b.dataset.run==='check'&&page==='solve'){
  const p=pby(id),answer=S.draft[id]??'';
  if(!answer.trim()){note('先填写或选择一个答案。');return}
  const correct=checkObjective(p,answer);if(correct==null)return;
  const state=storeAttempt(id,correct),ok=writeStudy();
  S.results[id]={state,message:(correct?'你的作答与公开参考答案一致。':'与参考答案不同。可重做，或展开参考解析。')+(!ok?' 本次更新无法跨刷新保留。':'')};
  const verdict=$('#verdict');if(verdict)verdict.innerHTML=resultHtml(S.results[id]);
 }
});
document.addEventListener('keydown',e=>{
 const current=e.target.closest?.('[data-choice-index]');
 if(e.ctrlKey||e.metaKey||e.altKey||!current||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
 const list=[...current.closest('.choice-options').querySelectorAll('[data-choice-index]')];
 const from=list.indexOf(current),go=e.key==='Home'?0:e.key==='End'?list.length-1:(from+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)+list.length)%list.length;
 if(!list[go])return;
 e.preventDefault();list[go].focus();updateChoice(Number(list[go].dataset.choiceIndex));
});
let loaded=false;
function syncPracticeRoute(){const[page,slug]=route();if(page!=='practice')return;const chapter=courseChapters().some(c=>c.id===slug)?slug:'';if(S.filters.chapter!==chapter){S.practiceLimit=30;S.filters=clearFilters(chapter)}}
window.addEventListener('hashchange',()=>{if(loaded){syncPracticeRoute();render();window.scrollTo(0,0);main.focus({preventScroll:true})}});

window.addEventListener('pagehide',()=>{if(loaded&&writeStudy.timer)writeStudy()});
async function boot(){
 try{
  const r=await fetch('./content.json',{credentials:'omit'});
  if(!r.ok)throw Error('无法读取复习资料（'+r.status+'）。');
  const c=await r.json();
  S.decisions=Array.isArray(c.decisions)?c.decisions:[];S.chapters=Array.isArray(c.chapters)?c.chapters:[];
  S.groups=c.groups||[];S.topics=S.groups.flatMap(g=>g.topics||[]);S.problems=c.problems||[];
  loadStudy();loaded=true;syncPracticeRoute();render();
 }catch(err){
  main.innerHTML='<section class="loading"><div class="kicker">图谱自习室</div><h1>暂时无法打开复习资料</h1><p>'+E(err.message)+'</p><p>如果是本地副本，请从 HTTP 服务器打开，不要双击 index.html。</p><button class="btn" id="retry">重试</button></section>';
  $('#retry').onclick=boot;
 }
}boot();
