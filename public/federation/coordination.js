import {renderFollowups} from './followups.js';
// Only the staff desk receives cross-profile facts. Commands never carry a
// profile, a permission, or a proposed reservation status from the browser.
export function renderThreads(root,state,{el,button,date,terms,can,send,open,review}){
  const active=state.threads.filter(t=>t.state==='active');
  const outstanding=t=>t.tasks?.some(task=>task.pending);
  const unfinished=state.threads.filter(t=>t.state!=='active'&&outstanding(t));
  const recent=state.threads.filter(t=>t.state!=='active'&&!outstanding(t));
  const requests=new Map(state.intents.map(i=>[i.id,i]));
  const describe=t=>t.supplier+' · '+t.quantity+' '+t.unit+' · '+t.category+' · '+t.zone+' · '+t.id;
  const kindName=t=>t.kind==='follow_up'?'Follow-up':'Both needed';
  const explanation='Links stay on this desk. Each owner decides separately. Closing or replacing a link leaves all reservations and reports intact. Unfinished tasks stay on the original link.';
  root.append(el('h2','Related handoffs'),el('p',explanation,'muted'),
    el('small','Evidence as of '+date(state.now)+'. Refresh this desk after a deadline. Check each owner for new decisions.'));

  if(can('thread-link')){
    const editor=el('details');
    const form=el('form');
    editor.append(el('summary','Link two requests'),form);
    root.append(editor);
    function field(title,choices){
      const label=el('label',title);
      const select=el('select');
      for(const [value,text] of choices){
        const option=el('option',text);
        option.value=value;
        select.append(option);
      }
      label.append(select);
      form.append(label);
      return select;
    }
    const kind=field('Relationship',[['co_required','Both needed'],['follow_up','Follow up after a decline or failure']]);
    const choices=[['','Choose an outgoing request'],...[...requests.values()].reverse().map(i=>[i.id,i.status+' · '+describe(i.terms)])];
    const first=field('First request',choices);
    const second=field('Second request',choices);
    first.required=second.required=true;
    const overlap=el('label','Require a shared time window');
    const check=el('input');
    check.type='checkbox';
    overlap.prepend(check);
    form.append(overlap);
    kind.onchange=()=>{overlap.hidden=check.disabled=kind.value==='follow_up';check.checked=false;};
    const replace=field('Existing link',[['','Keep all existing links'],...active.map(t=>[t.id,'Replace '+kindName(t)+' · '+t.id])]);
    if(!active.length)replace.disabled=true;
    const submit=el('button','Review link');
    submit.dataset.permission='thread-link';
    form.append(submit);
    let last,key;
    form.onsubmit=e=>{
      e.preventDefault();
      const ids=[first.value,second.value];
      const old=active.find(t=>t.id===replace.value);
      const input={kind:kind.value,ids,sharedWindow:check.checked,...(old?{replaces:old.id}:{})};
      const signature=JSON.stringify(input);
      if(last!==signature){last=signature;key=crypto.randomUUID();}
      const body=[el('p',input.kind==='follow_up'?'Earlier request followed by a later attempt. The original allocation may still be active.':
        input.sharedWindow?'Both needed during a shared window. Check suitability separately.':'Both needed. Check timing and suitability separately.'),
        ...ids.map(id=>terms(requests.get(id).terms))];
      if(old)body.push(el('p','This will supersede '+old.id,'warning'),...old.members.map(m=>terms(m.terms)));
      body.push(el('p',explanation));
      review(old?'Replace link':'Confirm link',body,{action:'thread-link',key,...input});
    };
  }

  const appendTasks=renderFollowups(root,state,{el,button,date,can,review});
  function renderLink(t){
    const card=el('article',undefined,'card');
    card.dataset.recordId=t.id;
    card.append(el('h3',kindName(t)+' · '+(t.state==='active'?t.summary:t.state)),
      el('p',t.id,'reference'));
    const f=t.flags;
    if(t.state==='active'){
      const flags=[f.uncertain&&'Uncertain',f.disputed&&'Disputed',f.blocked&&'Blocked',f.partial&&'Partial'].filter(Boolean);
      if(flags.length)card.append(el('strong',flags.join(' · '),'warning'));
      if(f.priorActive)card.append(el('p','Earlier commitment still active. Review both allocations with their owners.','warning'));
      if(f.reasonChanged)card.append(el('p','Review the earlier evidence before proceeding.','warning'));
      if(t.kind==='co_required')card.append(el('p',t.committed+' committed · '+t.fulfilled+' marked fulfilled'+
        (t.sharedWindow?(f.windowPassed?' · Shared window ended':' · Shared window required'):'')+
        ' · Verify suitability and actual service separately.'));
      else card.append(el('p','A follow-up leaves the earlier request unchanged. Confirm the actual outcome separately.'));
    }
    const pair=el('div',undefined,'thread-pair');
    card.append(pair);
    t.members.forEach((m,n)=>{
      const p=t.profiles[n], cell=el('div');
      const prefix=t.kind==='follow_up'?(n?'Later · ':'Earlier · '):'';
      cell.append(el('strong',prefix+p.profile+' · '+m.status),terms(m.terms),
        el('p',m.verifiedAt!=null?'Last verified owner state · '+m.ownerStatus+' · v'+m.version+' · '+date(m.verifiedAt):'No verified owner response','muted'));
      if(m.deadline!=null){
        const deadline=el('p',(m.status==='held'?'Hold':'Request')+' deadline · '+date(m.deadline),'warning');
        const warning=el('strong',' · Elapsed. Refresh this desk.');
        warning.dataset.threadDeadline=String(m.deadline);
        warning.hidden=!m.elapsed;
        deadline.append(warning);
        cell.append(deadline);
      }
      const check=m.localCheck;
      if(check?.blocker)cell.append(el('p','Local blocker · '+check.blocker,'warning'));
      if(check?.window)cell.append(el('p','Local plan · '+date(check.window.from)+' – '+date(check.window.until)));
      if(check?.count){
        const c=check.count;
        cell.append(el('p','Local count · '+c.label+' · '+c.quantity+' of '+m.terms.quantity+
          (c.reason?' · '+c.reason:''),c.reason?'warning':''));
      }
      if(m.history.length){
        for(const r of m.history.filter(r=>r.current))
          cell.append(el('p',r.issuer+' reported '+r.outcome+' · '+r.quantity+' '+r.unit));
        const history=el('details');
        history.append(el('summary','Signed observations · '+m.history.length));
        for(const r of m.history)history.append(el('p',r.issuer+' · '+r.outcome+' · '+r.quantity+' '+r.unit+
          ' · '+date(r.observedAt)+(r.reason?' · '+r.reason:'')+(r.current?'':' · corrected')),
          el('p',r.eventId+(r.corrects?' corrects '+r.corrects:''),'reference'));
        cell.append(history);
      }
      if(t.state==='active'){
        cell.append(el('p',m.next,m.uncertain||m.disputed?'warning':''));
        const actions=el('div',undefined,'actions');
        if(can('status')&&requests.get(m.id)?.approved)
          actions.append(button('Check owner status',()=>send({action:'status',id:m.id}),'status'));
        if(requests.has(m.id))actions.append(button('Open handoff',()=>open(m.id)));
        cell.append(actions);
      }
      pair.append(cell);
    });
    appendTasks(card,t);
    card.append(el('small','Last staff change · '+date(t.changedAt)+' · '+t.changedBy,'reference'));
    if(t.state==='active'&&can('thread-end')){
      const actions=el('div',undefined,'actions');
      for(const [value,label] of [['closed','Close review'],['voided','Void mistaken link']]){
        const b=button(label,()=>review(label,[el('p',explanation),...t.members.map(m=>terms(m.terms))],
          {action:'thread-end',id:t.id,state:value}),'thread-end');
        b.className='secondary';
        actions.append(b);
      }
      card.append(actions);
    }
    return card;
  }
  for(const t of active)root.append(renderLink(t));
  if(!active.length)root.append(el('p','No active links.','muted'));
  if(unfinished.length)root.append(el('h3','Ended links with outstanding tasks'),...unfinished.map(renderLink));
  if(recent.length){
    const history=el('details');
    history.append(el('summary','Recent inactive links · current owner evidence'),...recent.map(renderLink));
    root.append(history);
  }
}
