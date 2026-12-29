"""Serve repo root locally on port 4173. All upstream calls intercepted."""
from playwright.sync_api import sync_playwright
import time,os
now=int(time.time()*1000)
rows=[]
for i in range(1,10):
 for n in range(13 if i==9 else 4):
  rows.append(dict(section=i,source='RSS Orbit' if i!=5 else 'Trends24',title=['半导体行业观察与公司公告汇总','开源工具更新与新功能介绍','模型评测中的证据与局限','近期值得关注的开发者社区讨论'][n%4]+f' · {i}.{n}',summary='用于布局与交互验收的离线示例，检查长标题、中文段落与来源显示。',url=f'https://example.org/{i}/{n}',time=now-10000,**({'topic':n} if i==9 else {}),**({'region':'美国','rank':n+1} if i==5 else {})))
packet=dict(version=1,asOf=now,history=['2026-12-28'],names={'orbit':'RSS Orbit'},parts=[dict(id='orbit',checked=now,good=now,items=rows,state='正常',count=len(rows))],used=1,calls=0,model='Gemini')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get("CHROMIUM","/usr/bin/chromium"),args=['--no-sandbox'])
 for width in [1320,768,390,350]:
  t=b.new_page(viewport={'width':width,'height':850})
  errors=[]
  t.on('pageerror',lambda e:errors.append(str(e)))
  t.route('https://**/*',lambda r:r.fulfill(json=packet if 'super-daily' in r.request.url else {},headers={'access-control-allow-origin':'*'}))
  t.route('**/data/events.json',lambda r:r.fulfill(json={'events':[]}))
  t.goto('http://127.0.0.1:4173/apps/super-daily/')
  t.wait_for_selector('article')
  assert t.locator('.block').count()==11
  assert t.locator('[data-topic]').count()==14
  assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
  if width in [1320,390]:t.screenshot(path='/tmp/daily-'+str(width)+'.png')
  t.locator('.star').first.click()
  t.locator('#saved').click()
  assert t.locator('.story').count()==1
  t.locator('[data-nav="9"]').click()
  for n in range(13):
   t.locator('[data-topic="'+str(n)+'"]').click()
   assert t.locator('.story').count()==1
  t.locator('#audit').click()
  with t.expect_download() as file:t.locator('[data-export="md"]').click()
  assert file.value.suggested_filename.endswith('.md')
  t.locator('#close').click()
  t.locator('[data-nav="0"]').click()
  t.locator('#query').fill('zzzzz')
  assert not t.locator('.story').count()
  assert not errors,errors
  print('PASS',width)
  t.close()
 t=b.new_page()
 def respond(r):
  obj={'version':1,'parts':[],'names':{},'asOf':now,'history':[]}
  if 'deal-radar' in r.request.url:
   obj={'lastUpdatedAt':now,'deals':[dict(title='Numeric timestamp',sourceName='Deal feed',url='https://example.org/numeric',publishedAt=now-90000,expiresAt=now+50000),dict(title='Expired offer',sourceName='Deal feed',url='https://example.org/stale',publishedAt=now-90000,expiresAt=now-50000)]}
  elif 'hot-topics' in r.request.url:obj={'items':[]}
  r.fulfill(json=obj,headers={'access-control-allow-origin':'*'})
 t.route('https://**/*',respond)
 t.route('**/data/events.json',lambda r:r.fulfill(json={'events':[]}))
 t.goto('http://127.0.0.1:4173/apps/super-daily/')
 t.get_by_text('Numeric timestamp',exact=False).wait_for(timeout=4500)
 assert not t.get_by_text('Expired offer',exact=False).count()
 print('PASS · cold start, numeric Deal Radar dates, expired offer excluded')
 b.close()
