export const scenarios = [
  {donor:'Island Garden',pantry:'Harbor Pantry',food:'Fresh produce',unit:'kg',stock:40,need:30,capacity:25,window:'2–3 pm',storage:'Chilled'},
  {donor:'Market Street Grocer',pantry:'Bridge Food Hub',food:'Pantry boxes',unit:'boxes',stock:24,need:36,capacity:24,window:'3–4 pm',storage:'Ambient'},
  {donor:'Community Kitchen',pantry:'East Bay Mutual Aid',food:'Prepared meals',unit:'meals',stock:60,need:48,capacity:50,window:'4–5 pm',storage:'Chilled'}
];
export const steps=['Offer','Reserve','Accept','Collect','Deliver','Verify','Complete'];
export const roles=['Donor','Pantry','Volunteer','Volunteer','Volunteer','Pantry','Pantry'];
export function initial(i=0){
  const s=scenarios[i];
  return {i,step:0,quantity:Math.min(s.stock,s.need,s.capacity),received:0,missed:false};
}
export function advance(state,value){
  const {i,quantity,step}=state;
  const s=scenarios[i];
  if(!s||step<0||step>=6||!Number.isInteger(step))throw Error('Start a new practice run.');
  if(step===1||step===4){
    const max=step===1?initial(i).quantity:quantity;
    if(!Number.isInteger(value)||value<1||value>max)throw Error('Enter a whole amount from 1 to '+max+'.');
    return {...state,step:step+1,[step===1?'quantity':'received']:value};
  }
  return {...state,step:step+1};
}
export function transfer(state){
  if(state.step!==2) throw Error('Reserve a pickup first.');
  return '#pickup/'+state.i+'/'+state.quantity;
}
export function unpack(hash){
  const m=/^#pickup\/([012])\/(\d{1,3})$/.exec(hash);
  if(!m)return null;
  try{return advance(advance(initial(+m[1])),+m[2]);}catch{return null;}
}
