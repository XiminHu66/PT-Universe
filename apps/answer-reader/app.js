const $=s=>document.querySelector(s);
const read=(k,f)=>JSON.parse(localStorage.getItem(k)||'null')??f;
const prefix='ptu.answer-reader.',lastKey=prefix+'current';
let interacted=false;
for(const type of ['pointerdown','keydown','wheel','touchstart'])addEventListener(type,e=>{if(e.isTrusted)interacted=true},{passive:true});
let manifest,groups=new Map(),material,unit=0,paragraph=0,items=[],request=0,selection='';
const status=s=>$('#status').textContent=s;
const error=e=>status('未能完成：'+e.message);
const opt=(v,t)=>new Option(t,v);
const snapshot=id=>read(prefix+'place.'+id,{});
async function json(path){const res=await fetch(path);if(!res.ok)throw Error('材料暂时无法加载');return res.json()}
function imported(){return Object.keys(localStorage).filter(k=>k.startsWith(prefix+'text.')).map(k=>read(k,null)).filter(Boolean)}
async function list(group){
 if(group==='custom')return imported();
 if(group==='paper')return read('research-workbench.v1',{papers:[]}).papers.filter(p=>!p.deleted&&(p.paragraphs?.length||p.abstract)).map(p=>({id:p.id,title:p.title,question:p.fields?.question?.value||'作者用什么证据支持主要结论？',sections:p.paragraphs?.length?p.paragraphs.map((v,i)=>({title:v.section||'原文第 '+(i+1)+' 段',paragraphs:[v.text]})):[{title:'摘要',paragraphs:[p.abstract]}],url:'../research-workbench/#library/'+encodeURIComponent(p.id),group}));
 if(!groups.has(group)){const course=manifest.courses.find(c=>c.id===group);if(!course)throw Error('课程不存在');const data=await json('../self-learning/data/'+course.file);groups.set(group,data.lessons.filter(l=>l.sections?.length).map(l=>({id:l.id,title:l.title,group,question:l.guide?.question||l.title,sections:l.sections,url:'../self-learning/#/course/'+group+'/'+String(l.number).padStart(2,'0')})))}
 return groups.get(group)
}
async function populate(group){const token=++request;const result=await list(group);if(token!==request)return false;items=result;$('#item').replaceChildren(...items.map(m=>opt(m.id,m.title)));$('#start').disabled=!items.length;if(!items.length)status(group==='paper'?'精读台尚无本机论文，可先在精读台添加原文。':'可在下方粘贴文章或长对话。');return true}
function save(extra={}){if(!material)return;const id=material.group+'.'+material.id;
 const data={...snapshot(id),unit,paragraph,heading:material.sections[unit].title,anchor:material.sections[unit].paragraphs[paragraph],...extra,updated:Date.now()};
 localStorage.setItem(prefix+'place.'+id,JSON.stringify(data));localStorage.setItem(lastKey,JSON.stringify({group:material.group,id:material.id,updated:data.updated}));return data}
function openMaterial(m,remember){if(!m)return;material=m;const place=snapshot(m.group+'.'+m.id);unit=Math.max(0,m.sections.findIndex(s=>s.title===place.heading));paragraph=0;
 if(place.anchor){const found=m.sections[unit].paragraphs.indexOf(place.anchor);if(found>=0)paragraph=found}
 $('#shelf').hidden=true;$('#reader').hidden=false;if(remember)save();paint();status(place.anchor&&!m.sections[unit].paragraphs.includes(place.anchor)?'原文已更新，已定位到最近的小节。':'');if(paragraph)$('#passage').children[paragraph]?.scrollIntoView({block:'center'})}
function paint(){selection='';const s=material.sections[unit],place=snapshot(material.group+'.'+material.id);$('#source').textContent=material.title;$('#question').textContent=material.question;$('#position').textContent='第 '+(unit+1)+' / '+material.sections.length+' 节';$('#section').textContent=s.title;
 $('#passage').replaceChildren(...s.paragraphs.map((t,i)=>{const p=document.createElement('p');p.textContent=t;p.tabIndex=0;p.onfocus=()=>{paragraph=i;save()};return p}));
 const a=$('#original');a.hidden=!material.url;a.href=material.url||'#';a.textContent=material.group==='paper'?'在论文精读台打开 ↗':'在学习台看完整章节与图表 ↗';
 $('#prev').disabled=unit===0;$('#next').disabled=unit===material.sections.length-1;
 $('#note').textContent=[place.outcome,place.quote?'已存原句 · '+place.quote:''].filter(Boolean).join('\n')}
function move(n){unit+=n;paragraph=0;save();paint();$('#section').scrollIntoView({block:'start'});status('已保存阅读位置')}
$('#prev').onclick=()=>move(-1);$('#next').onclick=()=>move(1);
$('#library').onclick=()=>{$('#shelf').hidden=!$('#shelf').hidden};
$('#course').onchange=()=>populate($('#course').value).catch(error);
$('#start').onclick=()=>openMaterial(items.find(m=>m.id===$('#item').value),true);
document.addEventListener('selectionchange',()=>{const s=getSelection();if(s&&!s.isCollapsed&&$('#passage').contains(s.anchorNode)&&$('#passage').contains(s.focusNode))selection=s.toString().trim()});
$('#evidence').onclick=()=>{if(!selection){status('先在原文中选中回答问题的一句话。');return}save({quote:selection,outcome:'已找到证据'});paint();status('已保存原句')};
$('#pause').onclick=()=>{const ps=[...$('#passage').children];const i=ps.findIndex(p=>p.getBoundingClientRect().bottom>0);if(i>=0)paragraph=i;save({outcome:'下次从这里继续'});paint();status('已保存，可随时离开')};
$('#unanswered').onclick=()=>{save({outcome:'尚未在原文找到答案'});paint();status('已记下未解问题')};
$('#import').onsubmit=async e=>{e.preventDefault();try{const f=e.target.elements,paras=f.body.value.trim().split(/\n\s*\n|\n(?=\S)/).filter(Boolean);if(!paras.length)throw Error('正文为空');const m={id:crypto.randomUUID(),group:'custom',title:f.title.value.trim(),question:f.question.value.trim(),sections:[]};for(let i=0;i<paras.length;i+=3)m.sections.push({title:'原文 · '+(i+1),paragraphs:paras.slice(i,i+3)});localStorage.setItem(prefix+'text.'+m.id,JSON.stringify(m));$('#course').value='custom';await populate('custom');$('#item').value=m.id;openMaterial(m,true);e.target.reset()}catch(err){error(err)}};
async function init(){manifest=await json('../self-learning/data/manifest.json');$('#course').replaceChildren(...manifest.courses.map(c=>opt(c.id,c.title)),opt('paper','论文精读台'),opt('custom','我的文章与长对话'));const last=read(lastKey,{});let group=last.group||'audio';if(![...$('#course').options].some(o=>o.value===group))group=manifest.courses[0].id;$('#course').value=group;await populate(group);const m=items.find(v=>v.id===last.id)||items[0];if(m){$('#item').value=m.id;openMaterial(m,false)}else $('#shelf').hidden=false}
init().then(async()=>{if(window.PTSync?.config()&&await window.PTSync.pull()&&!interacted)await init()}).catch(error);
// Record an actual scroll without letting an idle tab write over a more recent session.
let scrollTimer;
addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{
 if(!interacted||document.visibilityState!=='visible'||!material||!$('#shelf').hidden)return;
 const i=[...$('#passage').children].findIndex(p=>p.getBoundingClientRect().bottom>60);
 if(i>=0&&i!==paragraph){paragraph=i;save()}
},160)},{passive:true});
