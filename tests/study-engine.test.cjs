const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup({questions=['Вопрос 1','Вопрос 2'],remnoteDecks={},craftPractice={},craftTickets={}}={}) {
  const state={privateDecks:{},privateDeckMeta:{},deckFilters:{},cardSchedules:{},unmappedCardSchedules:{},assessmentEvidence:{},migrations:{},errorLog:[],studyAttempts:[],studySessionHistory:[],due:{},mastery:{},passes:{},oralEvidence:{}};
  const window={remnoteDecks,craftPractice,craftTickets,routeData:()=>({coverage:'partial'}),questionText:(k,n)=>`${k}-${n}`,status:()=>0,logStudyAttempt(){},recordStudy(){}};
  const context={window,Q:{east:questions,geo:[],rus:[]},Date,Math,Set,Map,Object,String,Number,Array,JSON,encodeURIComponent,console};
  vm.runInNewContext(fs.readFileSync(require.resolve('../study-engine.js'),'utf8'),context,{filename:'study-engine.js'});
  window.StudyEngine.init(state,()=>{});
  return {state,engine:window.StudyEngine,window};
}

test('today queue does not silently include new cards',()=>{
  const {engine,window,state}=setup({remnoteDecks:{'east-1':[{front:'Термин',back:'Определение'}]}});
  const card=engine.cardsFor('east-1')[0];
  assert.equal(engine.dueCards({question:'east-1',scope:'due'}).length,0);
  assert.equal(engine.dueCards({question:'east-1',scope:'new'}).length,1);
  state.cardSchedules[card.id]={cardId:card.id,qid:'east-1',due:Date.now()-1,reps:1};
  assert.equal(engine.dueCards({question:'east-1',scope:'due'}).length,1);
  assert.equal(engine.dueCards({question:'east-1',scope:'new'}).length,0);
});

test('ordinary question cards never reverse by attempt parity',()=>{
  const {engine}=setup({remnoteDecks:{'east-1':[{front:'Почему возникло государство?',back:'Несколько условий',type:'basic'}]}});
  const card=engine.cardsFor('east-1')[0];
  const tasks=engine.makeQuestionBundle('east-1','balanced','explain');
  assert.equal(tasks.find(x=>x.cardId===card.id).direction,'forward');
});

test('one card can independently evidence multiple declared competencies',()=>{
  const {engine}=setup();
  engine.init({privateDecks:{'east-1':[{stableId:'term-date',front:'Термин и дата',back:'Ответ',dimensions:['terminology','chronology']}]},cardSchedules:{},unmappedCardSchedules:{},assessmentEvidence:{},migrations:{},errorLog:[],studyAttempts:[],studySessionHistory:[]},()=>{});
  const card=engine.cardsFor('east-1')[0];
  engine.rateCard(card.id,4);
  const row=engine.matrixRows().find(x=>x.qid==='east-1');
  assert.equal(row.dimensions.find(x=>x.key==='terminology').result.score,4);
  assert.equal(row.dimensions.find(x=>x.key==='chronology').result.score,4);
});

test('map placement and interpretation evidence are independent',()=>{
  const {engine,state}=setup();
  engine.recordMapOutcome('east-1','river-map',{hasLocation:true,locationCorrect:false,interpretationCorrect:true,locationPrompt:'Найди реку',interpretationPrompt:'Зачем река важна?'});
  const row=engine.matrixRows().find(x=>x.qid==='east-1');
  assert.equal(row.dimensions.find(x=>x.key==='geography').result.score,1);
  assert.equal(row.dimensions.find(x=>x.key==='knowledge').result.score,4);
  assert.equal(state.errorLog.length,1);
  assert.match(state.errorLog[0].source,/локализация/);
});

test('a repeated mistake reopens an error that was marked reviewed',()=>{
  const {engine,state}=setup();
  const err=engine.logError({id:'east-1',itemId:'quiz:1',practiceId:'quiz:1',source:'quiz',prompt:'Вопрос',response:'Неверно'});
  engine.markErrorReviewed(err.identity);
  engine.logError({id:'east-1',itemId:'quiz:1',practiceId:'quiz:1',source:'quiz',prompt:'Вопрос',response:'Снова неверно'});
  assert.equal(err.status,'detected');
  assert.equal(err.occurrences,2);
});

test('skipping a session task is not recorded as knowledge evidence',()=>{
  const {engine,state}=setup();
  const result=engine.buildSession({course:'east',question:'east-1',minutes:1,focus:'balanced'});
  const task=state.studySession.tasks[0];
  assert.equal(engine.skipTask(task.id),true);
  assert.equal(state.studySession.completed[task.id].skipped,true);
  assert.equal(state.assessmentEvidence['east-1'],undefined);
});

