// Optional. From the repo root: node tests/browser.cjs
// With a local Ollama service: node tests/browser.cjs --local-ai qwen3.5:4b
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), net = require('node:net'), os = require('node:os');
const path = require('node:path'), assert = require('node:assert/strict');
const {once} = require('node:events');
const root = path.resolve(__dirname,'..');
const home = fs.mkdtempSync(path.join(os.tmpdir(),'planner-ui-'));
const model = process.argv[2] === '--local-ai' ? process.argv[3] : null;
let server, browser, origin, launcherUrl;
const issues = [];

async function start() {
  const probe = net.createServer();
  probe.listen(0,'127.0.0.1');
  await once(probe,'listening');
  const {port}=probe.address();
  await new Promise(resolve=>probe.close(resolve));
  origin = 'http://127.0.0.1:' + port;
  server = spawn(process.platform==='win32'?'python':'python3',
    ['-B','start.py','--port',String(port),'--no-open',...(model?['--local-ai',model]:[])],
    {cwd:root,env:{...process.env,HOME:home,USERPROFILE:home,PYTHONIOENCODING:'utf-8'}});
  server.stderr.on('data', b=>issues.push(b.toString().slice(0,250)));
  const [line]=await Promise.race([once(server.stdout,'data'),once(server,'exit')]);
  assert(line?.toString().includes(origin) && line.toString().includes(home),'test launcher did not own its port');
  launcherUrl=line.toString().match(/http:\/\/127\.0\.0\.1:\d+\/[^\s]*/)[0];
  assert.equal(new URL(launcherUrl).origin,origin);
  browser=await chromium.launch();
}

async function open(width,height) {
  const page = await browser.newPage({viewport:{width,height}, locale:'zh-CN'});
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>issues.push(e.message));
  page.on('request',request=>{
    if (!request.url().startsWith(origin+'/')) issues.push('unexpected request outside test origin');
  });
  // Do not access the operating system clipboard or persistent user storage.
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.testCopy=text;}}});
  });
  await page.goto(width===390 ? launcherUrl : origin);
  await page.locator('#intro footer button').first().click();
  await page.waitForFunction(()=>document.getElementById('syncStatus').textContent.includes('电脑备份已就绪'));
  return page;
}

const snapshot = p=>p.evaluate(()=>JSON.stringify(STORE.getAllDaily()));
const click = (p,id)=>p.locator(id).click();
const query = async (p,text)=>{
  await p.fill('#histQuery',text);
  await p.press('#histQuery','Enter');
};
async function checkLayout(p) {
  const overflow=await p.evaluate(()=>[...document.querySelectorAll('#historyPanel, #historyPanel *')]
    .filter(n=>n.offsetWidth&&n.clientWidth+2<n.scrollWidth&&!['INPUT','TEXTAREA'].includes(n.tagName))
    .map(n=>n.id||n.className));
  assert.deepEqual(overflow,[]);
}

async function sample(p, live) {
  const original=await snapshot(p);
  await click(p,'.history-launch');
  await click(p,'#histDemo');
  assert.equal(await p.locator('#histRows li').count(),3);
  assert.equal(await p.locator('#histGenerate').isVisible(),!!model);
  await checkLayout(p);
  await click(p,'#histRows li:first-child input');
  await click(p,'#histCopy');
  const copy = await p.evaluate(()=>window.testCopy);
  assert(!copy.includes('场地的开放日期') && copy.includes('印刷店') && copy.includes('虚构'));
  await click(p,'#histRows li:first-child input');
  if (live) {
    const req = p.waitForRequest(r=>r.url()===origin+'/api/history/suggest');
    await click(p,'#histGenerate');
    const {sources}=(await req).postDataJSON();
    assert.equal(sources.length,3);
    await p.waitForFunction(()=>!document.getElementById('histGenerate').disabled,undefined,{timeout:105000});
    const quote=await p.locator('.hist-cites button').first().textContent({timeout:2000}).catch(()=>null);
    assert(quote && sources.some(s=>quote.includes(s.text)&&quote.startsWith(s.id)),await p.locator('#histNotice').textContent());
    console.log('Live, verified source',quote,await p.locator('#histAnswer p').textContent());
    await checkLayout(p);
    await click(p,'.hist-cites button');
    assert(await p.evaluate(()=>document.activeElement.matches('#histRows input')));
  }
  await p.selectOption('#histState','open');
  assert.equal(await p.locator('#histRows li').count(),1);
  assert(await p.locator('#histAnswer').isHidden());
  await click(p,'#histDemo');
  await query(p,'展览');
  assert.equal(await p.locator('#histRows li').count(),0);
  assert(await p.locator('#histActions').isHidden());
  await p.keyboard.press('Escape');
  assert(await p.locator('#historyPanel').isHidden());
  assert.equal(await snapshot(p),original);
}

