/* Functional study additions: RemNote deck, separate card SRS, error journal. */
function sessionCardsFor(id){
  const imported=window.remnoteDecks && window.remnoteDecks[id];
  if(imported && imported.length)return imported.map(c=>[c.front,c.back,c.level,c.id]);
  const explicit=window.craftFlashcards && window.craftFlashcards[id];
  if(explicit && explicit.length)return explicit;
  const p=id.split('-'),d=routeData(p[0],Number(p[1]));
  return (d && d.flash || []).map(x=>[x.q,x.a]);
}
function craftCardsFor(id){
  const imported=window.remnoteDecks && window.remnoteDecks[id];
  if(imported && imported.length)return imported.map(c=>[c.front,c.back,c.level,c.id]);
  const explicit=window.craftFlashcards && window.craftFlashcards[id];
  if(explicit && explicit.length)return explicit;
  return (window.craftPractice && window.craftPractice[id] || []).map(q=>{
    const ans=q.type==='order'?q.order.map((item,pos)=>(pos+1)+'. '+q.items[item]).join('\n'):(q.type==='multi'?q.ok:[q.ok]).map(i=>q.opts[i]).join('; ');
    return [q.q,ans+'\n'+q.why];
  });
}
function remnotePage(){
  const run=state.deckRun, qid=run?run.qid:(document.getElementById('deckQuestion')?.value||'east-1');
  const level=run?run.level:(document.getElementById('deckLevel')?.value||'all');
  const scope=run?run.scope:(document.getElementById('deckScope')?.value||'due');
  const deck=(window.remnoteDecks && window.remnoteDecks[qid])||[];
  let h='<div class="review-page"><section class="review-hero"><div><p class="eyebrow">ПОДГОТОВЛЕННАЯ КОЛОДА · ИДМ 1–10</p><h1>Карточки с настоящим содержанием</h1><p>Подключена твоя RemNote-колода: 200 карточек из вопросов 1–10. Вопрос, ответ, уровень и интервалы хранятся отдельно от статуса билета.</p><div class="review-stats"><span><b>200</b><small>в колоде</small></span><i></i><span><b>'+cardDueItems().length+'</b><small>к повторению сейчас</small></span></div></div><div class="review-art"><span class="review-art-label">ВСПОМНИ<br>ПЕРЕД ПОВТОРОМ</span><span class="review-art-mark">↻</span></div></section>';
  if(run){
    if(run.finishedAt)h+='<section class="session-flow"><p class="eyebrow">КОЛОДА ПРОЙДЕНА</p><h2>Карточки возвращены в память</h2><p>'+run.indices.length+' карточек пройдены. История сохранена; повторение карточек не меняет готовность к билету.</p><button class="btn accent" onclick="state.deckRun=null;save();render()">Выбрать колоду</button></section>';
    else{
      const idx=run.indices[run.cursor],c=deck[idx],key=qid+'::remnote::'+idx,sch=state.cardSchedules && state.cardSchedules[key];
      h+='<section class="session-flow"><div class="session-flow-top"><div><p class="eyebrow">'+qid.toUpperCase()+' · '+escapeHtml(c.level)+'</p><h2>'+escapeHtml(course.east.items[Number(qid.split('-')[1])-1])+'</h2><p>Карточка '+(run.cursor+1)+' из '+run.indices.length+(sch?' · следующий срок '+new Date(sch.due).toLocaleDateString('ru-RU'):' · новая карточка')+'</p></div><button class="quiet" onclick="page=\'home\';render()">Пауза</button></div><div class="session-flow-steps">'+run.indices.map((_,i)=>'<i class="'+(i<run.cursor?'done':'')+'"></i>').join('')+'</div><article class="session-flow-task"><p class="eyebrow">АКТИВНОЕ ВСПОМИНАНИЕ</p><h3>'+escapeHtml(c.front)+'</h3>';
      if(run.revealed)h+='<div class="flow-feedback">'+escapeHtml(c.back).replace(/\n/g,'<br>')+'</div><div class="eval-actions"><button class="btn secondary" onclick="rateRemnoteCard(1)">Не вспомнила</button><button class="btn secondary" onclick="rateRemnoteCard(2)">С трудом</button><button class="btn secondary" onclick="rateRemnoteCard(3)">Самостоятельно</button><button class="btn accent" onclick="rateRemnoteCard(4)">Легко</button></div>';
      else h+='<p class="muted">Попробуй ответить вслух или запиши мысль в заметку, затем открой ответ.</p><textarea id="deckScratch" placeholder="Опорные слова (не обязательно)">'+escapeHtml(run.scratch||'')+'</textarea><button class="btn accent" onclick="revealRemnoteAnswer()">Показать ответ</button>';
      h+='<div class="flow-footer"><span class="muted">Адаптивный SM‑2 с четырьмя оценками. Это простая локальная реализация, не FSRS.</span><button class="btn secondary" onclick="skipRemnoteCard()">Пропустить →</button></div></article></section>';
    }
  }
  const opts=Object.keys(window.remnoteDecks||{}).map(id=>'<option value="'+id+'" '+(qid===id?'selected':'')+'>Вопрос '+id.split('-')[1]+' · '+escapeHtml(course.east.items[Number(id.split('-')[1])-1])+'</option>').join('');
  const cards=deck.filter(c=>level==='all'||c.level===level).length;
  const unseen=deck.filter((c,i)=>(level==='all'||c.level===level)&&!(state.cardSchedules&&state.cardSchedules[qid+'::remnote::'+i])).length;
  h+='<section class="training-builder"><div class="training-builder-copy"><p class="eyebrow">ВЫБРАТЬ КОЛОДУ</p><h2>Короткий подход к одному вопросу</h2><div class="training-controls"><label>Вопрос<select id="deckQuestion" onchange="render()">'+opts+'</select></label><label>Уровень<select id="deckLevel" onchange="render()"><option value="all">Все уровни</option><option value="Ядро" '+(level==='Ядро'?'selected':'')+'>Ядро</option><option value="Углубление" '+(level==='Углубление'?'selected':'')+'>Углубление</option><option value="Устный экзамен" '+(level==='Устный экзамен'?'selected':'')+'>Устная структура</option></select></label><label>Очередь<select id="deckScope"><option value="due" '+(scope==='due'?'selected':'')+'>Просроченные и новые</option><option value="new" '+(scope==='new'?'selected':'')+'>Только новые</option><option value="hard" '+(scope==='hard'?'selected':'')+'>Сложные</option><option value="all" '+(scope==='all'?'selected':'')+'>Вся колода</option></select></label></div><div class="overview-stats"><span><b>'+cards+'</b><small>выбрано по уровню</small></span><span><b>'+unseen+'</b><small>ещё новые</small></span></div><div class="training-builder-foot"><small>Повторение карточки не сдвигает дату проверки всего билета.</small><button class="btn accent" onclick="startRemnoteDeck()">Начать ↗</button></div></div></section></div>';
  return h;
}
function startRemnoteDeck(){
  const qid=document.getElementById('deckQuestion')?.value||'east-1',level=document.getElementById('deckLevel')?.value||'all',scope=document.getElementById('deckScope')?.value||'due',deck=window.remnoteDecks[qid]||[];
  let indices=deck.map((c,i)=>i).filter(i=>level==='all'||deck[i].level===level);
  if(scope==='due')indices=indices.filter(i=>!state.cardSchedules?.[qid+'::remnote::'+i]||state.cardSchedules[qid+'::remnote::'+i].due<=Date.now());
  if(scope==='new')indices=indices.filter(i=>!state.cardSchedules?.[qid+'::remnote::'+i]);
  if(scope==='hard')indices=indices.filter(i=>(state.cardSchedules?.[qid+'::remnote::'+i]?.rating||5)<=2);
  if(!indices.length){alert('В этой выборке нет карточек. Выбери другой уровень или режим очереди.');return}if(scope!=='all')indices=indices.slice(0,5);
  state.deckRun={qid,level,scope,indices,cursor:0,revealed:false,createdAt:Date.now()};page='decks';save();render();
}
function revealRemnoteAnswer(){const r=state.deckRun;r.scratch=document.getElementById('deckScratch')?.value||'';r.revealed=true;save();render()}
function rateRemnoteCard(rating){
  const r=state.deckRun;if(!r||!r.revealed)return;const idx=r.indices[r.cursor],key=r.qid+'::remnote::'+idx,card=window.remnoteDecks[r.qid][idx];
  applyCardRating(key,rating);recordStudy('cards',key);logStudyAttempt({kind:'card',id:r.qid,card:key,result:Number(rating),correct:Number(rating)>=3});
  if(Number(rating)<=1)logStudyError({id:r.qid,source:'RemNote',prompt:card.front,response:r.scratch||'Не вспомнила',detail:card.back,key:key+'|'+Date.now()});
  r.cursor++;r.revealed=false;r.scratch='';if(r.cursor>=r.indices.length)r.finishedAt=Date.now();save();render();
}
function skipRemnoteCard(){const r=state.deckRun;r.cursor++;r.revealed=false;r.scratch='';if(r.cursor>=r.indices.length)r.finishedAt=Date.now();save();render()}
function openRemnoteCard(qid,index){state.deckRun={qid,level:'all',scope:'due',indices:[index],cursor:0,revealed:false,createdAt:Date.now()};page='decks';save();render()}
function openDueCard(id,index,source){if(source==='remnote'){openRemnoteCard(id,index);return}const p=id.split('-');activeCourse=p[0];activeQ=Number(p[1]);tab='craft-cards';craftFlashN=index;page='learn';save();render()}
function completeSessionCard(taskId,rating){
  const s=state.studySession,t=s?.tasks?.[s.cursor];if(!t||t.id!==taskId||!s.revealed?.[taskId]){alert('Сначала попробуй вспомнить ответ и открой карточку для сверки.');return}
  const deck=sessionCardsFor(t.qid),idx=t.cardIndex||0,source=(window.remnoteDecks&&window.remnoteDecks[t.qid])?'remnote':(window.craftFlashcards&&window.craftFlashcards[t.qid])?'craft':'lesson',key=t.qid+'::'+source+'::'+idx;
  applyCardRating(key,rating);recordStudy('cards',key);logStudyAttempt({kind:'card',id:t.qid,card:key,result:Number(rating),correct:Number(rating)>=3});
  if(Number(rating)<=1)logStudyError({id:t.qid,source:'карточка',prompt:deck[idx]?.[0]||'',response:'Не вспомнила',detail:'Вернись к разделу и пройди карточку повторно.',key:key+'|'+Date.now()});
  s.completed=s.completed||{};s.completed[taskId]={rating:Number(rating),at:Date.now(),card:key};s.cursor++;if(s.cursor>=s.tasks.length)s.completedAt=Date.now();save();render();
}
function revealSessionCard(taskId){const s=state.studySession;s.revealed=s.revealed||{};s.revealed[taskId]=true;save();render()}
function review(){
  let q=reviewQuestions(),cards=cardDueItems();if(!cards.length)return q;
  const items=cards.map((c,i)=>{const bits=c.key.split('::'),id=bits[0],source=bits[1],idx=Number(bits[2]),deck=source==='remnote'?(window.remnoteDecks?.[id]||[]).map(x=>[x.front,x.back]):source==='craft'?craftCardsFor(id):sessionCardsFor(id),front=deck[idx]?.[0]||'Карточка',p=id.split('-'),k=p[0],n=Number(p[1]);
    return '<article class="review-card"><div class="review-card-index"><span>'+String(i+1).padStart(2,'0')+'</span><small>КАРТОЧКА · '+escapeHtml(id.toUpperCase())+'</small></div><div class="review-card-copy"><span class="review-chip '+k+'">'+escapeHtml(course[k]?.short||k)+'</span><h3>'+escapeHtml(front)+'</h3><p>Карточка и вопрос имеют отдельные сроки повторения.</p></div><div class="review-card-actions"><button class="btn accent" onclick="openDueCard(\''+id+'\','+idx+',\''+source+'\')">Повторить карточку ↗</button></div></article>';
  }).join('');
  return q+'<section class="review-list"><div class="review-list-head"><div><p class="eyebrow">КАРТОЧКИ В ОЧЕРЕДИ</p><h2>'+cards.length+' карточек к повторению</h2></div></div><div class="review-items">'+items+'</div></section>';
}
function resolveStudyErrorAt(index){const e=(state.errorLog||[])[Number(index)];if(e){e.resolved=true;e.resolvedAt=Date.now();save();render()}}
function errorsPage(){
 const all=state.errorLog||[],open=all.filter(x=>!x.resolved),closed=all.filter(x=>x.resolved);
 let h='<div class="review-page"><section class="review-hero"><div><p class="eyebrow">ЖУРНАЛ ПОПЫТОК · БЕЗ ШТРАФОВ</p><h1>Ошибки — это маршрут, не приговор</h1><p>Здесь собраны фактические затруднения из проверок, ответов и карточек. Разбери причину, вернись к вопросу и только потом закрой запись.</p><div class="review-stats"><span><b>'+open.length+'</b><small>нужно разобрать</small></span><i></i><span><b>'+closed.length+'</b><small>разобрано</small></span></div></div><div class="review-art"><span class="review-art-label">ПОНЯТЬ<br>ГДЕ СПОТКНУЛАСЬ</span><span class="review-art-mark">↗</span></div></section>';
 if(open.length)h+='<section class="error-list">'+open.map((e,i)=>{const p=(e.id||'').split('-'),k=p[0],n=Number(p[1]),button=course[k]?.items?.[n-1]?'<button class="btn secondary" onclick="openQuestion(\''+k+'\','+n+')">Открыть вопрос ↗</button>':'';return '<article class="error-entry"><div class="error-meta">'+new Date(e.at).toLocaleString('ru-RU')+' · '+escapeHtml(e.source||'проверка')+' · '+escapeHtml((e.id||'').toUpperCase())+'</div><h3>'+escapeHtml(e.prompt||'Затруднение при воспроизведении')+'</h3>'+(e.response?'<p><b>Ответ:</b> '+escapeHtml(e.response)+'</p>':'')+(e.detail?'<p>'+escapeHtml(e.detail)+'</p>':'')+'<div class="eval-actions">'+button+'<button class="btn accent" onclick="resolveStudyErrorAt('+all.indexOf(e)+')">Вернулась и проверила</button></div></article>'}).join('')+'</section>';
 else h+='<section class="review-empty"><p class="eyebrow">ОТКРЫТЫХ ОШИБОК НЕТ</p><h2>Пока всё чисто</h2><p>Ошибки из тестов и карточек появятся здесь вместе с объяснением и ссылкой на исходный вопрос.</p><button class="btn accent" onclick="page=\'session\';render()">Начать тренировку</button></section>';
 if(closed.length)h+='<details class="error-entry"><summary>Разобрано ранее · '+closed.length+'</summary>'+closed.slice(0,25).map(e=>'<p class="error-meta">'+escapeHtml((e.id||'').toUpperCase())+' · '+escapeHtml(e.prompt||'')+'</p>').join('')+'</details>';
 return h+'</div>';
}
function render(){
 document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
 const main=document.getElementById('main');
 if(page==='home')main.innerHTML=home();
 if(page==='catalog')main.innerHTML=catalog();
 if(page==='learn')main.innerHTML=learn();
 if(page==='decks')main.innerHTML=remnotePage();
 if(page==='review')main.innerHTML=review();
 if(page==='errors')main.innerHTML=errorsPage();
 if(page==='oral')main.innerHTML=oral();
 if(page==='session')main.innerHTML=trainingPage();
 if(transientNotice){main.innerHTML='<div class="xp-toast" role="status">'+transientNotice+'</div>'+main.innerHTML;transientNotice=''}
 bind();if(page==='catalog')updateCount();
}
render();
const workbenchBaseHome=home;
home=function(){
  const due=dueItems().length,cards=cardDueItems().length,weak=Object.keys(state.mastery||{}).filter(id=>status(id)===2||status(id)===3).length,minutes=[10,15,25,45,60].includes(Number(state.plannerMinutes))?Number(state.plannerMinutes):15;
  return workbenchBaseHome()+'<section class="session-flow"><div class="session-flow-top"><div><p class="eyebrow">ПЛАН НА СЕГОДНЯ · ПО ТВОИМ ДАННЫМ</p><h2>Один следующий шаг</h2><p>'+due+' вопрос(а) и '+cards+' карточек уже в очереди · '+weak+' слабых вопрос(а). Цифры считаются по реальным отметкам, пропуски дней ничего не выдумывают.</p></div><div class="training-controls"><label>Сколько есть времени?<select onchange="state.plannerMinutes=Number(this.value);save();render()"><option value="10" '+(minutes===10?'selected':'')+'>10 минут</option><option value="15" '+(minutes===15?'selected':'')+'>15 минут</option><option value="25" '+(minutes===25?'selected':'')+'>25 минут</option><option value="45" '+(minutes===45?'selected':'')+'>45 минут</option><option value="60" '+(minutes===60?'selected':'')+'>60 минут</option></select></label><button class="btn accent" onclick="startPlannerSession()">Начать план ↗</button></div></div><p class="muted">'+(due?'Приоритет — вопросы к повторению.':weak?'Приоритет — слабые вопросы.':'Очередь повторения пуста: начни со смешанной практики.')+' Карточки остаются в собственной очереди повторения.</p></section>';
};
const workbenchBaseBuildTraining=buildTraining;
buildTraining=function(){
  const before=state.studySession?.id;workbenchBaseBuildTraining();const s=state.studySession;if(!s||s.id===before||!s.tasks?.length)return;
  let used=0,steps=[];for(const t of s.tasks){const effort=Number(t.minutes)||3;if(used+effort>Number(s.minutes)&&steps.length)break;steps.push(t);used+=effort}
  s.tasks=steps.length?steps:[s.tasks[0]];s.items=[...new Set(s.tasks.map(t=>t.qid))];s.estimatedMinutes=used;s.cursor=0;s.completed={};s.responses={};s.checks={};s.selections={};s.checked={};save();render();
};
function startPlannerSession(){page='session';render();const time=String(state.plannerMinutes||15),select=document.getElementById('sessionLength'),focus=document.getElementById('sessionFocus');if(select)select.value=time;if(focus)focus.value=dueItems().length?'due':Object.keys(state.mastery||{}).some(id=>status(id)===2||status(id)===3)?'weak':'balanced';buildTraining()}
render();
const workbenchBaseSaveOral=saveOral;
saveOral=function(result){
  if(!oralQ)return;const id=oralQ.id.toLowerCase(),n=Number(result);recordStudy('orals',id);logStudyAttempt({kind:'oral',id,result:n,at:Date.now()});
  if(n<=2){state.mastery[id]=2;state.passes[id]=false;delete state.oralEvidence[id];state.due[id]=Date.now();logStudyError({id,source:'устный прогон',prompt:oralQ.text,response:state.oralDraft?.[id]||'',detail:'Отметила, что ответ пока не получается без опоры. Вернись к плану ответа и попробуй снова.',key:id+'|oral|'+Date.now()});save();transientNotice='Устная попытка сохранена и поставлена в очередь повторения.';render();return}
  if(status(id)<3)state.mastery[id]=3;state.due[id]=Date.now()+86400000;save();transientNotice=n===4?'Самостоятельный устный ответ сохранён как попытка; для официального статуса готовности нужна проверка в уроке.':'Ответ с опорой сохранён. Можно повторить завтра.';render();
};
