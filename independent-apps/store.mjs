import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomInt} from 'node:crypto';
import {mealStore} from './prepaid/app.mjs';

export function openPilot(app,clock=Date.now) {
  const db=new DatabaseSync(':memory:');
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const hosted=app.id==='hosted', pickup=app.id==='pickup';
  db.exec(`
    CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, owner TEXT, place TEXT, title TEXT,
      note TEXT, capacity INTEGER, price INTEGER, starts INTEGER, state TEXT);
    CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, event TEXT, guest TEXT, amount INTEGER,
      state TEXT, code TEXT, UNIQUE(event,guest));
    CREATE TABLE IF NOT EXISTS reports(event TEXT, guest TEXT, PRIMARY KEY(event,guest));
    CREATE TABLE IF NOT EXISTS needs(id TEXT PRIMARY KEY, input TEXT, reference TEXT);
  `);
  if(app.id==='prepaid')return mealStore({db,run,one,all},clock);
  function add(owner,[place,title,note,capacity,price,hour],days,state){
    const start=new Date();
    start.setDate(start.getDate()+days);
    start.setHours(hour,0,0,0);
    if(start.getTime()<=Date.now())start.setDate(start.getDate()+1);
    run('INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?)',randomUUID(),owner,place,title,note,capacity,price,start.getTime(),state);
  }
  app.listings.forEach((item,i)=>add('pilot-'+i,item,pickup?0:i+1,'open'));
  function events(){
    return all(`SELECT e.*, capacity-COALESCE((SELECT SUM(amount) FROM bookings
      WHERE event=e.id AND state IN ('invited','confirmed','used')),0) AS left
      FROM events e ORDER BY starts`);
  }
  function change(user,staff,{action,event,id,amount,menu,area,days,code}){
    const count=Number(amount);
    if(action==='host' && hosted){
      const item=app.listings[Number(menu)];
      if(!item || !['West End','East End'].includes(area)|| ![2,3,4,5,6].includes(count) ||
         ![1,2,3,4,5,6,7].includes(Number(days)))throw Error();
      add(user,[area,item[1],item[2],count,0,18],Number(days),'review');
      return 'Dinner sent for review. Guests cannot see it yet.';
    }
    const b=id && one('SELECT * FROM bookings WHERE id=?',id);
    const e=events().find(row=>row.id===(b?b.event:event));
    if(!e)throw Error();
    const host=e.owner===user || (staff && e.owner.startsWith('pilot-'));
    if(action==='report' && hosted && e.state==='open' && !host){
      run('INSERT OR IGNORE INTO reports VALUES(?,?)',e.id,user);
      run("UPDATE events SET state='paused' WHERE id=?",e.id);
      run("UPDATE bookings SET state='canceled' WHERE event=? AND state!='used'",e.id);
      return 'Reported and blocked. The dinner is paused for review.';
    }
    if(action==='close' && (staff||host)){
      run("UPDATE events SET state='closed' WHERE id=?",e.id);
      run("UPDATE bookings SET state='canceled' WHERE event=? AND state!='used'",e.id);
      return 'Closed. Outstanding reservations canceled.';
    }
    if(e.starts+3600000<=Date.now())throw Error();
    if(action==='approve' && hosted && staff && e.state==='review' && e.owner!==user){
      run("UPDATE events SET state='open' WHERE id=?",e.id);
      return 'Dinner approved.';
    }
    if(e.state!=='open')throw Error();
    if(action==='book' && !host && Number.isInteger(count) && count>=1 &&
       count<=Math.min(e.left,pickup?3:1) && Date.now()<e.starts+ (pickup?3600000:0)){
      const result=run(`INSERT INTO bookings VALUES(?,?,?,?,?,?)
        ON CONFLICT(event,guest) DO UPDATE SET id=excluded.id,amount=excluded.amount,
        state=excluded.state,code=excluded.code WHERE bookings.state='canceled'`,
        randomUUID(),e.id,user,count,hosted?'requested':'confirmed',String(randomInt(100000,1000000)));
      if(!result.changes)throw Error();
      return hosted?'Seat requested. Wait for an invitation.':'Reservation confirmed.';
    }
    if(!b)throw Error();
    let next;
    if(action==='invite' && hosted && host && b.guest!==user && b.state==='requested' && e.left>0)next='invited';
    if(action==='accept' && hosted && b.guest===user && b.state==='invited')next='confirmed';
    if(action==='cancel' && (b.guest===user||host||staff) && ['requested','invited','confirmed'].includes(b.state))next='canceled';
    if(action==='use' && !hosted && staff && b.state==='confirmed' && b.code===code)next='used';
    if(!next)throw Error();
    run('UPDATE bookings SET state=? WHERE id=?',next,b.id);
    return next==='used'?(pickup?'Pickup completed.':'Guest checked in.'):'Reservation '+next+'.';
  }
  return {db,events,change,all,one,run};
}
