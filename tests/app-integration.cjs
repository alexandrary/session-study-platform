const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..');
function loadApp(){const html=fs.readFileSync(path.join(root,'index.html'),'utf8');const dom=new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g,''),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,errors=[];w.console.error=(...args)=>errors.push(args.map(String).join(' '));w.alert=()=>{};w.confirm=()=>true;w.HTMLElement.prototype.scrollIntoView=function(){};
for(const script of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)){const source=script[1]?fs.readFileSync(path.join(root,script[1].split('?')[0]),'utf8'):script[2];require('node:vm').runInContext(source,dom.getInternalVMContext())}return{w,dom,errors}}
if(require.main===module){const {w,dom,errors}=loadApp();const run=x=>require('node:vm').runInContext(x,dom.getInternalVMContext());let screens=0,questions=0,tabs=0;
for(const page of ['home','catalog','learn','decks','review','errors','progress','oral','session','mapLab']){run(`page='${page}';render()`);assert(w.document.querySelector('main').textContent.trim());screens++}
for(const [k,count] of [['east',38],['geo',26],['rus',18]])for(let n=1;n<=count;n++){run(`openQuestion('${k}',${n})`);assert(w.document.querySelector('main h1'),'missing title '+k+n);questions++;for(const b of [...w.document.querySelectorAll('.tabs button')].filter(x=>!x.classList.contains('hidden'))){b.click();assert(w.document.querySelector('main h1'));tabs++}}
assert.equal(errors.length,0,errors.join('\n'));
run("page='catalog';render()");const cf=w.document.getElementById('courseFilter');cf.value='geo';cf.dispatchEvent(new w.Event('change'));assert.equal(w.document.querySelectorAll('.geo-ticket-visual').length,14);assert(w.document.querySelector('h1').textContent.includes('Истгео'));
run("delete state.passes['east-38'];craftRun={id:'east-38',graded:{}};finishCraftPractice('east-38')");assert.equal(run("state.passes['east-38']"),undefined);
run("openQuestion('east',1);setCraftTab('craft-oral','east-1')");w.document.getElementById('craftOralDraft').value='Коротко';run("submitCraftOral('east-1',3)");assert.equal(run("state.craftOralDraft['east-1']"),'Коротко');
run("page='mapLab';openMapExercise('near-east-1450');submitMapExercise('near-east-1450')");assert(!run("state.mapPractice.results['near-east-1450']"));
run("state.mapPractice.marker={x:48,y:24};selectMapOption(0);submitMapExercise('near-east-1450')");assert(w.document.querySelector('.map-feedback'));assert.equal(run("state.mapPractice.history.length"),1);run("openMapExercise('near-east-1450')");assert.equal(run("state.mapPractice.results['near-east-1450'].attempts"),1);
assert.equal(errors.length,0,errors.join('\n'));
console.log(JSON.stringify({screens,questions,tabs,officialGeoTickets:14,emptyPracticeRejected:true,shortOralSaved:true,emptyMapRejected:true,renderErrors:errors}));dom.window.close()}
module.exports={loadApp};