test('partial private imports merge and stable card IDs survive content edits',()=>{
  const {engine,state}=setup({questions:['Официальная формулировка','Другой вопрос']});
  state.privateDecks['east-2']=[{front:'Старая карточка',back:'Старый ответ'}];
  const pkg=(back)=>({schemaVersion:1,questions:[{qid:'east-1',title:'Официальная формулировка',cards:[{id:'east-1:remnote:001',front:'Термин',back,level:'Ядро'}]}]});
  const legacyId=engine.cardId('east-1','Термин','Первый ответ');
  state.cardSchedules[legacyId]={cardId:legacyId,qid:'east-1',rating:4,reps:3,interval:8,ease:2.7,due:Date.now()+8*86400000,last:Date.now()};
  engine.importPrivatePackage(pkg('Первый ответ'));
  const card=engine.cardsFor('east-1')[0];
  const id=card.id;
  assert.equal(state.cardAliases[legacyId],id);
  assert.equal(state.cardSchedules[id].interval,8);
  engine.rateCard(id,4);
  const schedule={...state.cardSchedules[id]};
  const res=engine.importPrivatePackage(pkg('Исправленный ответ'));
  const updated=engine.cardsFor('east-1')[0];
  assert.equal(updated.id,id);
  assert.equal(state.cardSchedules[id].due,schedule.due);
  assert.equal(updated.verificationRequired,true);
  assert.equal(updated.contentHistory.length,1);
  assert.equal(engine.cardsFor('east-2').length,1);
  assert.equal(res.updated,1);
});


test('lesson tuple cards and object cards share canonical IDs and schedules',()=>{
 const {engine,window,state}=setup();
 window.routeData=()=>({flash:[['Причина','Объяснение']]});
 const card=engine.cardsFor('east-1')[0];
 assert(card);engine.rateCard(card.id,4);
 window.routeData=()=>({flash:[{q:'Причина',a:'Объяснение'}]});
 const same=engine.cardsFor('east-1')[0];
 assert.equal(same.id,card.id);assert.equal(engine.scheduleFor(same.id).reps,1);
});

test('exercise mistakes remain exercise mistakes and repeated failures are grouped',()=>{
 const {engine}=setup();
 engine.recordQuestionOutcome('east-1',{type:'recall',practiceId:'exercise:east-1:term',prompt:'Понятие',expected:'Определение'},1);
 const first=engine.errorTasks()[0];assert.equal(first.cardId,undefined);assert.equal(first.itemId,'exercise:east-1:term');
 engine.recordQuestionOutcome('east-1',{type:'error',errorIdentity:first.identity,prompt:'Понятие'},1);
 assert.equal(engine.errorTasks().length,1);assert.equal(engine.errorTasks()[0].occurrences,2);
});
test('exercise selection follows the same history after array insertion',()=>{
 const practices=[{id:'p-a',q:'Первый',type:'single',opts:['Да','Нет'],ok:0},{id:'p-b',q:'Второй',type:'single',opts:['Да','Нет'],ok:0}];
 const {engine,window}=setup({craftPractice:{'east-1':practices}});
 const chosen=engine.makeQuestionBundle('east-1','balanced','explain').find(t=>t.type==='quiz');assert.equal(chosen.practiceId,'p-a');
 engine.recordQuestionOutcome('east-1',{type:'quiz',practiceId:chosen.practiceId},4);
 assert.equal(engine.makeQuestionBundle('east-1','balanced','explain').find(t=>t.type==='quiz').practiceId,'p-b');
 const before=engine.exerciseId('east-1',{q:'Постоянное задание'});practices.unshift({q:'Новое'});assert.equal(engine.exerciseId('east-1',{q:'Постоянное задание'}),before);
});

test('legacy deck queues recover only matching cards and preserve the cursor',()=>{const {engine}=setup({remnoteDecks:{'east-1':[{front:'Вопрос',back:'Ответ'}]}});const id=engine.cardsFor('east-1')[0].id,old={cardIds:['unknown-before','east-1::remnote::0','unknown-after'],cursor:1,scratch:'Черновик'};const r=engine.recoverDeckReferences(old);assert.equal(r.ids[0],id);assert.equal(r.cursor,0);assert.equal(r.remaining,1);assert.equal(r.unknown.length,2);assert.equal(r.sameCurrent,true);assert.equal(old.cardIds.length,3);assert.equal(old.scratch,'Черновик')});
