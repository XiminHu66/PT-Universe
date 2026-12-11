// Static interface icons and reading preferences. No font, image or analytics requests.
(() => {
 const paths={
  book:'M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20',
  notes:'M13 4H5Q3 4 3 6V19Q3 21 5 21H18Q20 21 20 19V12M9 15L10 11L19 2L22 5L13 14ZM17 4L20 7',
  refs:'M4 4V20M8 4V20M12 6V20M16 4L21 19',
  moon:'M20.5 14A9 9 0 0 1 10 3.5A9 9 0 1 0 20.5 14Z',
  sun:'M17 12A5 5 0 1 0 7 12A5 5 0 1 0 17 12M12 2V4M12 20V22M2 12H4M20 12H22M5 5L6 6M18 18L19 19M5 19L6 18M18 6L19 5',
  folder:'M2 7V5Q2 4 4 4H9L12 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18ZM2 10H22',
  search:'M17 10A7 7 0 1 0 3 10A7 7 0 1 0 17 10M15 15L21 21',
  arrow:'M4 12H20M14 6L20 12L14 18',back:'M20 12H4M10 6L4 12L10 18',
  list:'M8 6H21M8 12H21M8 18H21M3 6H3.2M3 12H3.2M3 18H3.2',
  expand:'M4 9V4H9M15 4H20V9M20 15V20H15M4 15V20H9',
  external:'M6 18L18 6M7 6H18V17',
  bookmark:'M6 4Q6 3 7 3H17Q18 3 18 4V21L12 17L6 21Z',
  down:'M6 9L12 15L18 9'
 };
 const icon=key=>`<svg class="glyph ico-${key}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
 const art={
  systems:['#4268d5','M12 20H65Q70 20 70 25V59H7V25Q7 20 12 20Z M19 33L25 39L19 45M31 45H41M3 59H74L70 65H8Z','M52 12H82V40H52ZM52 21H82M60 16H61M65 16H66M63 27L59 31L63 35M71 27L75 31L71 35'],
  security:['#128978','M42 7Q55 17 71 18V36Q70 57 42 71Q14 57 13 36V18Q29 17 42 7Z M42 15Q51 22 64 24V36Q63 51 42 63Q21 51 20 36V24Q32 22 42 15Z','M32 34V29A10 10 0 0 1 52 29V34M28 34H56V52H28ZM42 41V46'],
  hci:['#9158c6','M9 14H69V57H9ZM9 24H69M16 19H17M22 19H23M17 31H32V48H17ZM40 32H60M40 39H50','M46 44L77 53L64 57L72 68L65 73L57 61L50 71Z'],
  games:['#c16628','M42 24Q42 12 49 12H57Q64 12 64 6M26 24H58Q70 24 74 38L80 57Q80 73 68 66L56 54H28L16 66Q4 72 4 57L10 38Q14 24 26 24Z','M21 34H27V40H33V46H27V52H21V46H15V40H21ZM54 44A3 3 0 1 0 60 44A3 3 0 1 0 54 44M63 36A3 3 0 1 0 69 36A3 3 0 1 0 63 36'],
  finance:['#128369','M10 67V48H23V67M31 67V39H44V67M52 67V27H65V67M5 67H75M8 35L27 18L39 23L63 6M51 6H63V17','M80 52A16 16 0 1 0 48 52A16 16 0 1 0 80 52M69 46H62Q56 49 62 52L66 53Q72 56 66 59H59M64 43V62'],
  hardware:['#4976b9','M15 12H69V66H15ZM25 5V12M36 5V12M47 5V12M58 5V12M25 66V73M36 66V73M47 66V73M58 66V73M8 23H15M8 34H15M8 45H15M8 56H15M69 23H76M69 34H76M69 45H76M69 56H76','M26 23H58V55H26ZM34 31H50V47H34ZM21 18H22'],
  product:['#bc654b','M11 24L42 7L73 24V55L42 72L11 55ZM11 24L42 41L73 24M42 41V72M19 49L30 55','M24 17L55 34V48L63 44V30L32 13Z'],
  audio:['#7958c8','M10 49V37A32 32 0 0 1 74 37V49M16 42V37A26 26 0 0 1 68 37V42M31 44V54M38 36V62M45 40V58M52 44V54','M8 40H20Q24 40 24 45V61Q24 65 20 65H14Q7 65 7 58ZM76 40H64Q60 40 60 45V61Q60 65 64 65H70Q77 65 77 58Z'],
  photo:['#247e9b','M7 24H24L30 14H54L60 24H77V65H7ZM7 32H27M57 32H77M14 19H19M69 39H70','M60 44A18 18 0 1 0 24 44A18 18 0 0 0 60 44M53 44A11 11 0 1 0 31 44A11 11 0 1 0 53 44M36 42Q37 38 41 38']
 };
 function illustration(id){
  const [,outline,detail]=art[id];
  return `<svg class="course-symbol" viewBox="0 0 88 80" aria-hidden="true" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4"><path d="${outline}" fill="var(--paper)" fill-rule="evenodd"/><path d="${detail}" fill="color-mix(in srgb,currentColor 18%,var(--paper))" fill-rule="evenodd"/></svg>`;
 }
 const root=document.documentElement;
 const key='pt-learning.typesetting.v1';
 const defaults={size:'normal',leading:'normal',font:'sans',paper:'white'};
 let prefs={...defaults};
 try{const value=JSON.parse(localStorage.getItem(key));for(const k in defaults)if(typeof value?.[k]==='string')prefs[k]=value[k];}catch{}
 function apply(){
  for(const [k,v] of Object.entries(prefs))root.dataset[k]=v;
  document.querySelectorAll('[data-setting]').forEach(el=>el.setAttribute('aria-pressed',String(prefs[el.dataset.setting]===el.value)));
 }
 document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));
 const sheet=document.querySelector('#type-sheet');
 const settings=[
  ['size','字号',[['small','小'],['normal','标准'],['large','大'],['xl','特大']]],
  ['leading','行距',[['compact','紧凑'],['normal','标准'],['airy','宽松']]],
  ['font','字体',[['sans','黑体'],['serif','宋体']]],
  ['paper','浅色背景',[['white','白纸'],['cream','米色']]]
 ];
 sheet.querySelector('.setting-rows').innerHTML=settings.map(([k,label,values])=>`<fieldset><legend>${label}</legend><div>${values.map(([id,text])=>`<button data-setting="${k}" value="${id}">${text}</button>`).join('')}</div></fieldset>`).join('');
 apply();
 sheet.addEventListener('click',e=>{
  if(e.target.id==='reset-type')prefs={...defaults};
  else if(e.target.dataset.setting)prefs[e.target.dataset.setting]=e.target.value;
  else return;
  const anchor=[...document.querySelectorAll('.lesson-copy :is(p,h2,h3,figure)')].find(el=>{const b=el.getBoundingClientRect();return b.height&&b.bottom>115&&b.top<innerHeight});
  const top=anchor?.getBoundingClientRect().top;
  apply();
  if(anchor)window.scrollBy({top:anchor.getBoundingClientRect().top-top,behavior:'instant'});
  try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}
 });
 document.querySelector('#type-toggle').onclick=()=>sheet.showModal();
 sheet.querySelector('.close-type').onclick=()=>sheet.close();
 document.addEventListener('click',e=>{if(!e.target.closest('.record-menu'))document.querySelector('.record-menu').open=false;});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape')document.querySelector('.record-menu').open=false;
  if(e.key==='/'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!document.querySelector('dialog[open]')&&!e.target.matches('input,textarea,select')){
   const field=document.querySelector('#course-find,#ref-search,#note-find');
   if(field){e.preventDefault();field.focus();}
  }
 });
 window.LearningDesk={icon,art,illustration};
})();
