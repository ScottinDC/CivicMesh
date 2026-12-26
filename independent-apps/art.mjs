// Original food and place illustrations, rendered inline with no external assets.
export function illustration(kind,index){
  const [paper,ink,light]=[['#f2cf92','#933c24','#fff5dc'],['#dfebcc','#285a49','#fffbe7'],['#edc0ad','#824432','#fff0d0']][index%3];
  let drawing;
  if(kind==='Bakery bag'){
    drawing=`<g transform="rotate(-19 160 90)">
    <rect x="62" y="48" width="196" height="84" rx="42" fill="#b8602d"/>
    <rect x="64" y="42" width="192" height="74" rx="37" fill="#e5983d"/>
    <path d="M115 51q19 16 9 42M154 47q20 17 10 42M193 48q20 17 10 42" fill="none" stroke="${light}" stroke-width="11" stroke-linecap="round"/></g>`;
  }else if(kind==='hosted'){
    drawing=`<path d="M86 82l74-52 74 52v68H86Z" fill="${light}"/><path d="M73 83l87-60 87 60" stroke="${ink}" stroke-width="14" fill="none"/>
    <path d="M141 150v-41a19 19 0 0 1 38 0v41" fill="#705c94"/>
    <path d="M100 101h22v24h-22zM198 101h22v24h-22z" fill="#eaa04b"/>
    <path d="M220 40q-10-10 1-23" fill="none" stroke="${ink}" stroke-width="4"/>`;
  }else{
    const seats=kind==='restaurant';
    drawing=`<circle cx="160" cy="90" r="76" fill="${ink}"/><circle cx="160" cy="86" r="74" fill="${light}"/>
      <circle cx="160" cy="86" r="58" fill="${seats?paper:'#e7bf68'}"/>
      ${Array.from({length:seats?5:9},(_,i)=>`<g transform="rotate(${i*360/(seats?5:9)} 160 86)">
      ${seats?`<circle cx="160" cy="44" r="18" fill="${light}"/><circle cx="160" cy="44" r="12" fill="${ink}"/>`:
      `<ellipse cx="160" cy="51" rx="10" ry="18" fill="${['#4c7944','#df6935','#fbf4c3'][i%3]}" transform="rotate(30 160 51)"/>`}</g>`).join('')}
      <circle cx="160" cy="86" r="16" fill="${seats?'#f8f3d6':'#bd4932'}"/>`;
  }
  return `<svg aria-hidden="true" viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg">
    <rect width="320" height="180" fill="${paper}"/><path d="M0 20h320M0 160h320M24 0v180M296 0v180" stroke="${light}" stroke-width="3" opacity=".55"/>${drawing}</svg>`;
}
