'use strict';
// Dedicated random account per board, using the existing revision-checked document endpoint.
// Never reuse Daily Nexus, watchlist or Codex identities.
let deviceCode,book,syncBusy=false,again=false,deferSync,lastSync='';
const fields=['profile','sharedMeter',...styleKeys,'autoMode','layouts','rules','activeRule','theme','icons','space','size','split','color','red','night','plain','focus','nospark','dense','serif','symbols','important'];
let lastEdit=0;
function version(){lastEdit=Math.max(Date.now(),lastEdit+1);return String(lastEdit).padStart(15,'0')+'-'+crypto.randomUUID()}
function persist(){
 tasks=Object.values(book.notes).filter(x=>!x.deleted);
 save('mini.book',book);save('mini.tasks',tasks);
}
function writeNote(t,remove){
 const id=t.id||crypto.randomUUID(),rev=version();
 book.notes[id]=remove?{deleted:true,id,rev}:{...t,id,rev};
 persist();queueSync()
}
function updateSetting(k,value){
 book.options[k]={value,rev:version()};persist();queueSync()
}
function queueSync(){
 if(!deviceCode)return;
 statusText('待同步');clearTimeout(deferSync);deferSync=setTimeout(syncBoard,450)
}
function statusText(text){
 $('status').textContent=text;
 if($('connection'))$('connection').textContent=text+(lastSync?' · 上次成功 '+lastSync:'')
}
function initBoard(){
 deviceCode=read('mini.boardCode','');
 book=read('mini.book',null);
 if(!book){
  book={kind:'deskboard-mini/1',notes:{},options:{}};
  for(const t of tasks){const id=crypto.randomUUID();book.notes[id]={...t,id,rev:version()}}
  persist()
 }
 $('status').onclick=devices;
 tasks=Object.values(book.notes).filter(t=>!t.deleted);
 if(deviceCode)syncBoard();
 setInterval(()=>{if(!document.hidden)syncBoard()},60000);
}
function endpoint(code){
 if(!/^DM1\.[a-f0-9-]{36}\.[\w-]{43}\.[\w-]{43}$/i.test(code))throw Error('code');
 const [,id,token,key]=code.split('.');
 return {path:'sync/'+id+'/todo-dashboard',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},key:dec(key)}
}
async function download(code){
 const {path,headers,key}=endpoint(code),r=await request(path,{headers});
 if(!r.ciphertext)throw Error('empty');
 const box=JSON.parse(r.ciphertext);
 const plain=nacl.secretbox.open(dec(box.data),dec(box.nonce),key);
 if(!plain)throw Error('invalid');
 const doc=JSON.parse(new TextDecoder().decode(plain));
 if(doc.kind!=='deskboard-mini/1'||!doc.notes||!doc.options)throw Error('format');
 return {doc,revision:r.revision}
}
async function upload(code,doc,baseRevision){
 const {path,headers,key}=endpoint(code),nonce=crypto.getRandomValues(new Uint8Array(24));
 const data=nacl.secretbox(new TextEncoder().encode(JSON.stringify(doc)),nonce,key);
 const ciphertext=JSON.stringify({nonce:enc(nonce),data:enc(data)});
 if(ciphertext.length>1999000)throw Error('size');
 await request(path,{method:'PUT',headers,body:JSON.stringify({ciphertext,baseRevision})})
}
function mergeBoard(remote,join=false){
 let modified=false,appearance=false,notes=false;
 for(const group of ['notes','options']){
  for(const [k,r] of Object.entries(remote[group])){
   if(group==='options'?!fields.includes(k):!/^[-a-f0-9]{36}$/i.test(k))continue;
   const l=book[group][k];
   if(l&&l.rev===r.rev)continue;
   if(l&&l.rev>r.rev&&!(join&&group==='options'))continue;
   book[group][k]=r;
   if(group==='notes'){notes=true;continue}
   const v=r.value;
   if(k==='sharedMeter'){receiveMeter(v)}else if(k==='symbols'){
    if(!syncCode&&Array.isArray(v)){const a=symbols(v);if(a.length&&a.join()!==stocks.join())replace(a,null)}
   }else if(k==='important'){important=!!v;save('mini.important',important);renderNews()}
   else{if(v==null)delete pref[k];else pref[k]=v;appearance=true}
  }
  if(Object.entries(book[group]).some(([k,l])=>l.rev!==remote[group][k]?.rev))modified=true
 }
 persist();if(appearance)apply();if(notes)showNote();
 return modified
}
async function syncBoard(){
 if(!deviceCode)return;
 if(syncBusy){again=true;return}
 syncBusy=true;const code=deviceCode;
 try{
  for(let i=0;i<3;i++){
   const {doc,revision}=await download(code);if(code!==deviceCode)return;
   try{if(mergeBoard(doc))await upload(code,book,revision);break}
   catch(e){if(e.message!=='409'||i===2)throw e}
  }
  if(code===deviceCode){lastSync=hm();statusText('已同步')}
 }catch(e){if(code===deviceCode)statusText(e.message==='size'?'容量已满':'待重试')}
 finally{syncBusy=false;if(again){again=false;queueSync()}}
}
function devices(){
 modal('设备同步','<small>便签和旧记录、外观、要闻筛选与独立自选股加密同步。常亮与 Daily Nexus 配对仅在本机。Codex 可从额度面板单独开启共享。已绑定云端自选时沿用该列表。</small><strong id="connection"></strong>'+
 (deviceCode?'<button class="primary" id="copyBoard">复制设备配对码</button><button id="nowSync">立即同步</button><button id="disconnect">断开并保留本机内容</button>':'<button class="primary" id="register">创建同步空间</button><small>其他设备已有配对码？粘贴后会合并本机便签，外观优先采用云端设置。</small><input id="joinCode" type="password" autocomplete="off" placeholder="DM1.…"><button id="join">加入已有空间</button>')+
 '<small>配对码可读写整个看板，请勿分享。前台每分钟检查，离线修改保留在本机。同一条记录以最后修改时间为准。</small>');
 statusText($('status').textContent);
 if(deviceCode){
  $('copyBoard').onclick=async()=>{try{await navigator.clipboard.writeText(deviceCode);$('copyBoard').textContent='已复制'}catch{prompt('复制配对码',deviceCode)}};
  $('nowSync').onclick=()=>{statusText('同步中');syncBoard()};
  $('disconnect').onclick=()=>{if(syncBusy){$('connection').textContent='同步中，请稍后再试';return}
   if(confirm('仅断开此设备？其他设备仍可继续同步。')){clearMeterShare();deviceCode=lastSync='';localStorage.removeItem('mini.boardCode');statusText('设备同步');devices()}};
  return
 }
 async function connect(create){
  const out=$('connection'),btn=$('register'),join=$('join');btn.disabled=join.disabled=true;
  out.textContent='连接中…';
  try{
   let code;
   if(create){
    const id=crypto.randomUUID(),token=enc(crypto.getRandomValues(new Uint8Array(32)));
    code=['DM1',id,token,enc(crypto.getRandomValues(new Uint8Array(32)))].join('.');
    await request('sync/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,token})});
    for(const k of fields)if(k!=='sharedMeter'&&(k!=='symbols'||!syncCode))book.options[k]={value:k==='symbols'?stocks:k==='important'?important:pref[k]??null,rev:version()};
    persist();await upload(code,book,0)
   }else{
    code=$('joinCode').value.trim();const {doc}=await download(code);
    mergeBoard(doc,true)
   }
   deviceCode=code;save('mini.boardCode',code);statusText('同步中');if(out.isConnected)devices();await syncBoard()
  }catch{out.textContent='连接失败，请检查网络或 DM1 配对码';btn.disabled=join.disabled=false}
 }
 $('register').onclick=()=>connect(true);$('join').onclick=()=>connect(false)
}
