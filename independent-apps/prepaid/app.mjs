import {randomInt,randomUUID} from 'node:crypto';

export default {
  id:'prepaid', name:'Meal Drop', port:4284, profile:'food', category:'prepared_meals', unit:'meal',
  browse:'Meal deal', mine:'My orders', team:'Kitchen'
};

export const menus=[
  ['Sesame rice bowl','Brown rice, carrots, broccoli, tofu, sesame oil and soy sauce. Contains soy, wheat and sesame.'],
  ['Pesto penne','Wheat pasta, basil, pine nuts, Parmesan, olive oil and tomatoes. Contains wheat, pine nuts and milk.'],
  ['Bean & cheese tacos','Corn tortillas, black beans, cheddar, cabbage and lime. Contains milk.']
];
export const minimum=3, credit=1500, hour=3600000;
export const money=cents=>'$'+(cents/100).toFixed(2);

export function mealStore({db,run,one,all},clock){
  // This pilot has one synchronous SQLite connection. Each order row is also
  // its debit. A single state change releases both the credit and the meals.
  function balance(user){
    return credit-one(`SELECT COALESCE(SUM(b.amount*e.price),0) AS spent FROM bookings b
      JOIN events e ON e.id=b.event WHERE b.guest=? AND b.state!='canceled'`,user).spent;
  }
  let offset=0;
  const now=()=>clock()+offset;
  function post(menu,price,capacity){
    if(!Number.isInteger(menu)||!menus[menu]||![400,500,600].includes(price)||![6,12,24].includes(capacity))throw Error();
    const date=new Date(now());
    date.setDate(date.getDate()+1);
    date.setHours(17,30,0,0);
    run("INSERT INTO events VALUES(?,?,?,?,?,?,?,?,'open')",randomUUID(),'pilot','Bay Kitchen · Alameda',
      ...menus[menu],capacity,price,date.getTime());
  }
  post(0,500,12);

  function refund(event){
    run("UPDATE bookings SET state='canceled' WHERE event=? AND state='confirmed'",event);
  }
  function events(time=now()){
    const rows=all(`SELECT e.*,COALESCE(SUM(b.amount),0) AS sold FROM events e
      LEFT JOIN bookings b ON b.event=e.id AND b.state!='canceled' GROUP BY e.id ORDER BY starts DESC, e.rowid DESC`);
    for(const e of rows){
      e.cutoff=e.starts-2*hour;
      e.end=e.starts+hour;
      if(e.state==='open' && time>=e.cutoff && e.sold<minimum){
        refund(e.id);
        run("UPDATE events SET state='failed' WHERE id=?",e.id);
        e.state='failed';
        e.sold=0;
      }
      e.left=e.capacity-e.sold;
      e.selling=e.state==='open' && time<e.cutoff;
      e.ready=e.state==='open' && time>=e.cutoff && time<e.end;
      e.collecting=e.ready && time>=e.starts;
    }
    return rows;
  }

  function change(user,staff,{action,event,id,amount,code,menu,price,capacity,previous},practice=false){
    const time=now();
    const [e]=events(time);
    const b=id && one('SELECT * FROM bookings WHERE id=? AND event=?',id,e.id);
    if(action!=='cancel' && action!=='use' && event!==e.id)throw Error();
    if(action==='post' && staff && !(e.selling||e.ready)){
      post(Number(menu),Number(price),Number(capacity));
      return 'New deal posted.';
    }
    if(action==='advance' && staff && practice && (e.selling||e.ready)){
      offset+=(e.selling?e.cutoff:e.collecting?e.end:e.starts)-time;
      events();
      return 'Practice time advanced for everyone in this run.';
    }
    if(action==='close' && staff && (e.selling||e.ready)){
      refund(e.id);
      run("UPDATE events SET state='closed' WHERE id=?",e.id);
      return 'Deal canceled. All uncollected orders refunded.';
    }
    if(action==='book' && e.selling && event===e.id){
      const count=Number(amount);
      if(!Number.isInteger(count)||count<1||count>Math.min(3,e.left)||count*e.price>balance(user))throw Error();
      // A canceled order's id is required to replace it. Replaying the old
      // checkout form cannot spend credit again, even after a refund.
      const result=run(`INSERT INTO bookings VALUES(?,?,?,?,'confirmed',?)
        ON CONFLICT(event,guest) DO UPDATE SET id=excluded.id,amount=excluded.amount,
          state=excluded.state,code=excluded.code WHERE bookings.state='canceled' AND bookings.id=?`,
        randomUUID(),e.id,user,count,String(randomInt(100000,1000000)),previous??'');
      if(!result.changes)throw Error();
      return 'Prepaid with '+money(count*e.price)+' in demo credit.';
    }
    if(!b || b.state!=='confirmed')throw Error();
    if(action==='cancel' && b.guest===user && e.selling){
      run("UPDATE bookings SET state='canceled' WHERE id=?",b.id);
      return 'Canceled. Your demo credit is back.';
    }
    if(action==='use' && staff && e.collecting && b.code===code){
      run("UPDATE bookings SET state='used' WHERE id=?",b.id);
      return 'Pickup completed. Hand over '+b.amount+(b.amount===1?' meal.':' meals.');
    }
    throw Error();
  }
  return {db,run,one,all,events,balance,change,now};
}
