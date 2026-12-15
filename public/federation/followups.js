const local=ms=>new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16);
const member=m=>m.terms.category+' · '+m.terms.supplier+' · '+m.id;
const target=(thread,id)=>id?member(thread.members.find(m=>m.id===id)):'Both requests';
const states={open:'Open',waiting:'Waiting',done:'Done',canceled:'Canceled'};

export function renderFollowups(root,state,{el,button,date,review,can}){
  if(!state.followups)return ()=>{};
  const {owners,kinds}=state.followups;
  const staffName=o=>o.name+' · '+o.id.slice(0,8);
  const cards=new Map();
  const pending=state.threads.flatMap(thread=>thread.tasks.filter(t=>t.pending).map(task=>({thread,task})))
    .sort((a,b)=>a.task.dueAt-b.task.dueAt);
  const deadline=t=>{
    const box=el('span','Due '+date(t.dueAt));
    const overdue=el('strong',' · Overdue','warning');
    overdue.dataset.threadDeadline=String(t.dueAt);
    overdue.hidden=!t.overdue;
    box.append(overdue);
    if(!t.ownerAvailable)box.append(el('strong',' · Reassign owner','warning'));
    return box;
  };
  const queue=el('div',undefined,'task-queue');
  root.append(queue);
  queue.append(el('h3','Shared follow-ups · '+pending.length),
    el('p','Assign tasks inside a linked pair. Finishing a task leaves both reservations unchanged.','muted'));
  if(pending.length){
    const mine=el('input'),filter=el('label',' Only my follow-ups'),list=el('div');
    mine.type='checkbox';
    filter.prepend(mine);
    queue.append(filter,list);
    function show(){
      list.replaceChildren();
      for(const {thread,task:t} of pending){
        if(mine.checked&&t.owner!==state.staff.id)continue;
        const row=el('div',undefined,'task-line');
        const info=el('div');
        info.append(el('strong',t.label+' · '+t.ownerName),el('p',thread.profiles.map(p=>p.profile).join(' + ')+
          ' · '+states[t.state]+(thread.state==='active'?'':' · Link '+thread.state)),
          el('small',thread.members.filter(m=>!t.memberId||t.memberId===m.id)
            .map(m=>m.terms.supplier+' · '+m.id.slice(0,8)).join(' / ')),el('br'),deadline(t));
        row.append(info,button('Open task',()=>cards.get(t.id).focus()));
        list.append(row);
      }
      if(!list.children.length)list.append(el('p','No follow-ups assigned to you.'));
    }
    mine.onchange=show;
    show();
  }

  function assign(thread,t){
    const details=el('details');
    const form=el('form',undefined,'task-form');
    details.append(el('summary',t?'Change owner or deadline':'Add follow-up'),form);
    function choose(title,items,value){
      const label=el('label',title),select=el('select');
      for(const [key,text] of items){
        const option=el('option',text);
        option.value=key;
        select.append(option);
      }
      select.value=value;
      select.required=true;
      label.append(select);
      form.append(label);
      return select;
    }
    const kind=!t&&choose('Task',[['','Choose a task'],...Object.entries(kinds)],'');
    const subject=!t&&choose('Applies to',[['both','Both requests'],...thread.members.map(m=>[m.id,member(m)])],'both');
    const owner=choose('Staff owner',[['','Choose an owner'],...owners.map(o=>[o.id,staffName(o)])],
      t?(t.ownerAvailable?t.owner:''):state.staff.id);
    const due=el('input'),label=el('label','Deadline · local time');
    due.type='datetime-local';
    due.required=true;
    if(t)due.value=local(t.dueAt);
    label.append(due);
    const submit=el('button',t?'Review changes':'Review task');
    submit.dataset.permission=t?'task-assign':'task-create';
    form.append(label,submit);
    let key,last;
    form.onsubmit=e=>{
      e.preventDefault();
      const dueAt=t&&due.value===local(t.dueAt)?t.dueAt:Date.parse(due.value);
      const fields={owner:owner.value,dueAt};
      const memberId=t?t.memberId:subject.value==='both'?null:subject.value;
      const input=t?{action:'task-assign',id:t.id,revision:t.revision,...fields}:
        {action:'task-create',threadId:thread.id,kind:kind.value,...fields,...(memberId?{memberId}:{})};
      if(!t){
        const signature=JSON.stringify(input);
        if(signature!==last){key=crypto.randomUUID();last=signature;}
        input.key=key;
      }
      const body=[el('strong',t?t.label:kinds[kind.value]),el('p',staffName(owners.find(o=>o.id===owner.value))+' · Due '+date(dueAt)),
        el('p','The task deadline does not extend a hold or request.')];
      for(const m of thread.members){
        if(memberId&&memberId!==m.id)continue;
        body.push(el('p',member(m),'reference'));
        if(m.deadline!=null&&m.deadline<=dueAt)body.push(el('p',
          (m.status==='held'?'Hold':'Request')+' deadline is at or before this task · '+date(m.deadline),'warning'));
      }
      review(t?'Save assignment':'Create follow-up',body,input);
    };
    return details;
  }

  return function appendTasks(card,thread){
    const work=el('div',undefined,'thread-tasks');
    if(thread.state==='active'&&can('task-create'))work.append(assign(thread));
    for(const t of thread.tasks){
      const row=el('div',undefined,'task-detail');
      row.dataset.recordId=t.id;
      row.tabIndex=-1;
      cards.set(t.id,row);
      row.append(el('strong',t.label+' · '+states[t.state]),el('p',target(thread,t.memberId),'reference'),
        el('span',staffName({name:t.ownerName,id:t.owner})+' · '),t.pending?deadline(t):el('span',date(t.changedAt)));
      if(t.pending&&can('task-assign'))row.append(assign(thread,t));
      if(can('task-state')){
        const buttons=el('div',undefined,'actions');
        const actions=t.pending?[[t.state==='waiting'?'open':'waiting',t.state==='waiting'?'Resume':'Mark waiting'],
          ['done','Mark done'],['canceled','Cancel task']]:thread.state==='active'?[['open','Reopen task']]:[];
        for(const [value,title] of actions){
          const b=button(title,()=>review(title,[el('strong',t.label),el('p',t.ownerName+' · Due '+date(t.dueAt)),
            ...thread.members.filter(m=>!t.memberId||m.id===t.memberId).map(m=>el('p',member(m),'reference')),
            el('p','Only this local task changes.')],{action:'task-state',id:t.id,revision:t.revision,state:value}),'task-state');
          if(value!=='done')b.className='secondary';
          buttons.append(b);
        }
        row.append(buttons);
      }
      const history=el('details');
      history.append(el('summary','Task history · '+t.history.length));
      for(const event of t.history)history.append(el('p',date(event.changedAt)+' · '+event.changedByName+
        ' · '+states[event.state]+' · Owner '+event.ownerName+' · Due '+date(event.dueAt)));
      row.append(history);
      work.append(row);
    }
    if(work.children.length)card.append(work);
  };
}
