const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const output=process.env.TEST_OUTPUT||path.resolve(__dirname,'../../../verification');fs.mkdirSync(output,{recursive:true});
const root=path.resolve(__dirname,'../../apps/self-learning'),read=f=>JSON.parse(fs.readFileSync(path.join(root,'data',f),'utf8'));
const manifest=read('manifest.json'),sources=read('sources.json'),courses=manifest.courses.map(m=>read(m.file));
assert.deepEqual(manifest.courses.map(c=>c.id),['systems','security','hci','games','finance','hardware','product','audio','photo']);
assert.equal(courses.reduce((a,c)=>a+c.lessons.length,0),120);assert.equal(read('finance.json').history.resume,4);
const sourceIds=new Set(sources.map(s=>s.id));assert.equal(sourceIds.size,sources.length);
const figureIds=new Set();
for(const c of courses)for(const l of c.lessons){
 assert.ok(l.orientation?.intro&&l.orientation?.nextQuestion,l.id+' continuity');
 assert.ok(c.learningProject?.prepare&&c.learningProject.phases.length===3,c.id+' preparation');
 assert.ok(l.caseStudy?.artifact&&l.caseStudy.predict&&l.caseStudy.transfer.answer,l.id+' case thread');
 assert.equal(l.caseStudy.placements.length,3);assert.ok(l.caseStudy.placements.every(n=>Number.isInteger(n)&&n>=1&&n<=l.sections.length));
 const figures=l.sections.flatMap(s=>s.figures||[]);assert.ok(figures.length,l.id+' missing figure');
 for(const f of figures){assert.ok(!figureIds.has(f.id));figureIds.add(f.id);assert.ok(f.caption&&f.alt&&f.model);assert.ok(f.sourceIds.every(id=>sourceIds.has(id)));if(f.series){assert.ok(f.x.every(Number.isFinite));for(const s of f.series){assert.equal(s.values.length,f.x.length);assert.ok(s.values.every(Number.isFinite));}}}
}
assert.equal(figureIds.size,manifest.figureCount);
for(const c of courses)for(const l of c.lessons){assert.ok(l.guide.question);assert.ok(l.guide.terms.length>=2);assert.ok(l.sections.length>=4);assert.ok(l.sections.every(s=>s.paragraphs.length>=2&&s.keyPoint));assert.equal(l.walkthrough.steps.length,3);assert.ok(l.textCharacters>=1100);for(const r of l.refs)assert.ok(sourceIds.has(r.id));}
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'explorers.js'),'utf8'),sandbox);
const models=sandbox.window.LearningExplorers.models;assert.equal(Object.keys(models).length,10);
assert.equal(models['unit-economics'].calculate({customers:2000,price:100,cost:30,fixed:70000}).values[2][1],'70,000 元');
assert.match(models['unit-economics'].calculate({customers:2000,price:30,cost:30,fixed:70000}).explanation,/不为正/);
assert.equal(models.dcf.calculate({rate:10,growth:2}).values[1][1],'12.21');assert.ok(models.dcf.calculate({rate:4,growth:5}).error);
assert.equal(models['draw-probability'].calculate({deck:25,keys:2,draw:5}).values[0][1],'36.67%');assert.ok(models['draw-probability'].calculate({deck:5,keys:6,draw:3}).error);
assert.equal(models.queue.calculate({arrival:12,capacity:10,seconds:60}).values[1][1],'120 个');
assert.equal(models.contrast.calculate({foreground:'#000000',background:'#ffffff'}).values[0][1],'21.00:1');assert.equal(models.contrast.calculate({foreground:'#ffffff',background:'#ffffff'}).values[1][1],'未达到4.5:1');
for(const s of [false,true])for(const o of [false,true])for(const a of [false,true])assert.equal(models.authorization.calculate({sameTenant:s,owner:o,admin:a}).values[0][1],s&&(o||a)?'允许':'拒绝');
// Independent expected values and model edge cases for the added curricula.
assert.equal(models['power-budget'].calculate({active:100,sleep:1,activeTime:2,period:60,capacity:1000}).values[0][1],'4.30 mA');
assert.equal(models['power-budget'].calculate({active:100,sleep:1,activeTime:2,period:30,capacity:1000}).values[1][1],'131.6 小时');
assert.ok(models['power-budget'].calculate({active:100,sleep:1,activeTime:61,period:60,capacity:1000}).error);
assert.ok(models['power-budget'].calculate({active:0,sleep:0,activeTime:2,period:60,capacity:1000}).error);
const margin={price:15,variable:4,support:10,hourly:30,fixed:1000,customers:100,cac:30};
assert.equal(models['product-margin'].calculate(margin).values[1][1],'-400.00 元');
assert.match(models['product-margin'].calculate(margin).explanation,/167 名/);
assert.match(models['product-margin'].calculate({...margin,support:60}).explanation,/不为正/);
for(const [f,alias] of [[6000,2000],[7000,1000],[9000,1000],[8000,0]])assert.equal(models['audio-alias'].calculate({frequency:f,sampleRate:8000}).values[1][1],alias.toLocaleString('zh-CN')+' Hz');
assert.equal(models.exposure.calculate({aperture:4,shutter:250,iso:200}).values[0][1],'0.500 倍');
assert.equal(models.exposure.calculate({aperture:4,shutter:250,iso:200}).values[2][1],'1.000 倍');
assert.equal(models.exposure.calculate({aperture:8,shutter:250,iso:800}).values[0][1],'0.125 倍');
let server,browser,testPage;
(async()=>{
 let base=process.env.TEST_BASE;if(!base){const repo=path.resolve(__dirname,'../..');server=require('node:http').createServer((req,res)=>{let file=path.join(repo,decodeURIComponent(req.url.split('?')[0]));if(!file.startsWith(repo+path.sep)&&file!==repo){res.writeHead(403).end();return}try{if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml'})[path.extname(file)]||'text/plain');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port+'/';}
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write'],acceptDownloads:true});const page=await context.newPage(),errors=[];testPage=page;page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/api/**',r=>r.fulfill({contentType:'application/json',body:'{}'}));await context.route('**/pt-analytics.js*',r=>r.fulfill({body:''}));
 const visit=async(id,n)=>{await page.goto(base+'apps/self-learning/#/course/'+id+'/'+String(n).padStart(2,'0'));await page.waitForFunction(()=>document.querySelector('.chapter-link.active')?.getAttribute('href')===location.hash);};
 const jump=async(unit)=>{
  const rail=page.locator('[data-rail="'+unit+'"]');
  if(await rail.isVisible()){await rail.click();return;}
  if(!await page.locator('.chapter-toc').evaluate(e=>e.open))await page.locator('.chapter-toc summary').click();await page.locator('[data-unit-jump="'+unit+'"]').click();};
 await page.goto(base+'apps/self-learning/');await page.locator('.course-card').first().waitFor();assert.equal(await page.locator('.course-card').count(),9);
 await page.keyboard.press('/');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'course-find');
 await page.locator('#course-find').fill('金融');
 assert.equal(await page.locator('.course-card:visible').count(),1);
 await page.locator('#course-find').clear();
 await page.locator('.course-tabs [value="active"]').click();
 assert.equal(await page.locator('.course-card:visible').count(),0);
 await page.locator('.course-tabs [value="all"]').click();
 // A learner arriving without history can start at chapter one in every course.
 const cards=page.locator('.course-card a.primary');
 assert.deepEqual(await cards.evaluateAll(links=>links.map(a=>a.hash)),courses.map(c=>'#/read/'+c.id+'/01'));
 await cards.nth(4).click();
 await page.locator('.quiet-reading .quick-check').waitFor();
 await page.locator('.reader-type').click();
 await page.locator('[data-setting=size][value=xl]').click();
 await page.locator('[data-setting=paper][value=cream]').click();
 await page.locator('.close-type').click();
 await page.reload();
 await page.locator('.chapter-concept').waitFor();
 assert.equal(await page.locator('.chapter-concept').evaluate(el=>getComputedStyle(el).fontSize),'22px');
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.paper),'cream');
 await page.locator('#type-toggle').click();
 await page.locator('#reset-type').click();
 await page.locator('.close-type').click();
 await page.getByRole('button',{name:'2%',exact:true}).click();
 assert.match(await page.locator('.check-feedback').innerText(),/总股数/);
 await page.getByRole('button',{name:'1%',exact:true}).click();
 assert.match(await page.locator('.check-feedback').innerText(),/200 ÷ 20,000/);
 assert.equal(await page.locator('#done').isChecked(),false);
 await page.locator('#unit-next').click();
 await page.locator('#open-notes').click();
 await page.locator('#quick-note').fill('记住持股比例的分母');
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('#note').inputValue(),'记住持股比例的分母');
 await page.locator('.main-nav a[href="#/notes"]').click();
 await page.locator('#note-find').fill('分母');
 await page.locator('.note-row').click();
 await page.locator('.quiet-reading [data-unit="1"]').waitFor();
 await page.locator('.quiet-tools a').first().click();
 await page.locator('.reading-start a').click();
 await page.locator('.quiet-reading [data-unit="1"]').waitFor();
 await page.locator('#to-full').click();
 await page.waitForFunction(()=>document.activeElement.id==='teaching-0');
 await page.setViewportSize({width:375,height:812});
 await jump(2);
 assert.ok(await page.evaluate(()=>document.querySelector('#teaching-1').getBoundingClientRect().top>=document.querySelector('.reader-controls').getBoundingClientRect().bottom));
 await page.setViewportSize({width:1440,height:1000});
 await page.evaluate(()=>localStorage.removeItem('pt-learning.v1'));
 await page.goto(base+'apps/self-learning/');
 await page.locator('.first-visit').waitFor();
 // Old mode preferences must not hide the new continuous edition.
 await page.evaluate(()=>localStorage.setItem('pt-learning.mode','guided'));
 await page.getByRole('link',{name:'接续第 4 章'}).click();await page.locator('[data-unit="0"]').waitFor();assert.equal(await page.locator('.learning-unit:visible').count(),11);
 assert.equal(await page.locator('.reader .chapter-toc').count(),1);assert.equal(await page.locator('.chapter-toc').evaluate(e=>e.open),false);assert.equal(await page.locator('.stage-nav button').count(),4);
 assert.equal(await page.locator('.edition').innerText(),'课程讲义');
 await page.locator('[data-stage-jump="1"]').click();assert.equal(await page.evaluate(()=>document.activeElement.id),'teaching-0');
 await page.locator('.section-example').first().waitFor();await page.reload();await page.locator('.section-example').first().waitFor();assert.ok(await page.evaluate(()=>scrollY<5));assert.equal(await page.locator('.learning-unit:visible').count(),11);
 await page.locator('#resume-reading').click();assert.equal(await page.evaluate(()=>document.activeElement.id),'teaching-0');
 await page.locator('[data-stage-jump="0"]').click();await page.mouse.move(1000,800);await page.mouse.wheel(0,2500);await page.waitForFunction(()=>JSON.parse(localStorage.getItem('pt-learning.v1')).lessons['finance-04'].unit>0);assert.ok(await page.evaluate(()=>{const units=[...document.querySelectorAll('.learning-unit')],passed=units.filter(p=>p.getBoundingClientRect().top<=150),expected=passed.length?units.indexOf(passed.at(-1)):0;return expected===JSON.parse(localStorage.getItem('pt-learning.v1')).lessons['finance-04'].unit;}));
 await page.locator('button[data-mode="guided"]').click();await jump(0);assert.equal(await page.locator('.learning-unit:visible').count(),1);assert.equal(await page.locator('#done').isChecked(),false);assert.match(await page.locator('h1').innerText(),/商业模式/);
 await page.locator('.prediction summary').click();await page.locator('#guess').fill('资本回报要超过资本成本，<b>这是预测</b>');
 await page.locator('.case-start [data-case-step="1"]').click();
 assert.equal(await page.locator('[data-unit="4"]').isVisible(),true);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'case-step-1');
 await jump(7);assert.equal(await page.locator('.transfer-example details').evaluate(el=>el.open),false);
 await page.locator('#transfer-response').fill('24−200×8%=8');await page.locator('.transfer-example summary').click();assert.match(await page.locator('.transfer-example details').innerText(),/经济利润/);
 await jump(0);assert.equal(await page.locator('#guess').inputValue(),'资本回报要超过资本成本，<b>这是预测</b>');
 await page.locator('#unit-next').click();assert.equal(await page.locator('[data-unit="1"]').isVisible(),true);await page.reload();await page.locator('[data-unit="1"]').waitFor();assert.equal(await page.locator('.learning-unit:visible').count(),1);
 await page.locator('#show-terms').click();await page.locator('#term-dialog').waitFor();assert.match(await page.locator('#term-dialog').innerText(),/获客成本/);await page.keyboard.press('Escape');assert.equal(await page.locator('#term-dialog').isVisible(),false);
 await jump(2);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:output+'/self-learning-tutorial-desktop.png',fullPage:true});await page.locator('[data-term]').filter({visible:true}).first().click();await page.locator('#close-terms').click();await page.locator('[data-explorer="unit-economics"]').waitFor();await page.getByRole('spinbutton',{name:'付费客户数（名）'}).fill('2000');assert.match(await page.locator('.model-values').innerText(),/70,000 元/);await page.locator('.explorer-reset').click();assert.match(await page.locator('.model-values').innerText(),/100,000 元/);
 await page.locator('button[data-mode="full"]').click();assert.equal(await page.locator('.learning-unit:visible').count(),11);
 await page.locator('#note').fill('库存与SBC，<img src=x onerror=alert(1)>');await page.locator('#response').fill('ROIC=15/100=15%');await page.locator('#self-check').fill('利润率高仍需检查竞争机制。');await page.locator('#done').check();await page.locator('#open-notes').click();assert.equal(await page.locator('#quick-note').inputValue(),await page.locator('#note').inputValue());await page.locator('#close-note').click();await jump(9);await page.locator('button[data-mode="guided"]').click();await page.reload();await page.locator('[data-unit="9"]').waitFor();assert.equal(await page.locator('#note').inputValue(),'库存与SBC，<img src=x onerror=alert(1)>');assert.equal(await page.locator('#done').isChecked(),true);assert.equal(await page.locator('.reader img').count(),0);
 await page.locator('#copy-context').click();const copied=await page.evaluate(()=>navigator.clipboard.readText());assert.match(copied,/护城河要落到机制与证据/);assert.match(copied,/本章阅读/);assert.match(copied,/CAC：/);assert.match(copied,/我的自检回答：利润率高/);assert.ok(copied.includes(read('finance.json').lessons[3].caseStudy.transfer.answer));assert.match(copied,/我的起点预测：资本回报/);assert.match(copied,/我的换条件回答：24/);for(const section of read('finance.json').lessons[3].sections)for(const paragraph of section.paragraphs)assert.ok(copied.includes(paragraph));
 await page.locator('.record-menu summary').click();const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);const backup=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(backup.lessons['finance-04'].unit,9);assert.equal(backup.lessons['finance-04'].selfCheck,'利润率高仍需检查竞争机制。');
 await page.evaluate(()=>localStorage.removeItem('pt-learning.v1'));await page.reload();await page.locator('[data-unit="0"]').waitFor();await page.locator('#import').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});await page.locator('[data-unit="9"]').waitFor();assert.equal(await page.locator('#note').inputValue(),'库存与SBC，<img src=x onerror=alert(1)>');
 const saved=await page.evaluate(()=>localStorage.getItem('pt-learning.v1'));
 assert.equal(backup.lessons['finance-04'].guess,'资本回报要超过资本成本，<b>这是预测</b>');assert.equal(backup.lessons['finance-04'].transferResponse,'24−200×8%=8');
 assert.equal(await page.locator('#guess').inputValue(),backup.lessons['finance-04'].guess);assert.equal(await page.locator('#transfer-response').inputValue(),backup.lessons['finance-04'].transferResponse);
 for(const data of ['{"version":1,"lessons":{"__proto__":{"done":true}}}',JSON.stringify({...backup,lessons:{'finance-04':{...backup.lessons['finance-04'],unit:99}}}),JSON.stringify({...backup,lessons:{'finance-04':{...backup.lessons['finance-04'],guess:{text:'bad'}}}})]){await page.locator('#import').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(data)});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('导入失败'));assert.equal(await page.evaluate(()=>localStorage.getItem('pt-learning.v1')),saved);}
 const legacy={version:1,lessons:{'systems-01':{done:true,note:'旧版笔记',response:'旧版练习',updatedAt:Date.now()}},last:{courseId:'systems',lessonId:'systems-01'}};
 await page.locator('#import').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});await page.locator('h1').filter({hasText:'Python'}).waitFor();assert.equal(await page.locator('#note').inputValue(),'旧版笔记');assert.equal(await page.locator('#done').isChecked(),true);assert.equal(await page.locator('[data-unit="0"]').isVisible(),true);
 for(const c of courses){for(const l of c.lessons){await visit(c.id,l.number);assert.ok(await page.locator('[data-field]').evaluateAll(inputs=>inputs.every(i=>i.checkValidity())),l.id+' default model inputs');await jump(0);const route=page.url();
 const opening=page.locator('.learning-unit[data-unit="0"]');
 await opening.locator('.lesson-figure svg').waitFor();
 assert.ok(await opening.locator('.chapter-sources a').count(),l.id+' source beside opening figure');
 if(c.id==='finance'||l.number===1){
  const item=await page.evaluate(id=>window.LearningFirstLook.questions[id],l.id);
  assert.equal(item.length,5);
  const quiz=opening.locator('.quick-check');
  await quiz.getByRole('button',{name:item[2],exact:true}).click();
  assert.ok((await quiz.locator('.check-feedback').innerText()).includes(item[3]));
  await quiz.getByRole('button',{name:item[1],exact:true}).click();
  assert.ok((await quiz.locator('.check-feedback').innerText()).includes(item[4]));
 }else assert.equal(await opening.locator('.recall').count(),1);
 if(c.id==='finance'){
  assert.equal(await page.locator('.teaching-section').evaluateAll(items=>items.every(el=>el.querySelector('.concept-compare,.lesson-figure,.table-wrap,.formula,[data-explorer]'))),true,l.id+' illustrations across finance lessons');
 }
 assert.equal(await page.locator('.case-start').isVisible(),true,l.id+' case before concepts');
 assert.ok((await page.locator('.case-start').innerText()).includes(l.walkthrough.setup));
 assert.equal(await page.locator('.case-path button').count(),3);
 assert.equal(await page.locator('.section-example').count(),l.sections.length);
 for(let i=0;i<l.sections.length;i++){const s=l.sections[i],section=page.locator('[data-unit="'+(i+1)+'"]');assert.equal(await section.locator('.section-example p').innerText(),s.paragraphs[0]);assert.ok(await section.evaluate(el=>Boolean(el.querySelector('.section-example').compareDocumentPosition(el.querySelector('.explanation-heading'))&Node.DOCUMENT_POSITION_FOLLOWING)),l.id+' example before explanation');}

 assert.equal(await page.locator('.case-checkpoint').count(),3);
 for(let j=0;j<3;j++)assert.equal(await page.locator('#case-step-'+(j+1)).evaluate(el=>Number(el.closest('[data-unit]').dataset.unit)),l.caseStudy.placements[j]);
 assert.equal(await page.locator('.chapter-toc button').count(),l.sections.length+5);for(let unit=0;unit<l.sections.length+5;unit++){assert.equal(await page.locator('.learning-unit:visible').count(),1,l.id+' unit '+unit);assert.equal(await page.locator('[data-unit="'+unit+'"]').isVisible(),true);if(unit>0)assert.equal(await page.evaluate(()=>document.activeElement.id),await page.locator('[data-unit="'+unit+'"] h2').first().getAttribute('id'));if(unit>0&&unit<=l.sections.length)assert.equal(await page.locator('.learning-unit:visible .case-checkpoint').count(),l.caseStudy.placements.filter(n=>n===unit).length,l.id+' in-place case steps');
 if(unit===l.sections.length+1){assert.equal(await page.locator('.transfer-example details').evaluate(el=>el.open),false);await page.locator('.transfer-example summary').click();assert.ok((await page.locator('.transfer-example details').innerText()).includes(l.caseStudy.transfer.answer));}
 if(unit===l.sections.length+2){await page.locator('.lab summary').click();assert.equal(await page.locator('.lab details').evaluate(el=>el.open),true);}if(unit<l.sections.length+4)await page.locator('#unit-next').click();}assert.equal(page.url(),route);assert.equal(await page.locator('.worked-case li').count(),3);assert.ok(await page.locator('.ref a').count());assert.equal(await page.locator('#unit-next').isDisabled(),true);}
 console.log('Verified '+c.id+' learning flow');}
 // Every figure must render at mobile, tablet and desktop widths; hidden sections
 // must redraw when shown. Check real SVG geometry rather than just data presence.
 for(const width of [360,768,1440]){
  await page.setViewportSize({width,height:900});
  for(const c of courses)for(const l of c.lessons){
   await visit(c.id,l.number);await page.locator('button[data-mode="full"]').click();
   await page.waitForFunction(()=>[...document.querySelectorAll('.reader .figure-canvas')].every(e=>e.querySelector('svg')));
   const geometry=await page.locator('.reader .figure-canvas svg').evaluateAll(svg=>svg.flatMap(s=>{
    const box=s.viewBox.baseVal;return [...s.querySelectorAll('text')].filter(t=>{const b=t.getBBox();return b.x < -2 || b.x+b.width > box.width+2 || b.y < -2 || b.y+b.height > box.height+2}).map(t=>t.textContent);
   }));assert.deepEqual(geometry,[],l.id+' clipped labels at '+width);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),l.id+' page overflow '+width);
  }
  console.log('Verified '+figureIds.size+' figures at '+width+'px');
 }
 await visit('audio',1);await page.locator('button[data-mode="guided"]').click();await jump(1);
 await page.locator('.learning-unit:visible .figure-canvas svg').waitFor();
 await page.locator('.learning-unit:visible .figure-expand').click();await page.locator('.figure-dialog[open] svg').waitFor();
 await page.keyboard.press('Escape');assert.equal(await page.locator('.figure-dialog').isVisible(),false);
 assert.equal(await page.evaluate(()=>document.activeElement.className),'figure-expand');
 await page.setViewportSize({width:1440,height:1000});
 await visit('finance',6);await jump(3);assert.match(await page.locator('.model-values').innerText(),/12.21/);await page.getByRole('spinbutton',{name:'折现率（%）'}).fill('4');await page.getByRole('spinbutton',{name:'永续增长率（%）'}).fill('5');assert.match(await page.locator('.model-error').innerText(),/大于/);
 await visit('games',5);await jump(1);assert.match(await page.locator('.model-values').innerText(),/44.74%/);await page.getByRole('spinbutton',{name:'卡组总张数'}).fill('25');assert.match(await page.locator('.model-values').innerText(),/36.67%/);
 await visit('systems',7);await jump(2);await page.getByRole('spinbutton',{name:'每秒到达任务数'}).fill('12');assert.match(await page.locator('.model-values').innerText(),/120 个/);
 await visit('security',5);await jump(1);await page.getByRole('checkbox',{name:'用户是自己租户的管理员'}).check();assert.match(await page.locator('.model-values').innerText(),/允许/);await page.getByRole('checkbox',{name:'记录属于用户所在租户'}).uncheck();assert.match(await page.locator('.model-values').innerText(),/拒绝/);
 await visit('hci',8);await jump(1);await page.locator('[data-field="foreground"]').fill('#ffffff');assert.match(await page.locator('.model-values').innerText(),/未达到/);
 await visit('hardware',7);await jump(2);assert.match(await page.locator('.model-values').innerText(),/9.69 天/);await page.getByRole('spinbutton',{name:'更新周期（秒）'}).fill('30');assert.match(await page.locator('.model-values').innerText(),/7.60 mA/);await page.getByRole('spinbutton',{name:'每周期活跃时间（秒）'}).fill('31');assert.match(await page.locator('.model-error').innerText(),/不能超过/);
 await visit('product',5);await jump(2);assert.match(await page.locator('.model-values').innerText(),/-400.00 元/);await page.getByRole('spinbutton',{name:'支持时间（分钟／客户／月）'}).fill('20');assert.match(await page.locator('.explorer-output').innerText(),/1,000 名/);
 await visit('photo',2);await jump(2);await page.getByRole('spinbutton',{name:'快门分母（1／秒）'}).fill('250');await page.getByRole('spinbutton',{name:'ISO',exact:true}).fill('200');assert.match(await page.locator('.model-values').innerText(),/0.500 倍/);assert.match(await page.locator('.model-values').innerText(),/1.000 倍/);
 await visit('audio',2);await jump(2);assert.equal(await page.evaluate(()=>window.LearningExplorers.isPlaying()),false);await page.getByRole('button',{name:'试听折叠频率'}).click();await page.waitForFunction(()=>window.LearningExplorers.isPlaying());assert.match(await page.locator('.audio-status').innerText(),/2000Hz/);await page.getByRole('button',{name:'停止声音'}).click();assert.equal(await page.evaluate(()=>window.LearningExplorers.isPlaying()),false);
 await page.getByRole('button',{name:'试听原频率'}).click();await page.waitForFunction(()=>window.LearningExplorers.isPlaying());await page.getByRole('button',{name:'试听折叠频率'}).click();await page.waitForFunction(()=>document.querySelector('.audio-status').textContent.includes('折叠频率'));await page.waitForFunction(()=>!window.LearningExplorers.isPlaying(),null,{timeout:6000});assert.match(await page.locator('.audio-status').innerText(),/3秒后停止/);
 await page.getByRole('button',{name:'试听原频率'}).click();await page.waitForFunction(()=>window.LearningExplorers.isPlaying());await page.getByRole('spinbutton',{name:'原频率（Hz）'}).fill('7000');assert.equal(await page.evaluate(()=>window.LearningExplorers.isPlaying()),false);assert.match(await page.locator('.model-values').innerText(),/1,000 Hz/);
 await page.getByRole('button',{name:'试听折叠频率'}).click();await page.waitForFunction(()=>window.LearningExplorers.isPlaying());await page.locator('#unit-next').click();assert.equal(await page.evaluate(()=>window.LearningExplorers.isPlaying()),false);
 await jump(2);await page.getByRole('button',{name:'试听折叠频率'}).click();await page.waitForFunction(()=>window.LearningExplorers.isPlaying());await page.goto(base+'apps/self-learning/#/course/photo/02');await page.waitForFunction(()=>!document.querySelector('.loading'));assert.equal(await page.evaluate(()=>window.LearningExplorers.isPlaying()),false);
 // New records export/import alongside the legacy course records.
 await visit('hardware',7);await jump(7);await page.locator('#note').fill('新课程预算记录');await page.locator('#self-check').fill('需要同电压侧与实物测量');await page.locator('#done').check();
 await page.locator('.record-menu summary').click();const [newDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);const newBackup=JSON.parse(fs.readFileSync(await newDownload.path(),'utf8'));assert.equal(newBackup.lessons['hardware-07'].note,'新课程预算记录');assert.equal(newBackup.lessons['finance-04'].note,'库存与SBC，<img src=x onerror=alert(1)>');
 await page.evaluate(()=>localStorage.removeItem('pt-learning.v1'));await page.reload();await page.locator('[data-unit="0"]').waitFor();await page.locator('#import').setInputFiles({name:'nine-courses.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(newBackup))});await page.locator('[data-unit="7"]').waitFor();assert.equal(await page.locator('#note').inputValue(),'新课程预算记录');assert.equal(await page.locator('#done').isChecked(),true);
 await page.goto(base+'apps/self-learning/');await page.locator('.course-card').first().waitFor();await page.screenshot({path:output+'/self-learning-nine-home.png',fullPage:true});
 await visit('photo',2);await jump(2);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:output+'/self-learning-photo-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await visit('product',5);await jump(2);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:output+'/self-learning-product-mobile.png',fullPage:true});await page.setViewportSize({width:1440,height:1000});
 await page.goto(base+'apps/self-learning/#/references');await page.locator('#ref-results .ref').first().waitFor();assert.equal(await page.locator('#ref-results .ref').count(),sources.length);await page.locator('#ref-course').selectOption('systems');await page.locator('#ref-search').fill('Quake');await page.waitForFunction(()=>document.querySelectorAll('#ref-results .ref').length===1);
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});for(const route of ['#/','#/course/finance/04','#/course/systems/01','#/course/hardware/07','#/course/product/05','#/course/audio/02','#/course/photo/02','#/references']){await page.goto(base+'apps/self-learning/'+route);await page.waitForFunction(()=>!document.querySelector('.loading'));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+width+' '+route);}}
 await page.setViewportSize({width:1440,height:1000});await visit('finance',4);await jump(2);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:output+'/self-learning-tutorial-desktop.png',fullPage:true});
 await page.locator('button[data-mode="full"]').click();assert.equal(await page.locator('.learning-unit:visible').count(),11);
 await page.locator('[data-stage-jump="1"]').click();await page.screenshot({path:output+'/self-learning-textbook-example.png',fullPage:false});
 await page.locator('button[data-mode="guided"]').click();
 await jump(0);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:output+'/self-learning-case-start.png',fullPage:true});
 await page.locator('.case-start [data-case-step="1"]').click();await page.screenshot({path:output+'/self-learning-case-step.png',fullPage:true});
 await jump(7);await page.locator('.transfer-example summary').click();await page.screenshot({path:output+'/self-learning-transfer-example.png',fullPage:true});

 await page.setViewportSize({width:390,height:844});await visit('finance',4);await jump(0);assert.equal(await page.locator('.course-menu').evaluate(el=>el.open),false);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:output+'/self-learning-tutorial-mobile.png',fullPage:true});
 await page.locator('#show-terms').click();await page.locator('#close-terms').click();assert.equal(await page.evaluate(()=>document.activeElement.id),'show-terms');await page.locator('#theme').click();assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:output+'/self-learning-tutorial-dark.png',fullPage:true});await page.locator('#theme').click();
 await page.evaluate(()=>{window.print=()=>{window.printUnits=document.querySelectorAll('.learning-unit:not([hidden])').length;window.printAnswers=[...document.querySelectorAll('.learning-unit details')].every(d=>d.open);};});await page.locator('#print').click();assert.equal(await page.evaluate(()=>window.printUnits),11);assert.equal(await page.evaluate(()=>window.printAnswers),true);assert.equal(await page.locator('.learning-unit:visible').count(),1);
 await page.setViewportSize({width:1440,height:1000});await page.goto(base+'#/category/learning');await page.locator('#favoriteGrid [data-launch="self-learning"]').waitFor();await page.locator('#favoriteGrid [data-launch="self-learning"]').click();await page.waitForURL('**/apps/self-learning/');await page.locator('.course-card').first().waitFor();assert.equal(await page.locator('.course-card').count(),9);
 assert.deepEqual(errors,[]);console.log('PASS: 515 example-first lectures, default continuous edition and reading recovery, 120 guided learning flows and case threads, 120 transfer examples, 301 terms, ten interactive models and audio lifecycle, notes/self-check/reading position, old/new imports, responsive layouts, keyboard/modal, print, PT integration.');
})().then(async()=>{await browser?.close();server?.close();}).catch(async e=>{console.error(e);if(testPage)await testPage.screenshot({path:output+'/self-learning-failure.png',fullPage:false}).catch(()=>{});await browser?.close();server?.close();process.exitCode=1;});
