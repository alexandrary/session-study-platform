/* One source of truth for cards, SRS, practice selection and evidence.
   No learner answers or imported personal decks are shipped in this file. */
(() => {
  const DAY = 86400000;
  const norm = value => String(value || '').normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  const normTitle = value => norm(value).replace(/[–—−]/g, '-').replace(/\s*([.,;:!?])\s*/g, '$1 ').replace(/н\.\s*э\./g, 'н.э.').replace(/т\.\s*н\./g, 'т.н.').replace(/\s*\)\s*$/,' )').replace(/\s+/g,' ').replace(/\s+\)/g,')').replace(/\s+$/,'');
  const DIMENSIONS = new Set(['knowledge','terminology','chronology','geography','causality','comparison','sources','historiography','structure','oral','argumentation','material','review']);
  const dimensionAliases = {terms:'terminology',space:'geography'};
  const canonicalDimension = value => dimensionAliases[value] || (DIMENSIONS.has(value) ? value : null);
  const hash = value => {
    let h = 2166136261;
    for (const ch of value) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  };
  let stateRef = null, saveRef = null;
  const engine = {
    init(state, save) {
      stateRef = state; saveRef = save;
      const s = stateRef;
      s.privateDecks ||= {};
      s.privateDeckMeta ||= {};
      s.cardAliases ||= {};
      s.cardContentVersions ||= {};
      s.deckFilters ||= { course: 'east', question: 'all', level: 'all', type: 'all', scope: 'due', limit: 20 };
      s.unmappedCardSchedules ||= {};
      s.assessmentEvidence ||= {};
      s.migrations ||= {};
      s.errorLog ||= [];
      s.errorLog=s.errorLog.map(e=>e.status?e:{...e,identity:e.identity||e.key||`${e.id||''}|legacy|${norm(e.prompt)}`,status:e.resolved?'reviewed':'detected',legacyStatus:e.resolved?'resolved-unverified':undefined});
      s.studyAttempts ||= [];
      s.studySessionHistory ||= [];
      // Old builds used `terms` and `space`; preserve those records while
      // exposing the more precise competency names to the current matrix.
      for (const row of Object.values(s.assessmentEvidence)) {
        if (!row || typeof row !== 'object') continue;
        for (const [oldKey, newKey] of Object.entries(dimensionAliases)) {
          if (row[oldKey] && !row[newKey]) row[newKey] = row[oldKey];
        }
      }
      this.migrateSchedules();
      this.rebuildIndex();
      for(const e of s.errorLog)if(e.cardId&&!this.cardById(e.cardId)){e.itemId||=e.cardId;delete e.cardId;}
      saveRef();
    },
    get state() { return stateRef; },
    questionIds(courseKey = 'all') {
      const data = typeof Q !== 'undefined' ? Q : {};
      return Object.entries(data).filter(([k]) => courseKey === 'all' || k === courseKey)
        .flatMap(([k, questions]) => questions.map((_, i) => `${k}-${i + 1}`));
    },
    cardId(qid, front, back) { return `card:${qid}:${hash(`${norm(front)}\u241f${norm(back)}`)}`; },
    normalizeCard(qid, item, origin = 'lesson') {
      const front = Array.isArray(item) ? item[0] : (item.front ?? item.q ?? item.prompt ?? '');
      const back = Array.isArray(item) ? item[1] : (item.back ?? item.a ?? item.answer ?? '');
      if (!String(front).trim() || !String(back).trim()) return null;
      const level = Array.isArray(item) ? item[2] : item.level;
      const type = Array.isArray(item) ? item[4] : item.type;
      const sourceId = item && !Array.isArray(item)
        ? (item.stableId || item.uid || item.cardUid || (origin === 'private' && item.id && !String(item.id).startsWith(`card:${qid}:`) ? item.id : null))
        : null;
      // Keep old content-derived IDs intact so existing schedules continue to
      // resolve. New imported cards can carry a stableId independent of text.
      const id = sourceId ? `card:${qid}:stable:${encodeURIComponent(String(sourceId))}` : this.cardId(qid, front, back);
      const declared = item && !Array.isArray(item) ? item.dimensions || item.dimension || item.competency : null;
      const dimensions = [...new Set((Array.isArray(declared) ? declared : declared ? [declared] : []).map(canonicalDimension).filter(Boolean))];
      return {
        id, qid, front: String(front), back: String(back),
        level: level || 'Ядро', levelKey: (Array.isArray(item) ? item[5] : item.levelKey) || this.levelKey(level),
        type: type || 'basic', origin, origins: [origin],
        contentHash: hash(`${norm(front)}\u241f${norm(back)}`), dimensions,
        contentVersion: Number(item?.contentVersion)||1,
        contentHistory: Array.isArray(item?.contentHistory)?item.contentHistory:[],
        verificationRequired: item?.verificationRequired===true,
        extraDetails: (Array.isArray(item) ? item[6] : item.extraDetails) || [],
        tags: (Array.isArray(item) ? item[7] : item.tags) || []
      };
    },
    levelKey(label) {
      return ({'Ядро':'core','Понимание':'understanding','Углубление':'deepening','Синтез':'synthesis','Устный экзамен':'synthesis'})[label] || 'core';
    },
    rawDeck(qid, origin) {
      if (origin === 'package') return window.learningPackages?.[qid]?.cards||[];
      if (origin === 'private') return stateRef?.privateDecks?.[qid] || [];
      if (origin === 'remnote') return window.remnoteDecks?.[qid] || [];
      if (origin === 'craft') {
        const explicit = window.craftFlashcards?.[qid];
        if (explicit?.length) return explicit;
        return (window.craftPractice?.[qid] || []).filter(q=>['single','multi','order'].includes(q.type)).map(q => {
          const back = q.type === 'order' ? q.order.map((item, pos) => `${pos + 1}. ${q.items[item]}`).join('\n')
            : (q.type === 'multi' ? q.ok : [q.ok]).map(i => q.opts[i]).join('; ');
          return { front:q.q, back:`${back}${q.why ? `\n${q.why}` : ''}`, type:q.type === 'order' ? 'structural' : 'basic', origin:'craft' };
        });
      }
      const [course, n] = qid.split('-');
      const d = window.routeData?.(course, Number(n));
      return d?.flash || [];
    },
    cardsFor(qid) {
      const found = new Map();
      for (const origin of ['private','remnote','craft','lesson','package']) {
        for (const raw of this.rawDeck(qid, origin)) {
          const card = this.normalizeCard(qid, raw, origin);
          if (!card) continue;
          const fingerprint = `${norm(card.front)}\u241f${norm(card.back)}`;
          const existing = found.get(fingerprint);
          if (existing) {
            existing.origins = [...new Set([...existing.origins, origin])];
            if (origin === 'private') {
              existing.level = card.level; existing.levelKey = card.levelKey;
              existing.type = card.type; existing.extraDetails = card.extraDetails;
            }
          } else found.set(fingerprint, card);
        }
      }
      return [...found.values()].map(card=>stateRef?.cardEdits?.[card.id]?{...card,...stateRef.cardEdits[card.id],id:card.id,qid:card.qid,verificationRequired:true}:card);
    },
    tuple(card) { return [card.front, card.back, card.level, card.id, card.type, card.levelKey, card.extraDetails, card.tags]; },
    rebuildIndex() {
      this.index = new Map();
      for (const qid of this.questionIds()) for (const card of this.cardsFor(qid)) this.index.set(card.id, card);
    },
    cardById(id) { const resolved=this.resolveCardId(id); return this.index?.get(resolved) || this.questionIds().flatMap(q => this.cardsFor(q)).find(c => c.id === resolved) || null; },
    recoverDeckReferences(run) {
      const references=Array.isArray(run?.cardIds)?run.cardIds:[],resolved=[],unknown=[];
      for(let index=0;index<references.length;index++){
        const ref=references[index];let card=this.cardById(ref);
        if(!card&&typeof ref==='string'){
          const parts=ref.split('::');
          if(parts.length===3&&/^\d+$/.test(parts[2])&&['craft','remnote','lesson'].includes(parts[1])){
            const raw=this.legacyDeck(parts[0],parts[1])[Number(parts[2])],old=raw?this.normalizeCard(parts[0],raw,parts[1]):null;
            const matches=old?this.cardsFor(parts[0]).filter(c=>norm(c.front)===norm(old.front)&&norm(c.back)===norm(old.back)):[];
            if(matches.length===1)card=matches[0];
          }
        }
        if(card)resolved.push({index,id:card.id});else unknown.push({index,reference:ref});
      }
      const oldCursor=Math.max(0,Number(run?.cursor)||0),cursor=resolved.filter(x=>x.index<oldCursor).length;
      return {ids:resolved.map(x=>x.id),cursor,remaining:Math.max(0,resolved.length-cursor),unknown,sameCurrent:resolved.some(x=>x.index===oldCursor)};
    },
    legacyDeck(qid, source) {
      if (source === 'remnote') return (window.remnoteDecks?.[qid] || []).map(c => [c.front,c.back,c.level,c.id,c.type,c.levelKey]);
      if (source === 'craft') {
        const x = window.craftFlashcards?.[qid];
        if (x?.length) return x;
        const practice = window.craftPractice?.[qid] || [];
        if (practice.length) return this.rawDeck(qid, 'craft');
        return [];
      }
      if (source === 'lesson') {
        const [k,n] = qid.split('-');
        return (window.routeData?.(k,Number(n))?.flash || []).map(x => Array.isArray(x)?x:[x.q,x.a]);
      }
      return [];
    },
    migrateSchedules() {
      const s = stateRef;
      if (s.migrations.cardIdsV1) return;
      s.cardSchedules ||= {}; s.unmappedCardSchedules ||= {};
      for (const [oldKey, schedule] of Object.entries(s.cardSchedules)) {
        if (oldKey.startsWith('card:')) continue;
        const parts = oldKey.split('::');
        if (parts.length !== 3 || !/^\d+$/.test(parts[2])) {
          s.unmappedCardSchedules[oldKey] ||= schedule; continue;
        }
        const [qid, source, indexText] = parts, index = Number(indexText), legacy = this.legacyDeck(qid, source);
        const raw = legacy[index];
        if (!raw) { s.unmappedCardSchedules[oldKey] ||= schedule; continue; }
        const card = this.normalizeCard(qid, raw, source);
        if (!card) { s.unmappedCardSchedules[oldKey] ||= schedule; continue; }
        const matches = this.cardsFor(qid).filter(x => this.cardId(qid,x.front,x.back) === card.id);
        if (matches.length !== 1) { s.unmappedCardSchedules[oldKey] ||= schedule; continue; }
        const prior = s.cardSchedules[card.id];
        if (!prior || Number(schedule.last || 0) > Number(prior.last || 0)) s.cardSchedules[card.id] = {...schedule, cardId:card.id, qid, migratedFrom:oldKey};
        delete s.cardSchedules[oldKey];
      }
      s.migrations.cardIdsV1 = { at:Date.now(), mapped:Object.values(s.cardSchedules).filter(x=>x?.migratedFrom).length, archived:Object.keys(s.unmappedCardSchedules).length };
    },
    dueCards({course='all', question='all', level='all', type='all', scope='due', block='all'} = {}) {
      const now = Date.now(), all = this.questionIds(course).filter(qid=>question==='all'||qid===question).flatMap(qid => this.cardsFor(qid));
      return all.filter(c => {
        const s = stateRef.cardSchedules?.[c.id];
        if (question !== 'all' && c.qid !== question) return false;
        if(block!=='all'&&window.topicBlock?.(...c.qid.split('-').map((x,i)=>i?Number(x):x))!==block)return false;
        if (level !== 'all' && c.levelKey !== level && c.level !== level) return false;
        if (type !== 'all' && c.type !== type) return false;
      if (scope === 'due') return !!s && Number(s.due || 0) <= now;
      if (scope === 'today') return !!s && Number(s.due || 0) <= now + DAY;
      if (scope === 'overdue') return !!s && Number(s.due || 0) < now;
        if (scope === 'new') return !s;
        if (scope === 'hard') return Boolean(stateRef.problemCards?.[c.id]) || (s?.rating || 5) <= 2;
        return true;
      });
    },
    resolveCardId(cardId) { return stateRef.cardAliases?.[cardId] || cardId; },
    scheduleFor(cardId) { const id=this.resolveCardId(cardId); return stateRef.cardSchedules?.[id] || stateRef.cardSchedules?.[cardId] || null; },
    rateCard(cardId, rating, response = '') {
      cardId=this.resolveCardId(cardId);
      const card = this.cardById(cardId), r = Math.max(1,Math.min(4,Number(rating)||1));
      if (!card) return null;
      const s = stateRef; s.cardSchedules ||= {};s.cardUndo={cardId,qid:card.qid,schedule:s.cardSchedules[cardId]?JSON.parse(JSON.stringify(s.cardSchedules[cardId])):null,evidence:JSON.parse(JSON.stringify(s.assessmentEvidence[card.qid]||{})),errors:JSON.parse(JSON.stringify((s.errorLog||[]).filter(e=>e.cardId===cardId))),attempts:(s.studyAttempts||[]).filter(e=>e.card===cardId),deckRun:s.deckRun?JSON.parse(JSON.stringify(s.deckRun)):null};
      const prev = s.cardSchedules[cardId] || {}, now = Date.now();
      let interval = Number(prev.interval)||0, ease = Number(prev.ease)||2.5, reps = Number(prev.reps)||0;
      if (r === 1) { reps=0; interval=1; ease=Math.max(1.3,ease-.2); }
      else if (r === 2) { reps++; interval=Math.max(1,Math.round((interval||1)*1.2)); }
      else if (r === 3) { reps++; interval=interval<1?2:Math.max(2,Math.round(interval*ease)); }
      else { reps++; ease=Math.max(1.3,ease+.15); interval=interval<1?4:Math.max(3,Math.round(interval*ease*1.25)); }
      s.cardSchedules[cardId] = {cardId,qid:card.qid,rating:r,reps,interval,ease,due:now+(r===1?10*60000:interval*DAY),phase:r===1?'relearning':reps<2?'learning':'review',last:now};
      window.logStudyAttempt?.({kind:'card',id:card.qid,card:cardId,result:r,correct:r>=3,level:card.levelKey,type:card.type});
      window.recordStudy?.('cards', cardId);
      for (const dimension of this.dimensionsForCard(card)) this.recordEvidence(card.qid, dimension, r, {source:'card',itemId:cardId});
      if (r <= 1) this.logError({id:card.qid,cardId,source:'карточка',prompt:card.front,response:response||'Не вспомнила',detail:card.back});
      else this.resolveMatchingErrors(cardId, r);
      saveRef();
      return s.cardSchedules[cardId];
    },
    undoCardRating(){const u=stateRef.cardUndo;if(!u)return false;if(u.schedule)stateRef.cardSchedules[u.cardId]=u.schedule;else delete stateRef.cardSchedules[u.cardId];stateRef.assessmentEvidence[u.qid]=u.evidence;stateRef.errorLog=[...stateRef.errorLog.filter(e=>e.cardId!==u.cardId),...u.errors];stateRef.studyAttempts=[...stateRef.studyAttempts.filter(e=>e.card!==u.cardId),...u.attempts].sort((a,b)=>b.at-a.at);if(u.deckRun)stateRef.deckRun=u.deckRun;stateRef.cardUndo=null;saveRef();return true;},
    dimensionsForCard(card) {
      const explicit=(card.dimensions||[]).map(canonicalDimension).filter(Boolean);
      if (explicit.length) return [...new Set(explicit)];
      const explicitOne = canonicalDimension(card.dimension || card.competency);
      if (explicitOne) return [explicitOne];
      if (card.type === 'synthesis' || card.levelKey === 'synthesis') return ['structure'];
      if (/сопостав|сравн|отличи|различи/i.test(card.front)) return ['comparison'];
      if (/почему|причин|влияни|последств|объясни/i.test(card.front)) return ['causality'];
      if (/карт|локализ|где расположен|путь|маршрут|ареал/i.test(card.front)) return ['geography'];
      if (/\b(когда|дат|год|век|тыс\.|хронолог|период)\b/i.test(card.front) || /\d{2,4}/.test(card.back)) return ['chronology'];
      if (/источ|надпис|текст|документ/i.test(card.front)) return ['sources'];
      if (/историограф|концепц|модель.*автор/i.test(card.front)) return ['historiography'];
      if (/поняти|термин|что такое|определ/i.test(card.front)) return ['terminology'];
      return ['knowledge'];
    },
    dimensionForCard(card) { return this.dimensionsForCard(card)[0] || 'knowledge'; },
    recordEvidence(qid, dimension, rating, meta = {}) {
      if (!qid || !dimension) return;
      if(meta.source!=='card')stateRef.cardUndo=null;
      const rows = stateRef.assessmentEvidence ||= {};
      const q = rows[qid] ||= {};
      const now = Date.now(), item = q[dimension] ||= {attempts:0, successes:0, lastAt:0, score:null, items:[]};
      item.attempts++; item.successes += Number(rating) >= 3 ? 1 : 0;
      item.score = Number(rating); item.lastAt = now;item.unitResults||={};const unitKey=meta.itemId||meta.taskId||meta.source;if(unitKey)item.unitResults[unitKey]={score:Number(rating),at:now,source:meta.source};
      item.items = [...new Set([...(item.items||[]),meta.itemId||meta.taskId||meta.source||''])].filter(Boolean).slice(-20);
    },
    logError(entry) {
      const s = stateRef, qid = entry.id || '', itemId = entry.cardId || entry.itemId || '', promptKey = norm(entry.prompt);
      const stableItem = entry.cardId || entry.practiceId || entry.errorIdentity || entry.itemId;
      const identity = entry.errorIdentity || (stableItem ? `${qid}|${stableItem}` : `${qid}|${entry.source||'practice'}|${promptKey}`);
      const list = s.errorLog ||= [];
      let found = list.find(e => (e.identity || e.key) === identity && e.status !== 'confirmed');
      const now = Date.now();
      if (found) {
        found.occurrences = (found.occurrences||1) + 1; found.lastSeen = now;
        // A previously reviewed/corrected item becomes active again as soon
        // as the learner repeats the same mistake.
        found.status = 'detected';
        delete found.correctedAt;
        if (entry.response) found.response = entry.response;
        if (entry.detail) found.detail = entry.detail;
      } else {
        found = {identity,key:identity,id:qid,itemId,cardId:entry.cardId||undefined,source:entry.source||'практика',prompt:entry.prompt||'',response:entry.response||'',detail:entry.detail||'',status:'detected',occurrences:1,at:now,lastSeen:now};
        list.unshift(found);
      }
      if (entry.response) found.response = entry.response;
      if (entry.detail) found.detail = entry.detail;
      s.errorLog = list.slice(0,500); saveRef(); return found;
    },
    markErrorReviewed(identity) {
      const e = stateRef.errorLog?.find(x => (x.identity||x.key) === identity);
      if (e && e.status === 'detected') { e.status='reviewed'; e.reviewedAt=Date.now(); saveRef(); }
    },
    resolveErrorByIdentity(identity,rating) { const e=(stateRef.errorLog||[]).find(x=>(x.identity||x.key)===identity); if(!e||Number(rating)<3)return; const now=Date.now(); if(e.status==='corrected'&&now-Number(e.correctedAt||e.at)>=DAY){e.status='confirmed';e.confirmedAt=now;}else{e.status='corrected';e.correctedAt=now;e.verificationCount=(e.verificationCount||0)+1;} },
    resolveMatchingErrors(itemId, rating) {
      const now=Date.now();
      for (const e of stateRef.errorLog||[]) if ((e.cardId||e.itemId)===itemId && e.status!=='confirmed') {
        if (Number(rating)<3) continue;
        if (e.status==='corrected' && now-Number(e.correctedAt||e.at)>=DAY) { e.status='confirmed'; e.confirmedAt=now; }
        else { e.status='corrected'; e.correctedAt=now; e.verificationCount=(e.verificationCount||0)+1; }
      }
    },
    recordQuestionOutcome(qid, task, rating, response = '') {
      const r=Number(rating);stateRef.elementAttempts||={};const elementId=task.cardId||task.practiceId||task.id;if(elementId)stateRef.elementAttempts[elementId]=(stateRef.elementAttempts[elementId]||0)+1;const dimensions=[...(task.dimensions||[]),task.dimension||this.dimensionForTask(task)].map(canonicalDimension).filter(Boolean);
      for (const dim of new Set(dimensions)) this.recordEvidence(qid,dim,r,{source:task.type,itemId:task.cardId||task.practiceId||task.id});
      window.logStudyAttempt?.({kind:task.type,id:qid,task:task.id,itemId:elementId,result:r,correct:r>=3,dimensions:[...new Set(dimensions)],dimension:dimensions[0]});
      if (r<=2) this.logError({id:qid,cardId:task.cardId,itemId:task.practiceId||task.id,source:task.type,prompt:task.prompt||window.questionText?.(...qid.split('-').map((x,i)=>i?Number(x):x)),practiceId:task.practiceId,errorIdentity:task.errorIdentity,response,detail:task.expected||'Отметка означает, что этому конкретному элементу нужно вернуться.'});
      else { this.resolveMatchingErrors(task.cardId||task.practiceId||task.id,r); if(task.errorIdentity) this.resolveErrorByIdentity(task.errorIdentity,r); }
      saveRef();
    },
    dimensionForTask(task) {
      const explicit = canonicalDimension(task.dimension);
      if (explicit) return explicit;
      return ({quiz:'knowledge',recall:'knowledge',outline:'structure',oral:'oral',study:'material',card:'knowledge',map:'geography'})[task.type] || 'knowledge';
    },
    errorTasks(course='all') {
      return (stateRef.errorLog||[]).filter(e=>e.status!=='confirmed' && (course==='all'||e.id?.startsWith(course+'-')));
    },
    recordMapOutcome(qid, mapId, result) {
      const locationId=`map:${mapId}:location`, interpretationId=`map:${mapId}:interpretation`;
      const locationCorrect=result.locationCorrect===true, interpretationCorrect=result.interpretationCorrect===true;
      if (result.hasLocation!==false) {
        this.recordEvidence(qid,'geography',locationCorrect?4:1,{source:'map-location',itemId:locationId});
        if (!locationCorrect) this.logError({id:qid,itemId:locationId,practiceId:locationId,source:'Карта · локализация',prompt:result.locationPrompt||'Локализовать объект на карте',response:result.locationResponse||'Метка вне ожидаемой области',detail:result.locationDetail||result.caution||''});
        else this.resolveMatchingErrors(locationId,4);
      }
      this.recordEvidence(qid,result.interpretationDimension||'knowledge',interpretationCorrect?4:1,{source:'map-interpretation',itemId:interpretationId});
      if (!interpretationCorrect) this.logError({id:qid,itemId:interpretationId,practiceId:interpretationId,source:'Карта · интерпретация',prompt:result.interpretationPrompt||'Объяснить карту',response:result.interpretationResponse||'Неверный вариант',detail:result.interpretationDetail||result.caution||''});
      else this.resolveMatchingErrors(interpretationId,4);
      saveRef();
      return {locationCorrect:result.hasLocation===false?null:locationCorrect,interpretationCorrect,locationId,interpretationId};
    },
    makeTask(qid,type,extra={}) {
      const minutes = ({study:4,card:1.5,quiz:2,recall:2.5,outline:3,oral:4,error:2.5})[type] || 2;
      return {qid,type,minutes,dimension:this.dimensionForTask({type}),...extra};
    },
    exerciseId(qid,p){return p.id||'exercise:'+qid+':'+hash(norm(p.q||p.prompt||''));},
    attemptsFor(qid,type) { return (stateRef.studyAttempts||[]).filter(a=>a.id===qid && (!type||a.kind===type)).length; },
    makeQuestionBundle(qid, focus, difficulty) {
      const route=window.routeData?.(...qid.split('-').map((x,i)=>i?Number(x):x));
      const cards=this.cardsFor(qid), schedules=stateRef.cardSchedules||{}, tasks=[];
      const err=this.errorTasks().filter(e=>e.id===qid);
      const errorCardIds=new Set(err.map(e=>e.cardId).filter(Boolean));
      for (const e of err) {
        if (e.cardId) tasks.push(this.makeTask(qid,'card',{cardId:e.cardId,errorIdentity:e.identity||e.key,priority:100,minutes:1.5}));
        else {const map=typeof mapExercises!=='undefined'?mapExercises.find(m=>e.itemId==='map:'+m.id||e.itemId?.startsWith('map:'+m.id+':')):null;tasks.push(this.makeTask(qid,map?'map':'error',{mapExerciseId:map?.id,dimension:map?.dimension||'geography',errorIdentity:e.identity||e.key,prompt:e.prompt,expected:e.detail,response:e.response,priority:95}));}
      }
      const due=cards.filter(c=>Number(schedules[c.id]?.due||0)<=Date.now() && (schedules[c.id]||errorCardIds.has(c.id)));
      for (const c of due) if (!errorCardIds.has(c.id)) tasks.push(this.makeTask(qid,'card',{cardId:c.id,direction:c.type==='bidirectional'&&((schedules[c.id]?.reps||0)%2===1)?'reverse':'forward',priority:90,minutes:1.5}));
      const unseen=cards.filter(c=>!schedules[c.id]);
      const hasAnyAttempts=this.attemptsFor(qid)>0;
      if (!hasAnyAttempts && (route?.coverage==='full'||(String(window.craftTickets?.[qid]||'').trim()||window.craftManifest?.[qid]))) tasks.push(this.makeTask(qid,'study',{priority:72,material:true,minutes:4}));
      if (focus==='cards') {
        for (const c of unseen.slice(0,3)) tasks.push(this.makeTask(qid,'card',{cardId:c.id,direction:'forward',priority:60,minutes:1.5}));
        return tasks;
      }
      const practices=window.craftPractice?.[qid]||route?.quiz||[];
      if (practices.length) {
        const start=practices.map((p,i)=>({i,count:stateRef.elementAttempts?.[this.exerciseId(qid,p)]||0})).sort((a,b)=>a.count-b.count||a.i-b.i)[0].i;
        const p=practices[start];
        tasks.push(this.makeTask(qid,p.type==='open'||p.type==='cloze'?'recall':'quiz',{practiceId:this.exerciseId(qid,p),practiceIndex:start,practiceSource:window.craftPractice?.[qid]?.length?'craft':'route',dimension:p.dimension,prompt:p.q,expected:p.model||p.why,priority:hasAnyAttempts?55:48,minutes:2}));
      }
      if (unseen.length && !due.length) {
        const card=unseen[0];
        tasks.push(this.makeTask(qid,'card',{cardId:card.id,direction:'forward',priority:hasAnyAttempts?52:45,minutes:1.5}));
      }
      if ((route?.outline||window.learningPackages?.[qid]?.outline)?.length>1) tasks.push(this.makeTask(qid,'outline',{priority:38,minutes:3}));
      const map=window.mapRegistry?.find(m=>m.questionIds.includes(qid));if(map)tasks.push(this.makeTask(qid,'map',{mapExerciseId:map.exerciseIds[0],dimension:'geography',priority:focus==='maps'?95:32,minutes:4}));
      tasks.push(this.makeTask(qid,'oral',{priority:30,minutes:4}));
      if (focus==='oral') return tasks.filter(x=>x.type==='oral'||x.type==='outline');
      if (difficulty==='recall') return tasks.filter(x=>['study','card','quiz','error'].includes(x.type));
      if (difficulty==='oral') return tasks.filter(x=>['study','outline','oral','error'].includes(x.type));
      return tasks;
    },
    questionPriority(qid, focus) {
      const status=Number(window.status?.(qid)||0), err=this.errorTasks().filter(e=>e.id===qid).length;
      const cards=this.cardsFor(qid), due=cards.filter(c=>Number(stateRef.cardSchedules?.[c.id]?.due||0)<=Date.now()&&stateRef.cardSchedules?.[c.id]).length;
      const attempts=this.attemptsFor(qid);
      let score=0;
      if (due) score+=100+due*4;
      if (err) score+=95+err*5;
      if (status===2) score+=80; else if(status===3) score+=55; else if(status===1) score+=24;
      if (!attempts) score+=45;
      if (focus==='weak') score += status===2?40:status===3?25:0;
      if (focus==='new') score += attempts?0:50;
      if (focus==='due') score += due?35:0;
      if (focus==='oral') score += 12;
      return score;
    },
    buildSession({course='all',minutes=15,focus='balanced',mode='guided',difficulty='explain',errorOnly=false,question='all',dimension=null}={}) {
      const s=stateRef, max=Number(minutes)||15;
      let qids=this.questionIds(course); if(question!=='all') qids=qids.filter(id=>id===question);
      if (focus==='weak') qids=qids.filter(id=>[2,3].includes(Number(window.status?.(id)||0)) || this.errorTasks().some(e=>e.id===id));
      if (focus==='new') qids=qids.filter(id=>!this.attemptsFor(id));
      if (focus==='due') qids=qids.filter(id=>this.cardsFor(id).some(c=>{const x=s.cardSchedules?.[c.id];return !!x&&Number(x.due)<=Date.now();}) || (Number(s.due?.[id]||0)>0&&Number(s.due[id])<=Date.now()));
      if (focus==='cards') qids=qids.filter(id=>this.cardsFor(id).length);
      if (focus==='oral') qids=qids.filter(id=>window.questionText?.(...id.split('-').map((x,i)=>i?Number(x):x)));
      if (errorOnly) qids=qids.filter(id=>this.errorTasks().some(e=>e.id===id));
      qids.sort((a,b)=>this.questionPriority(b,focus)-this.questionPriority(a,focus)||a.localeCompare(b,undefined,{numeric:true}));
      if (focus==='oral') qids=qids.sort(()=>Math.random()-.5);
      const tasks=[]; let elapsed=0, questionBundles=0;
      for (const qid of qids) {
        if (elapsed>=max) break;
        let bundle=this.makeQuestionBundle(qid,focus,difficulty); if(errorOnly) bundle=bundle.filter(t=>t.type==='error'||Boolean(t.errorIdentity)); if(dimension==='material') bundle=[this.makeTask(qid,'study',{dimension:'material',priority:100,minutes:4})]; if(dimension){const matching=bundle.filter(t=>dimension==='material'?t.type==='study':dimension==='review'?(t.type==='card'||t.type==='error'):t.dimension===dimension||t.dimensions?.includes(dimension)||(t.type==='card'&&this.dimensionsForCard(this.cardById(t.cardId)||{}).includes(dimension)));bundle=dimension==='material'?bundle:matching} bundle.sort((a,b)=>b.priority-a.priority);
        if (!bundle.length) continue;
        let included=false;
        for (const task of bundle) {
          if (elapsed+task.minutes>max && tasks.length) continue;
          if (elapsed+task.minutes>max && !tasks.length) task.minutes=Math.max(1, max);
          task.id=`${qid}:${task.type}:${task.cardId||task.practiceId||task.errorIdentity||'response'}`;
          tasks.push(task); elapsed+=task.minutes; included=true;
          if (elapsed>=max) break;
        }
        if (included) questionBundles++;
      }
      if (!tasks.length) return {error:focus==='due'?'Нет карточек или вопросов в очереди; можно начать новую тему.':focus==='weak'?'Слабых ответов пока нет — начни со смешанной практики.':'В этой выборке пока нет доступных заданий.'};
      if (s.studySession&&!s.studySession.completedAt) { s.studySessionHistory.unshift(s.studySession); s.studySessionHistory=s.studySessionHistory.slice(0,30); }
      const sessionId=`session-${Date.now().toString(36)}`;
      tasks.forEach((t,i)=>t.id=`${sessionId}:${i}:${t.id}`);
      s.studySession={id:sessionId,course,minutes:max,estimatedMinutes:Math.round(elapsed*10)/10,focus,mode,difficulty,items:[...new Set(tasks.map(t=>t.qid))],tasks,cursor:0,completed:{},responses:{},checks:{},selections:{},checked:{},revealed:{},skipped:{},createdAt:Date.now(),completedAt:null};
      saveRef(); page='session'; window.render?.();
      return {session:s.studySession,questionBundles};
    },
    completeTask(taskId, rating, response='') {
      const s=stateRef.studySession, task=s?.tasks?.[s.cursor];
      if (!s || s.completedAt || !task || task.id!==taskId) return false;
      if (task.type==='card') {
        if (!s.revealed?.[taskId]) return false;
        this.rateCard(task.cardId,rating,response);
      } else if (!['study','map'].includes(task.type)) this.recordQuestionOutcome(task.qid,task,Number(rating),response);
      s.completed ||= {};
      s.completed[taskId]={rating:Number(rating),at:Date.now(),skipped:false,taskType:task.type};
      s.cursor++;
      if (s.cursor>=s.tasks.length) { s.completedAt=Date.now(); window.recordStudy?.('plans',s.id); }
      saveRef(); return true;
    },
    skipTask(taskId) {
      const s=stateRef.studySession, task=s?.tasks?.[s.cursor];
      if (!s || !task || task.id!==taskId) return false;
      s.skipped ||= {}; s.skipped[taskId]={at:Date.now(),type:task.type,qid:task.qid};
      s.completed ||= {}; s.completed[taskId]={skipped:true,at:Date.now(),rating:null};
      s.cursor++;
      if (s.cursor>=s.tasks.length) s.completedAt=Date.now();
      saveRef(); return true;
    },
    importPrivatePackage(data) {
      if (!data || data.schemaVersion!==1 || !Array.isArray(data.questions) || !data.questions.length) throw new Error('Файл не распознан как структурированный комплект карточек.');
      const total=data.questions.reduce((n,q)=>n+(Array.isArray(q.cards)?q.cards.length:0),0);
      if (!total) throw new Error('В комплекте нет карточек для импорта.');
      const known=new Set(this.questionIds());
      for (const q of data.questions) {
        if (!known.has(q.qid) || !Array.isArray(q.cards)) throw new Error(`Неизвестный вопрос или неверная структура: ${q.qid||''}.`);
        const [courseKey,nText]=q.qid.split('-'),official=(typeof Q!=='undefined'?Q[courseKey]?.[Number(nText)-1]:'')||'';
        if (q.title && official && normTitle(official).replace(/[.]+$/,'')!==normTitle(q.title).replace(/[.]+$/,'')) throw new Error(`Формулировка ${q.qid} расходится с экзаменационной программой; импорт остановлен без изменений.`);
        for (const c of q.cards) if (!Array.isArray(c) && (!c || !(c.front||c.q) || !(c.back||c.a))) throw new Error(`У карточки ${q.qid} не хватает вопроса или ответа.`);
      }
      const next={...(stateRef.privateDecks||{})}, versions=stateRef.cardContentVersions ||= {};
      let added=0,updated=0,unchanged=0;
      for (const q of data.questions) {
        const current=[...(next[q.qid]||[])], byStable=new Map(current.filter(c=>c?.stableId||c?.uid||c?.cardUid||c?.id).map(c=>[String(c.stableId||c.uid||c.cardUid||c.id),c]));
        for (const raw of q.cards) {
          const c=Array.isArray(raw)?{front:raw[0],back:raw[1],level:raw[2],id:raw[3],type:raw[4],levelKey:raw[5],extraDetails:raw[6],tags:raw[7]}:{...raw};
          const fingerprint=`${norm(c.front||c.q)}\u241f${norm(c.back||c.a)}`;
          const stableId=c.stableId||c.uid||c.cardUid||(c.id&&!String(c.id).startsWith(`card:${q.qid}:`)?String(c.id):null);
          const matchKey=String(stableId||`legacy:${hash(fingerprint)}`);
          const prior=byStable.get(matchKey)||current.find(x=>`${norm(x.front||x.q)}\u241f${norm(x.back||x.a)}`===fingerprint);
          const clean={...c,...(stableId?{stableId}:{}),origin:'private',dimensions:c.dimensions||c.dimension||c.competency};
          if (!prior) {
            current.push(clean); added++;
            if(stableId){const oldId=this.cardId(q.qid,c.front||c.q,c.back||c.a),stableCardId=`card:${q.qid}:stable:${encodeURIComponent(String(stableId))}`,legacySchedule=stateRef.cardSchedules?.[oldId];if(legacySchedule&&!stateRef.cardSchedules[stableCardId]){stateRef.cardSchedules[stableCardId]={...legacySchedule,cardId:stableCardId,qid:q.qid,migratedFrom:oldId};stateRef.cardAliases[oldId]=stableCardId;}}
          }
          else {
            const oldHash=hash(`${norm(prior.front||prior.q)}\u241f${norm(prior.back||prior.a)}`),newHash=hash(fingerprint);
            if(oldHash===newHash){unchanged++;continue}
            const history=[...(prior.contentHistory||[])];if(!history.some(v=>v.hash===oldHash))history.push({hash:oldHash,front:prior.front||prior.q,back:prior.back||prior.a,at:Date.now()});
            const updatedCard={...prior,...clean,contentHistory:history,contentHash:newHash,contentVersion:(Number(prior.contentVersion)||1)+1,contentChangedAt:Date.now(),verificationRequired:true};
            current[current.indexOf(prior)]=updatedCard;if(stableId)byStable.set(matchKey,updatedCard);versions[stableId?`card:${q.qid}:stable:${encodeURIComponent(stableId)}`:`card:${q.qid}:${hash(fingerprint)}`]=history;updated++;
          }
        }
        next[q.qid]=current;
      }
      stateRef.privateDecks=next;
      for(const err of stateRef.errorLog||[]){const migrated=stateRef.cardAliases?.[err.cardId||err.itemId];if(migrated){err.cardId=migrated;err.itemId=migrated}}
      stateRef.privateDeckMeta={...(stateRef.privateDeckMeta||{}),title:data.title||stateRef.privateDeckMeta?.title||'Локальная колода',source:data.source||'JSON',questionCount:data.questions.length,taskCount:Object.values(next).reduce((n,a)=>n+(a?.length||0),0),importedAt:Date.now(),typeCounts:data.typeCounts||{}};
      this.index=null; this.rebuildIndex(); this.migrateSchedules(); saveRef();
      return {questions:data.questions.length,cards:total,added,updated,unchanged,typeCounts:data.typeCounts||{}};
    },
    matrixRows() {
      const dims=['material','knowledge','terminology','chronology','geography','causality','comparison','sources','historiography','structure','oral','argumentation','review'];
      return this.questionIds().map(qid=>{
        const [k,nText]=qid.split('-'),n=Number(nText), evidence=stateRef.assessmentEvidence?.[qid]||{};
        const route=window.routeData?.(k,n), raw=window.craftTickets?.[qid]||'';
        const full=route?.coverage==='full'||String(raw).trim()||window.craftManifest?.[qid], partial=route?.coverage==='partial'||Boolean(window.craftTicketStubs?.[qid]), material=Boolean(full||partial);
        const review=this.errorTasks().some(e=>e.id===qid)||this.cardsFor(qid).some(c=>{const sc=stateRef.cardSchedules?.[c.id];return !!sc&&sc.due<=Date.now()});
        const actual={...evidence,material:{available:material,kind:full?'full':partial?'partial':'missing',score:null},review:{available:true,needed:review,score:null}};
        return {qid,title:window.questionText?.(k,n)||'',dimensions:dims.map(d=>({key:d,result:actual[d]||null}))};
      });
    },
    statusLabel(status) { return ({detected:'Обнаружена',reviewed:'Разобрана',corrected:'Исправлена в ответе',confirmed:'Подтверждена повторно'})[status]||'Обнаружена'; }
  };
  window.StudyEngine=engine;
})();
