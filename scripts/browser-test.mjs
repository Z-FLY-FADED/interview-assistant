import { _electron as electron, chromium } from 'playwright';
import {createServer} from 'node:http';
import {strict as assert} from 'node:assert';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {mkdir,readFile,writeFile,copyFile,unlink} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import initSqlJs from 'sql.js';
import { resolvePackagedExecutable } from './packaged-executable.mjs';

// Genuine headful Edge -> unmodified desktopCapturer -> local OCR -> app UI.
// Only the optional --live mode reads an encrypted credential copy; no assessment tabs.
const live=process.argv.includes('--live');
const version = JSON.parse(await readFile('package.json', 'utf8')).version;
const output = resolve(process.env.COPILOT_BROWSER_OUTPUT || `output/qa-v${version.replaceAll('.', '')}/browser`, live ? 'live' : 'local');
await mkdir(output, { recursive: true });
const isolated=resolve('.test-data',`browser-${live?'live':'local'}-${Date.now()}`);await mkdir(isolated,{recursive:true});
const results=[],timings={},report={date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),live,buildKind:process.env.COPILOT_TEST_SOURCE==='1'?'source':'packaged',results,timings,nativeCapture:true,injectedCapture:false,assessmentPagesAccessed:false};
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Copilot Browser QA</title>
<style>*{box-sizing:border-box}body{margin:0;background:#ddd;font-family:'Microsoft YaHei',sans-serif;color:#111}header{height:90px;padding:18px 40px;display:flex;justify-content:space-between}#card{margin:10px 40px;width:1100px;height:640px;border:5px solid #ff00ff;background:white;padding:28px;font-size:36px;line-height:1.7}h1{font-size:34px;margin:0 0 14px}p{margin:7px 0}.choices{display:grid;grid-template-columns:1fr 1fr;gap:12px}svg{display:block;margin-top:18px}nav{margin:20px 40px}button{font-size:21px;padding:10px 28px;margin-right:16px}</style>
<header><span>本地浏览器练习页 · 模拟题</span><span id="clock">剩余 120 秒</span></header><main id="card"></main>
<nav><button id="prev">上一题</button><button id="next">下一题</button><button id="swap">只更换配图</button><button id="finish">结束练习</button></nav>
<script>let index=0,swapped=false,t=120;const questions=[
'<h1>第1题</h1><p>单选题：2 + 3 = ?</p><div class="choices"><p>A. 4</p><p>B. 5</p><p>C. 6</p><p>D. 7</p></div>',
'<h1>第2题</h1><p>单选题：3 + 4 = ?</p><div class="choices"><p>A. 5</p><p>B. 6</p><p>C. 7</p><p>D. 8</p></div>'];
function render(){document.getElementById('card').innerHTML=index<2?questions[index]:'<h1>第3题</h1><p>请根据下图，从左到右依次说出三个图形的颜色与形状？</p><svg width="960" height="260"><circle cx="145" cy="130" r="80" fill="'+(swapped?'#004be0':'#e00000')+'"/><rect x="380" y="50" width="160" height="160" fill="'+(swapped?'#e00000':'#004be0')+'"/><path d="M800 40L705 215H895Z" fill="#009b27"/></svg>';}
document.getElementById('next').onclick=()=>{index=Math.min(2,index+1);render()};document.getElementById('prev').onclick=()=>{index=Math.max(0,index-1);render()};document.getElementById('swap').onclick=()=>{swapped=!swapped;render()};document.getElementById('finish').onclick=()=>{document.getElementById('card').innerHTML='<h1>考试已结束</h1>'};setInterval(()=>document.getElementById('clock').textContent='剩余 '+(--t)+' 秒',1000);render();</script></html>`;
const server=createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('content-type','text/html;charset=utf-8');res.end(html);return;}
 if(req.url==='/v1/models'){res.setHeader('content-type','application/json');res.end(JSON.stringify({data:[{id:'browser-local-qa'}]}));return;}
 if(req.url!=='/v1/chat/completions'){res.writeHead(404);res.end();return;}
 let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{const body=JSON.parse(raw),last=body.messages.at(-1),text=Array.isArray(last.content)?last.content[0].text:last.content,image=Array.isArray(last.content)?last.content[1]?.image_url?.url:undefined;
 const answer=image?'红色圆形、蓝色正方形、绿色三角形':/3\s*\+\s*4/.test(text)?'C. 7':'B. 5';
 res.writeHead(200,{'content-type':'text/event-stream'});res.end('data: '+JSON.stringify({choices:[{delta:{content:answer},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');});
});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const localURL=`http://127.0.0.1:${server.address().port}`;
const SQL=await initSqlJs({locateFile:()=>resolve('node_modules/sql.js/dist/sql-wasm.wasm')});
let preferences={apiBaseUrl:localURL+'/v1',model:'browser-local-qa',apiProtocol:'chat'};
if(live){const formal=join(process.env.APPDATA,'Interview Copilot');const original=new SQL.Database(await readFile(join(formal,'copilot.sqlite')));const saved=JSON.parse(original.exec("SELECT value FROM settings WHERE key='preferences'")[0].values[0][0]);original.close();
 if(!saved.cloudEnabled||!saved.visionEnabled||saved.model!=='deepseek-v4.1-flash-1017')throw new Error('Live text and vision configuration must already be verified');
 preferences=saved;for(const name of ['api-key.enc','Local State'])await copyFile(join(formal,name),join(isolated,name));}
Object.assign(preferences,{mode:'practice',answerStyle:'仅答案',overlay:false,compact:false,alwaysOnTop:false,clickThrough:false,startInBackground:false,showTaskbarIcon:true,showTrayIcon:true,closeToTray:false,captureProtection:false,cloudEnabled:true,visionEnabled:true,autoDetect:true,saveHistory:false,shortcut:'Control+Alt+Shift+F11'});
const db=new SQL.Database();db.run('CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)');db.run("INSERT INTO settings VALUES('preferences',?)",[JSON.stringify(preferences)]);await writeFile(join(isolated,'copilot.sqlite'),db.export());db.close();
let app,browser,page,web;
const check=async(name,task)=>{await task();results.push({name,status:'passed'});console.log('PASS',name);};
async function hasQuestionMarker(source) {
  if (!source?.thumbnail || source.thumbnail.length <= 100) return false;
  const image = await loadImage(Buffer.from(source.thumbnail.split(',')[1], 'base64'));
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, image.width, image.height).data;
  let matches = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] > 200 && pixels[i + 1] < 70 && pixels[i + 2] > 200) matches++;
  }
  return matches > 20;
}
async function saveShot(target, name) {
  await target.screenshot({path: join(output, name), timeout: 5000}).catch(() => {
    (report.unavailableScreenshots ??= []).push(name);
  });
}
const answerValue=()=>page.getByLabel('回答内容（可编辑）',{exact:true}).inputValue().catch(()=>'');
async function waitAnswer(pattern){await page.waitForFunction(pattern=>{const answer=document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value||'';const done=[...document.querySelectorAll('.status-strip span')].some(n=>/已完成|本地缓存/.test(n.textContent));return done&&new RegExp(pattern,'s').test(answer);},pattern,{timeout:60000});return answerValue();}
async function network(){return app.evaluate(()=>globalThis.browserNetwork);}
try{
 browser=await chromium.launch({channel:'msedge',headless:false,args:['--window-position=20,20','--window-size=1280,1000','--force-device-scale-factor=1']});
 const context=await browser.newContext({viewport:{width:1250,height:850},deviceScaleFactor:1});web=await context.newPage();await web.goto(localURL);await web.locator('#card').waitFor();
 report.browserVersion=browser.version();await saveShot(web,'browser-question-1.png');
 const env={...process.env,COPILOT_DATA_DIR:isolated};delete env.ELECTRON_RUN_AS_NODE;
 app=await electron.launch({executablePath:process.env.COPILOT_TEST_SOURCE==='1'?undefined:resolvePackagedExecutable(),args:process.env.COPILOT_TEST_SOURCE==='1'?['.']:[],env});page=await app.firstWindow();page.setDefaultTimeout(45000);await page.getByLabel('当前问题',{exact:true}).waitFor();
 await app.evaluate(({BrowserWindow,net,screen})=>{const main=BrowserWindow.getAllWindows()[0],area=screen.getPrimaryDisplay().workArea;main.setBounds({x:area.x+Math.max(0,area.width-980),y:area.y+80,width:960,height:900});globalThis.browserNetwork=[];const fetch=net.fetch.bind(net);net.fetch=(url,init)=>{if(String(url).includes('/chat/completions')){const body=JSON.parse(init.body),last=body.messages.at(-1),image=Array.isArray(last.content)?last.content[1]?.image_url?.url:undefined;globalThis.browserNetwork.push({at:Date.now(),hasImage:Boolean(image),imageChars:image?.length||0,contextMessages:body.messages.length});}return fetch(url,init);};});
 report.appVersion=(await page.evaluate(()=>window.copilot.call('snapshot'))).version;assert.equal(report.appVersion,version);
 if(!live){await page.getByRole('button',{name:'设置',exact:true}).evaluate(b=>b.click());await page.getByLabel('API URL',{exact:true}).fill(localURL+'/v1');await page.getByRole('button',{name:'保存并连接',exact:true}).click();await page.getByRole('status').filter({hasText:'已连接模型列表'}).waitFor();await page.evaluate(()=>window.copilot.call('settings',{visionEnabled:true}));await page.reload();await page.getByRole('button',{name:'辅助工作台',exact:true}).evaluate(b=>b.click());}
 await check('real Edge question is captured through native desktopCapturer and cropped via the app UI',async()=>{
  await web.bringToFront();await page.getByRole('button',{name:'选择屏幕',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'选择捕获来源'});await dialog.waitFor();
  const sources = await page.evaluate(() => window.copilot.call('sources'));
  const edgeWindow = sources.find(source => source.name.includes('Copilot Browser QA'));
  report.browserWindowPreviewAvailable = await hasQuestionMarker(edgeWindow);
  let selected = !process.argv.includes('--screen') && report.browserWindowPreviewAvailable ? edgeWindow : undefined;
  if (!selected) {
    for (const source of sources.filter(source => source.id.startsWith('screen:'))) {
      if (await hasQuestionMarker(source)) { selected = source; break; }
    }
  }
  assert.ok(selected, 'No native capture preview showed the controlled Edge card');
  report.captureMode = selected.id.startsWith('screen:') ? 'screen-region' : 'edge-window-region';
  await dialog.getByRole('button').filter({hasText:selected.name}).click();
  const cropDialog=page.getByRole('dialog',{name:'设置题目区域'});await cropDialog.waitFor();
  const data=await cropDialog.getByAltText('题目截图').getAttribute('src');
  const bitmap=await loadImage(Buffer.from(data.split(',')[1],'base64')),canvas=createCanvas(bitmap.width,bitmap.height),ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);const pixels=ctx.getImageData(0,0,bitmap.width,bitmap.height).data;
  let left=bitmap.width,top=bitmap.height,right=0,bottom=0,count=0;for(let y=0;y<bitmap.height;y++)for(let x=0;x<bitmap.width;x++){const i=(y*bitmap.width+x)*4;if(pixels[i]>220&&pixels[i+1]<45&&pixels[i+2]>220){count++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}}
  assert.ok(count>1000,'Native capture did not show the controlled Edge question card');assert.ok(right-left>500&&bottom-top>300,'Incomplete browser capture');
  const proof=createCanvas(right-left+1,bottom-top+1);proof.getContext('2d').drawImage(bitmap,left,top,right-left+1,bottom-top+1,0,0,right-left+1,bottom-top+1);await writeFile(join(output,'native-browser-question-crop.png'),proof.toBuffer('image/png'));
  const box=await page.locator('.crop-surface').boundingBox();await page.mouse.move(box.x+(left+9)/bitmap.width*box.width,box.y+(top+9)/bitmap.height*box.height);await page.mouse.down();await page.mouse.move(box.x+(right-9)/bitmap.width*box.width,box.y+(bottom-9)/bitmap.height*box.height,{steps:8});await page.mouse.up();await cropDialog.getByRole('button',{name:'使用选区',exact:true}).click();
  report.capture={sourceId:selected.id,width:bitmap.width,height:bitmap.height,card:{left,top,right,bottom},markerPixels:count};
 });
 await check('browser question 1 is locally recognized and answered once despite a changing external timer',async()=>{
  await web.bringToFront();const started=Date.now();await page.getByText('连续识别',{exact:true}).click();report.firstAnswer=await waitAnswer('B[.、：\\s]*5|B.*5');timings.firstAnswerMs=Date.now()-started;
  const q=await page.getByLabel('当前问题',{exact:true}).inputValue();assert.match(q,/2\s*\+\s*3/);assert.match(q,/A[.、\s]*4/);assert.match(q,/D[.、\s]*7/);
  const count=(await network()).length;await page.waitForTimeout(3500);assert.equal((await network()).length,count);assert.equal(count,1);await saveShot(page,'app-answer-1.png');
 });
 await check('clicking next in Edge clears the previous answer and produces the new question answer',async()=>{
  await web.bringToFront();const started=Date.now();await web.getByRole('button',{name:'下一题',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('textarea[aria-label="回答内容（可编辑）"]'));timings.nextQuestionClearMs=Date.now()-started;
  report.secondAnswer=await waitAnswer('C[.、：\\s]*7|C.*7');timings.nextQuestionAnswerMs=Date.now()-started;assert.match(await page.getByLabel('当前问题',{exact:true}).inputValue(),/3\s*\+\s*4/);assert.equal((await network()).length,2);await saveShot(page,'app-answer-2.png');
  await saveShot(web,'browser-question-2.png');
  const {left,top,right,bottom}=report.capture.card;const nextFrame=await page.evaluate(args=>window.copilot.call('capture',args),{id:report.capture.sourceId,crop:{x:left+9,y:top+9,width:right-left-18,height:bottom-top-18}});await writeFile(join(output,'native-browser-question-2.png'),Buffer.from(nextFrame.image.split(',')[1],'base64'));
 });
 await check('a figure question without image permission waits instead of guessing',async()=>{
  await web.bringToFront();const started=Date.now();await web.getByRole('button',{name:'下一题',exact:true}).click();await page.getByRole('alert').filter({hasText:'本题依赖图示'}).waitFor();timings.figureQuestionWaitMs=Date.now()-started;assert.equal(await answerValue(),'');assert.equal((await network()).length,2);await saveShot(web,'browser-figure.png');
 });
 await check('explicit automatic image permission sends the real browser crop and renders its answer',async()=>{
  const started=Date.now();await page.getByLabel('本轮自动回答附上选区截图').check();report.imageAnswer=await waitAnswer('红.*圆.*蓝.*(?:方|矩形).*绿.*三角');timings.imageAnswerMs=Date.now()-started;
  const calls=await network();assert.equal(calls.length,3);assert.equal(calls.at(-1).hasImage,true);assert.ok(calls.at(-1).imageChars>5000);await saveShot(page,'app-image-answer.png');
 });
 await check('changing only the browser diagram clears the old answer and requests the changed picture',async()=>{
  await web.bringToFront();const started=Date.now();await web.getByRole('button',{name:'只更换配图',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('textarea[aria-label="回答内容（可编辑）"]'));timings.imageChangeClearMs=Date.now()-started;
  report.changedImageAnswer=await waitAnswer(live?'蓝.*圆.*红.*(?:方|矩形).*绿.*三角':'红.*圆.*蓝.*(?:方|矩形).*绿.*三角');timings.imageChangeAnswerMs=Date.now()-started;assert.equal((await network()).length,4);await saveShot(page,'app-changed-image-answer.png');
 });
 await check('browser completion page stops capture and further API requests',async()=>{
  await web.bringToFront();await web.getByRole('button',{name:'结束练习',exact:true}).click();await page.getByText('屏幕：页面显示已结束 · 已停止采集',{exact:true}).waitFor();assert.equal(await page.getByLabel('本轮自动回答附上选区截图').isChecked(),false);await page.waitForTimeout(2500);assert.equal((await network()).length,4);
 });
 report.network=await network();assert.ok(report.network.every(c=>c.contextMessages===2));await saveShot(page,'finished.png');
}catch(error){results.push({name:'browser workflow',status:'failed',error:error.stack});if(page)await saveShot(page,'failure.png');console.error(error.stack);process.exitCode=1;}
finally{if(app){report.network=await network().catch(()=>[]);await app.close().catch(()=>{});}await browser?.close().catch(()=>{});await new Promise(r=>server.close(r));for(const name of ['api-key.enc','Local State'])await unlink(join(isolated,name)).catch(()=>{});report.credentialCopyRemoved=['api-key.enc','Local State'].every(name=>!existsSync(join(isolated,name)));report.note=live?'Four fixed synthetic-browser questions at the configured provider; no real assessment content. Native Edge capture, no injected bitmaps.':'Controlled local model responses only; native Edge capture and genuine local OCR. No paid provider requests, no injected bitmaps.';await writeFile(join(output,'results.json'),JSON.stringify(report,null,2));console.log('REPORT',join(output,'results.json'));}