async function realRecords(p) {
  await p.evaluate(()=>{
    const tasks=Array.from({length:9},(_,i)=>({text:'整理海报资料 '+i,id:'fixture'+i,completed:false,order:i}));
    tasks[3].text='整理海报资料 <span id="untrusted-example">文字</span>';
    const yesterday=TaskCarryover.offsetDate(TaskTime.planDay(),-1);
    STORE.setDaily(yesterday,{tasks,notes:'私人日反思',review:{dimensions:{},notes:'私人回顾'}});
    Tasks.render();
  });
  const before=await snapshot(p);
  await p.fill('#newTaskInput','暂存的新任务');
  await click(p,'.history-launch');
  await query(p,'untrusted');
  assert.equal(await p.locator('#histRows li').count(),1);
  assert.equal(await p.locator('#untrusted-example').count(),0);
  assert.match(await p.locator('#histRows li').textContent(),/untrusted-example/);
  await click(p,'#histCopy');
  assert((await p.evaluate(()=>window.testCopy)).includes('untrusted-example'));
  await query(p,'海报');
  assert.equal(await p.locator('#histRows li').count(),8);
  await click(p,'#histHit4 input');
  await click(p,'#histHit5 input');
  assert(await p.locator('#histHit6 input').isDisabled());
  await click(p,'#histCopy');
  const result=await p.evaluate(()=>window.testCopy);
  assert(!result.includes('私人')&&!result.includes('fixture')&&!result.includes('资料 8'));
  assert.equal((result.match(/\"id\": \"H/g)||[]).length,5);
  await click(p,'#histHit1 .hist-view');
  assert.match(await p.locator('#histNotice').textContent(),/新任务/);
  await click(p,'#histClose');
  assert.equal(await p.inputValue('#newTaskInput'),'暂存的新任务');
  await p.fill('#newTaskInput','');
  await click(p,'.history-launch');
  await query(p,'海报');
  await click(p,'#histHit2 .hist-view');
  assert(await p.locator('#historyPanel').isHidden());
  assert.equal(await p.locator('.pp-row.hist-target').count(),1);
  assert.equal(await snapshot(p),before);
  await click(p,'.history-launch');
  await query(p,'海报');
  await p.evaluate(()=>{
    const r=STORE.getDaily(Tasks._date);
    r.tasks[0].text='最新修订';
    STORE.setDaily(Tasks._date,r);
  });
  await click(p,'#histCopy');
  assert.match(await p.locator('#histMeta').textContent(),/记录已变化/);
  assert(await p.locator('#histActions').isHidden());
  await click(p,'#histClose');
}

async function checkUpgrade(p) {
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const state=await p.evaluate(async()=>{
    const version=url=>new URL(url,location.href).searchParams.get('v');
    const worker=navigator.serviceWorker.controller.scriptURL;
    const scripts=['assistant.js','plan-sync.js','welcome.js'].map(name=>
      Array.from(document.scripts).find(el=>new URL(el.src || location.href).pathname==='/'+name).src);
    const cache=await caches.open('open-plan-shell-'+version(worker));
    const shell=await cache.match('./index.html');
    return {
      versions:[worker,...scripts].map(version),
      assets:await Promise.all(scripts.map(async src=>!!await cache.match(src))),
      panel:(await shell.text()).includes('history-panel.js'),
      live:typeof PlanSync.historyModel
    };
  });
  const revision=new URL(launcherUrl).searchParams.get('v');
  assert(revision,'the launcher must bypass a previously cached entry page');
  assert.deepEqual(state.versions,Array(4).fill(revision));
  assert(state.assets.every(Boolean) && state.panel && state.live==='function');
  for(const [path,policy] of [['/','no-cache'],['/plan-sync.js','no-cache'],['/service-worker.js','no-store']]) {
    const reply=await p.request.get(origin+path);
    assert.equal(reply.status(),200);
    assert.equal(reply.headers()['cache-control'],policy);
    await reply.dispose();
  }
}

async function offline(p) {
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await p.context().setOffline(true);
  await p.reload({waitUntil:'domcontentloaded'});
  await click(p,'.history-launch');
  await query(p,'海报');
  assert.equal(await p.locator('#histRows li').count(),8);
  assert.equal(await p.locator('#histGenerate').isVisible(),false);
  await p.context().setOffline(false);
}

(async()=>{
  await start();
  for (const [width,height] of [[1280,900],[390,844],[320,610],[690,380]]) {
    const p=await open(width,height);
    await sample(p,model && width===390);
    if (width===390) { await checkUpgrade(p); await realRecords(p); await offline(p); }
    await p.close();
    console.log('Passed',width,height);
  }
  assert.deepEqual(issues,[]);
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
  await browser?.close();
  if (server && server.exitCode===null && server.signalCode===null) {
    const stopped=once(server,'exit');
    server.kill();
    await stopped;
  }
  fs.rmSync(home,{recursive:true,force:true});
});
