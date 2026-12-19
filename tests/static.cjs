'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const c=JSON.parse(read('content.json')),source=read('ui.js'),index=read('index.html');
assert(fs.existsSync(path.join(root,'.nojekyll')));
for(const asset of ['./ui.css','./ui.js'])assert(index.includes('"'+asset+'"'));
assert.equal((source.match(/\bfetch\s*\(/g)||[]).length,1);
assert.match(source,/fetch\('\.\/content\.json'/);
assert(!/\/api\/|signout-with-chatgpt|signin-with-chatgpt/.test(source));
const ids=new Set(c.groups.flatMap(g=>g.topics.map(t=>t.id)));
const knownProblems=new Set(c.problems.map(p=>p.id));
assert.equal(ids.size,c.groups.flatMap(g=>g.topics).length);
assert.equal(knownProblems.size,c.problems.length);
for(const p of c.problems){assert(ids.has(p.topic),p.id);for(const id of p.related||[])assert(ids.has(id),p.id+':'+id)}
for(const example of c.decisions||[])for(const v of example.variants||[])assert(ids.has(v.topic),example.id);
const privateNames=new Set(['tests','hiddenTests','judgeTests','judgeKeys','keys','gradingKey','loginCode','inviteCode','apiKey','token']);
function noPrivateFields(x,where='content'){if(Array.isArray(x))x.forEach((v,i)=>noPrivateFields(v,where+'/'+i));else if(x&&typeof x==='object')for(const [k,v] of Object.entries(x)){assert(!privateNames.has(k),where+'/'+k);noPrivateFields(v,where+'/'+k)}}
noPrivateFields(c);
for(const secretPath of ['.git','server.py','judge-tests.json','worker.mjs','content-source','drizzle'])if(secretPath!=='.git')assert(!fs.existsSync(path.join(root,secretPath)));
const htmlStore=new Map(),storage=new Map(),listeners=new Map();
function frontend(pathname='/graph-study-lab/',providedStore=storage){
 const context=vm.createContext({
  document:{querySelector:(q)=>htmlStore.get(q)||{innerHTML:'',textContent:'',classList:{add(){},remove(){}}},addEventListener:(event,fn)=>listeners.set(event,fn)},
  window:{addEventListener(){}},
  localStorage:{getItem:key=>providedStore.get(key)||null,setItem:(key,value)=>providedStore.set(key,value)},
  location:{pathname,hash:'#/'},URL,URLSearchParams,setTimeout,clearTimeout
 });
 const run=s=>vm.runInContext(s,context),put=(k,v)=>run(k+'='+JSON.stringify(v)),plain=s=>JSON.parse(JSON.stringify(run(s)));
 run(source.replace(/boot\(\);\s*$/,''));
 for(const k of ['chapters','groups','problems','decisions'])put('S.'+k,c[k]||[]);
 run('S.topics=S.groups.flatMap(g=>g.topics)');
 return {run,put,plain};
}
const f=frontend();
const acceptable=c.problems.filter(p=>p.kind!=='c');
const program=c.problems.filter(p=>p.kind==='c');
assert.equal(f.run('S.problems.filter(p=>publicObjective(p)).length'),acceptable.length);
for(const p of acceptable){
 const id=JSON.stringify(p.id),key=f.plain('publicObjective(pby('+id+'))');
 assert(key,p.id);
 const v=p.kind==='choice'?String.fromCharCode(0xff21+key.option):' '+key.answer.replace(/ /g,'，\t').replace(/-/g,'−')+' ';
 assert.equal(f.run('checkObjective(pby('+id+'),'+JSON.stringify(v)+')'),true,p.id);
 assert.equal(f.run('checkObjective(pby('+id+'),"not-a-correct-sequence-xyz")'),false,p.id);
 const html=f.run('solve('+id+')');assert.match(html,/data-run="check"/,p.id);
 assert.match(html,/<details id="reference-detail" class="reference-fold">/,p.id);
}
for(const p of program){
 const html=f.run('solve('+JSON.stringify(p.id)+')');
 assert.match(html,/静态页面不编译或运行 C/);assert.match(html,/id="codebox"/);
 assert(html.includes('data-do="self-check"'));assert(!html.includes('data-run="check"'));
 assert.match(html,/查看参考 C 代码|参考与解析/);assert(!html.includes('提交判题')&&!html.includes('运行样例'));
}
const tId=[...ids][0],q=acceptable[0],prog=program[0];
f.put('S.progress.read',[tId]);f.put('S.progress.bookmarks',[q.id]);f.put('S.progress.checked',[prog.id]);f.put('S.draft['+JSON.stringify(prog.id)+']','int main(void) { return 0; } ');
f.run('storeAttempt('+JSON.stringify(q.id)+',false)');f.run('storeAttempt('+JSON.stringify(q.id)+',true)');
assert(f.run('writeStudy()'));
const g=frontend('/graph-study-lab/index.html');g.run('loadStudy()');
assert.deepEqual(g.plain('S.progress.read'),[tId]);assert.deepEqual(g.plain('S.progress.bookmarks'),[q.id]);assert.deepEqual(g.plain('S.progress.checked'),[prog.id]);
assert.deepEqual(g.plain('S.progress.attempts['+JSON.stringify(q.id)+']'),{state:'accepted',tries:2,everWrong:true,everAccepted:true});
assert.equal(g.run('S.draft['+JSON.stringify(prog.id)+']'),'int main(void) { return 0; } ');
assert(!g.run('S.progress.attempts['+JSON.stringify(prog.id)+']'));
assert.match(g.run('wrong()'),/当前浏览器/);assert.match(g.run('progressPage()'),/自查/);
assert(g.run('home()').includes('href="#/practice"'));
for(const t of c.groups.flatMap(g=>g.topics)){
 const html=g.run('learn('+JSON.stringify(t.id)+')');
 if(t.firstLook)assert(html.includes('first-look'),t.id);
 if(t.visual||t.walkthrough)assert(html.includes('id="visual"'),t.id);
}
for(const decision of c.decisions||[]){
 g.put('location.hash','#/choices/'+decision.id);assert(g.run('choiceScreen('+JSON.stringify(decision.id)+')').includes('当前条件'),decision.id);
}
console.log({topics:ids.size,questions:c.problems.length,clientChecked:acceptable.length,cSelfCheck:program.length,scenarios:c.decisions?.length||0});
console.log('Static assets, public-answer checking, local persistence across reload, C manual-only mode and original content routes passed.');
