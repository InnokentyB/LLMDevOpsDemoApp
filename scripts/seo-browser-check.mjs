// Hosted CI browser acceptance. Chrome's sandbox stays enabled. No packages.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const base=process.env.SEO_BASE_URL||'http://127.0.0.1:18131';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.env.SEO_ARTIFACTS||'seo-browser-evidence');
await fs.mkdir(output,{recursive:true});
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'vh-seo-chrome-'));
const chrome=spawn(process.env.CHROME_BIN||'google-chrome',['--headless','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-dev-shm-usage','--remote-debugging-port=0',`--user-data-dir=${profile}`],{stdio:['ignore','ignore','pipe']});
let chromeLog='';chrome.stderr.on('data',d=>{chromeLog=(chromeLog+d).slice(-16000);});
const server=process.env.SEO_BASE_URL ? null : spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,PORT:'18131'},stdio:['ignore','ignore','inherit']});
let socket;let next=0;const waiting=new Map();const events=new Map();let receiptAttempts=0;const receiptInputs=[];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,label)=>{for(let i=0;i<200;i++){try{const v=await fn();if(v)return v;}catch{}await delay(100);}throw new Error('Timed out: '+label);};
const report={checkedAt:new Date().toISOString(),sandbox:'Chrome default, no --no-sandbox flag',rows:[],form:null};
try{
 const portData=await until(async()=>await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8'),'sandboxed Chrome start');
 const [port,wsPath]=portData.trim().split('\n');
 socket=new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 socket.addEventListener('message',e=>{const m=JSON.parse(String(e.data));if(m.id){const p=waiting.get(m.id);if(p){waiting.delete(m.id);clearTimeout(p.timer);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result);}}else{for(const fn of events.get(m.method)||[])fn(m);}});
 function call(method,params={},sessionId){const id=++next;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{waiting.delete(id);reject(new Error('CDP timeout '+method));},15000);waiting.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});}
 report.browser=await call('Browser.getVersion');
 const context=await call('Target.createBrowserContext');
 const target=await call('Target.createTarget',{url:'about:blank',browserContextId:context.browserContextId});
 const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 const c=(method,params={})=>call(method,params,sessionId);
 const evaluate=async(expression)=>{const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 await c('Page.enable');
 await c('Fetch.enable',{patterns:[{urlPattern:'*api/early-access*',requestStage:'Request'}]});
 const fetchErrors=[];
 events.set('Fetch.requestPaused',[m=>{if(m.sessionId!==sessionId)return;void(async()=>{try{
  if(m.params.request.method==='OPTIONS'){await c('Fetch.fulfillRequest',{requestId:m.params.requestId,responseCode:204,responseHeaders:[{name:'access-control-allow-origin',value:new URL(base).origin},{name:'access-control-allow-methods',value:'POST, OPTIONS'},{name:'access-control-allow-headers',value:'content-type'}]});return;}
  receiptAttempts++;const body=JSON.parse(m.params.request.postData);assert.equal(body.consent,true);assert.equal(body.email,'seo-synthetic@example.invalid');receiptInputs.push(body);const good=receiptAttempts>1;await c('Fetch.fulfillRequest',{requestId:m.params.requestId,responseCode:good?201:503,responseHeaders:[{name:'content-type',value:'application/json'},{name:'access-control-allow-origin',value:new URL(base).origin}],body:Buffer.from(JSON.stringify(good?{ok:true,receipt:'synthetic-ui-only'}:{ok:false,error:'unavailable'})).toString('base64')});}catch(e){fetchErrors.push(e.message);}})();}]);
 for(const width of [390,1440]){
  await c('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
  for(const pathname of ['/','/articles','/articles/css-caret-color','/deploy-from-github','/mcp-hosting','/examples']){
   await c('Page.navigate',{url:base+pathname});
   await until(()=>evaluate('document.readyState === "complete" && document.fonts.status === "loaded"'),'page '+pathname);
   const row=await evaluate(`(()=>({path:location.pathname,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,h1:document.querySelector('h1')?.textContent,canonical:[...document.querySelectorAll('link[rel=canonical]')].map(x=>x.href),links:[...document.querySelectorAll('a[href]')].map(x=>x.getAttribute('href'))}))()`);
   assert.equal(row.path,pathname);assert.ok(row.h1);assert.equal(row.canonical.length,1);assert.ok(row.scrollWidth<=width+1,pathname+' horizontal overflow '+row.scrollWidth);
   report.rows.push(row);
   const png=await c('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(output,`${width}-${pathname.replaceAll('/','-')||'home'}.png`),Buffer.from(png.data,'base64'));
  }
 }
 await c('Page.navigate',{url:base+'/articles'});await until(()=>evaluate('document.readyState==="complete"'),'catalog');
 await evaluate(`document.querySelector('a[href="/articles/css-caret-color"]').click()`);await until(()=>evaluate('location.pathname==="/articles/css-caret-color" && document.readyState==="complete"'),'catalog article');
 await evaluate(`document.querySelector('a[href$="#early-access"]').click()`);await until(()=>evaluate('location.hash==="#early-access" && !!document.querySelector("#early-access-form")'),'article beta form');
 assert.equal(await evaluate('new URL(location.href).searchParams.get("from_page")'),'/articles/css-caret-color');
 assert.equal(await evaluate('document.querySelector("#request-source").hidden'),false);
 const click=async selector=>{const pos=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);await c('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...pos});await c('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...pos});};
 for(const [selector,value] of [['#request-name','SEO synthetic'],['#request-email','seo-synthetic@example.invalid'],['#request-message','Synthetic intercepted browser check; no CRM request']]){await click(selector);await c('Input.insertText',{text:value});}
 await click('button[type=submit]');await delay(500);assert.equal(receiptAttempts,0,'unchecked consent must block submission');
 await click('input[name=consent]');await click('button[type=submit]');await until(()=>evaluate('document.querySelector("#request-status").dataset.state==="error"'),'failed receipt error');assert.equal(await evaluate('document.querySelector("#early-access-form").hidden'),false);
 await click('button[type=submit]');await until(()=>evaluate('document.querySelector("#request-status").dataset.state==="success"'),'confirmed synthetic receipt');assert.equal(receiptAttempts,2);assert.equal(receiptInputs[0].submissionId,receiptInputs[1].submissionId);assert.deepEqual(fetchErrors,[]);
 assert.match(await evaluate('document.querySelector("#request-status").textContent'),/регистрация ещё не создана/);
 assert.ok(receiptInputs.every(x=>x.message.endsWith('Страница обращения: /articles/css-caret-color')));
 report.form={catalogToArticleToBeta:true,entryPathPreserved:true,consentBlocks:true,errorPreservesForm:true,retrySameSubmission:true,syntheticReceiptOnly:true,realCrmDelivery:false,activationVerified:false};
 report.status='PASS';await call('Target.disposeBrowserContext',{browserContextId:context.browserContextId});
}catch(e){report.status='FAIL';report.error=e.message;report.chromeLog=chromeLog;process.exitCode=1;}
finally{await fs.writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,rows:report.rows.length,form:report.form,error:report.error}));socket?.close();chrome.kill('SIGTERM');server?.kill('SIGTERM');await delay(300);await fs.rm(profile,{recursive:true,force:true});}
