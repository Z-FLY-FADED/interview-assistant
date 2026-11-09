import { _electron as electron } from 'playwright';
import { createServer } from 'node:http';
import { strict as assert } from 'node:assert';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
GlobalFonts.registerFromPath('C:/Windows/Fonts/msyh.ttc','FlowQA');
const version=JSON.parse(await readFile('package.json','utf8')).version;
const output=resolve(`output/qa-v${version.replaceAll('.', '')}`); await mkdir(output,{recursive:true});
const results=[], posts=[], timings={};
let rejectModel=false;
const server=createServer((req,res)=>{
  if(req.url==='/v1/models'){res.setHeader('content-type','application/json');res.end(JSON.stringify({data:[{id:'qa-flow',status:'online'},{id:'old',status:'offline'}]}));return;}
  if(req.url!=='/v1/chat/completions'){res.writeHead(404);res.end('{}');return;}
  let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
    const body=JSON.parse(raw),last=body.messages.at(-1),text=Array.isArray(last.content)?last.content[0].text:last.content;
    const image=Array.isArray(last.content)?last.content[1]?.image_url?.url:undefined;
    posts.push({text,image,messages:body.messages});
    if(rejectModel){res.writeHead(400,{'content-type':'application/json'});res.end(JSON.stringify({error:{code:401006,message:'service does not match model'}}));return;}
    res.writeHead(200,{'content-type':'text/event-stream'});
    const send=(content,finish=false)=>res.write('data: '+JSON.stringify({choices:[{delta:{content},finish_reason:finish?'stop':null}]})+'\n\n');
    if(text.includes('慢请求')){send('旧题初稿');setTimeout(()=>{if(!res.destroyed){send('迟到旧答案',true);res.end('data: [DONE]\n\n');}},4000);return;}
    const answer=text.includes('连接测试')?'5':text.includes('三个图形')?'红色圆形、蓝色正方形、绿色三角形':text.includes('新问题')?'新题完成':image?'图题完成':'文字完成';
    send(answer,true);res.end('data: [DONE]\n\n');
  });
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const packaged=process.env.COPILOT_PACKAGED_EXE;
const env={...process.env,COPILOT_DATA_DIR:resolve('.test-data',`workflow-${Date.now()}`)};delete env.ELECTRON_RUN_AS_NODE;
const app=await electron.launch({executablePath:packaged,args:packaged?[]:['.'],env});
const page=await app.firstWindow();page.setDefaultTimeout(45000);
const check=async(name,task)=>{await task();results.push({name,status:'passed'});console.log('PASS',name);};
function picture(lines,variant=false){const c=createCanvas(1500,1000),x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,1500,1000);x.fillStyle='black';x.font='44px FlowQA';lines.forEach((line,i)=>x.fillText(line,70,90+i*90));if(variant){x.fillStyle='blue';x.fillRect(1000,700,180,100);}return c.toDataURL('image/png');}
async function fixture(image){await app.evaluate(({desktopCapturer,nativeImage},image)=>{globalThis.workflowImage=image;desktopCapturer.getSources=async()=>[{id:'window:987777:0',name:'Workflow fixture',display_id:'',thumbnail:nativeImage.createFromDataURL(globalThis.workflowImage)}];},image);}
async function choose(){await page.getByRole('button',{name:'选择屏幕',exact:true}).click();await page.getByRole('dialog',{name:'选择捕获来源'}).getByRole('button',{name:'Workflow fixture'}).click();await page.getByRole('button',{name:'使用完整画面',exact:true}).click();}
async function answer(q){await page.getByLabel('当前问题',{exact:true}).fill(q);await page.getByRole('button',{name:'生成回答',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('.status-strip span')].some(n=>n.textContent.includes('已完成')));}
try {
 await page.getByLabel('悬浮问题').waitFor();await page.getByRole('button',{name:'打开管理界面'}).evaluate(b=>b.click());
 await page.getByRole('button',{name:'设置',exact:true}).evaluate(b=>b.click());
 await page.getByLabel('API URL',{exact:true}).fill(`http://127.0.0.1:${server.address().port}/v1`);
 await page.getByRole('button',{name:'保存并连接',exact:true}).click();await page.getByRole('status').filter({hasText:'已连接模型列表'}).waitFor();
 await check('separate live text/vision probes and reuse saved credentials without resupplying key',async()=>{
   await page.getByRole('button',{name:'保存并连接',exact:true}).click();await page.getByRole('status').filter({hasText:'已连接模型列表'}).waitFor();
   await page.getByRole('button',{name:'测试当前模型（少量用量）',exact:true}).click();await page.getByRole('status').filter({hasText:'当前文本模型调用完成'}).waitFor();
   await page.getByRole('button',{name:'测试看图能力（图像用量）',exact:true}).click();await page.getByRole('status').filter({hasText:'图片输入验证通过'}).waitFor();
   assert.equal((await page.evaluate(()=>window.copilot.call('snapshot'))).settings.visionEnabled,true);
   assert.ok(posts[0].messages.length===2&&!posts[0].image);assert.ok(posts[1].image);
 });
 await page.getByRole('button',{name:'辅助工作台',exact:true}).evaluate(b=>b.click());await page.getByRole('button',{name:'线上测试',exact:true}).click();
 await check('answer-only style and independent practice context',async()=>{
   await page.getByLabel('回答风格',{exact:true}).selectOption('仅答案');await answer('历史问题一：这是什么？');await answer('新问题二：这是什么？');
   assert.ok(posts.at(-1).text.includes('直接输出最终答案'));
   assert.equal(posts.at(-1).messages.length,2);
   assert.ok(!posts.at(-1).text.includes('历史问题一'));
 });
 await check('editing a changed question cancels old request and clears its answer',async()=>{
   await page.getByLabel('当前问题',{exact:true}).fill('慢请求：请说明什么是旧问题？');await page.getByRole('button',{name:'生成回答',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value.includes('旧题初稿'));
   await page.getByLabel('当前问题',{exact:true}).fill('新问题三：请直接回答');
   await page.waitForFunction(()=>!document.querySelector('textarea[aria-label="回答内容（可编辑）"]'));
   await answer('新问题三：请直接回答');await page.waitForTimeout(4200);
   assert.equal(await page.getByLabel('回答内容（可编辑）').inputValue(),'新题完成');
 });
 await check('multiple visible questions are collected separately without automatic paid request',async()=>{
   await fixture(picture(['1.[单选]','2 + 2 = ?','A. 3','B. 4','2.[单选]','3 + 3 = ?','A. 6','B. 7']));await choose();const count=posts.length;
   await page.getByRole('button',{name:'手动 OCR',exact:true}).click();
   await page.getByRole('alert').filter({hasText:'同屏识别到 2 题'}).waitFor();
   const record=page.getByRole('region',{name:'本次识别记录'}); // section with accessible name
   await page.locator('[aria-label="本次识别记录"] button').filter({hasText:'第 1 题'}).first().click();
   assert.match(await page.getByLabel('当前问题',{exact:true}).inputValue(),/2\s*\+\s*2/);assert.equal(posts.length,count);
 });
 await check('automatic image requires stable frames, sends once, then detects changed image under same OCR text',async()=>{
   const lines=['第3题','单选题：根据下图选择正确答案？','A. 甲','B. 乙'];
   await fixture(picture(lines));await choose();await page.evaluate(()=>window.copilot.call('settings',{autoDetect:true}));
   // Refresh renderer settings without reload (which would lose selected source).
   await page.getByRole('button',{name:'设置',exact:true}).evaluate(b=>b.click());
   const auto=page.getByText('识别到完整问题时自动回答',{exact:true});await auto.waitFor();
   await page.reload();await page.getByRole('button',{name:'辅助工作台',exact:true}).evaluate(b=>b.click());await fixture(picture(lines));await choose();
   await page.getByLabel('本轮自动回答附上选区截图').check();const before=posts.length;
   const started=Date.now();await page.getByText('连续识别',{exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value==='图题完成');
   assert.equal(posts.length,before+1);assert.ok(posts.at(-1).image);
   timings.firstStableOCRToAnswerMs=Date.now()-started;
   await page.waitForTimeout(3000);assert.equal(posts.length,before+1);
   await page.evaluate(() => {
     const answer = document.querySelector('textarea[aria-label="回答内容（可编辑）"]');
     window.qaImageAnswerClearedAt = 0;
     const observer = new MutationObserver(records => {
       if (records.some(record => Array.from(record.removedNodes).includes(answer))) {
         window.qaImageAnswerClearedAt = Date.now();
         observer.disconnect();
       }
     });
     observer.observe(answer.parentElement, { childList: true });
   });
   const firstImage=posts.at(-1).image;const changed=Date.now();await fixture(picture(lines,true));
   const clearedAt = await page.waitForFunction(() => window.qaImageAnswerClearedAt);
   timings.changedImageToClearMs = await clearedAt.jsonValue() - changed;
   await page.waitForFunction(()=>document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value==='图题完成');
   assert.equal(posts.length,before+2);assert.notEqual(posts.at(-1).image,firstImage);
   timings.changedImageToAnswerMs=Date.now()-changed;
   await page.getByRole('button',{name:'全部停止',exact:true}).click();assert.equal(await page.getByLabel('本轮自动回答附上选区截图').isChecked(),false);
 });
 await check('identical captures reuse OCR without transferring PNG and changed pixels force a fresh read', async () => {
   const lines = ['第6题', '请解释什么是扭矩？'];
   await fixture(picture(lines));
   const scan = () => page.evaluate(() => window.copilot.call('capture-ocr', {
     id: 'window:987777:0', reuse: true, includeImage: false,
   }));
   const first = await scan();
   const unchanged = await scan();
   assert.match(first.text, /扭矩/);
   assert.equal(first.reused, false);
   assert.equal(unchanged.reused, true);
   assert.equal(unchanged.frameKey, first.frameKey);
   assert.equal(unchanged.image, undefined);
   await fixture(picture(lines, true));
   const changed = await scan();
   assert.equal(changed.reused, false);
   assert.notEqual(changed.frameKey, first.frameKey);
 });
 await check('continuous OCR recovers from a blank transition and does not submit unconfirmed text', async () => {
   await fixture(picture([]));
   await choose();
   const count = posts.length;
   await app.evaluate(({desktopCapturer,nativeImage},nextImage)=>{
     const blank = globalThis.workflowImage;
     globalThis.transitionCaptures = 0;
     desktopCapturer.getSources = async () => {
       const image = globalThis.transitionCaptures++ === 0 ? blank : globalThis.workflowImage;
       return [{id:'window:987777:0',name:'Workflow fixture',display_id:'',thumbnail:nativeImage.createFromDataURL(image)}];
     };
     globalThis.workflowImage = nextImage;
   },picture(['本地练习工作台', '保存草稿历史记录']));
   await page.getByText('连续识别', {exact: true}).click();
   await page.getByText('屏幕：未确认题干 · 请核对选区', {exact: true}).waitFor();
   assert.ok(await app.evaluate(()=>globalThis.transitionCaptures >= 3));
   assert.equal(posts.length, count);
   await fixture(picture(['第7题', '请解释什么是机械功率？']));
   await page.waitForFunction(() => document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value === '文字完成');
   assert.equal(posts.length, count + 1);
   await page.getByRole('button', {name: '全部停止', exact: true}).click();
 });
 await check('completed-page recognition stops collection and does not submit anything',async()=>{
   await fixture(picture(['试卷已提交成功，你可以放心关闭当前页面了']));await choose();const count=posts.length;
   await page.getByText('连续识别',{exact:true}).click();await page.getByText('屏幕：页面显示已结束 · 已停止采集',{exact:true}).waitFor();assert.equal(posts.length,count);
 });
 await check('provider service mismatch stops API auto requests with an actionable message',async()=>{
   rejectModel=true;await page.getByRole('button',{name:'设置',exact:true}).evaluate(b=>b.click());await page.getByRole('button',{name:'测试当前模型（少量用量）',exact:true}).click();
   await page.getByRole('status').filter({hasText:'列表可读取不代表'}).waitFor();
   assert.equal((await page.evaluate(()=>window.copilot.call('snapshot'))).settings.cloudEnabled,false);
 });
 await check('capture timeout is visible inside the source dialog and restores source controls',async()=>{
   await page.getByRole('button',{name:'辅助工作台',exact:true}).evaluate(b=>b.click());
   await app.evaluate(({desktopCapturer,nativeImage})=>{desktopCapturer.getSources=async options=>options.thumbnailSize.width>400?new Promise(()=>{}):[{id:'window:987778:0',name:'Unavailable fixture',display_id:'',thumbnail:nativeImage.createFromDataURL(globalThis.workflowImage)}];});
   await page.getByRole('button',{name:'选择屏幕',exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'选择捕获来源'});await dialog.getByRole('button',{name:'Unavailable fixture'}).click();
   await dialog.getByRole('status').filter({hasText:'正在读取来源'}).waitFor();
   await dialog.getByRole('alert').filter({hasText:'捕获超时'}).waitFor({timeout:20000});
   assert.equal(await dialog.getByRole('button',{name:'Unavailable fixture'}).isEnabled(),true);
   await dialog.getByRole('button',{name:'关闭',exact:true}).click();
   await page.getByText('Workflow fixture',{exact:true}).waitFor();
 });
 await check('GPT search connection validates before switching and displays clickable citations with fast parameters', async () => {
   await app.evaluate(({net, shell}) => {
     const originalFetch = net.fetch.bind(net);
     globalThis.gptRequests = [];
     globalThis.openedCitations = [];
     shell.openExternal = async url => { globalThis.openedCitations.push(url); };
     net.fetch = async (url, init) => {
       if (url !== 'https://api.openai.com/v1/responses') return originalFetch(url, init);
       const body = JSON.parse(init.body);
       globalThis.gptRequests.push(body);
       if (globalThis.gptRequests.length === 1) {
         return new Response(JSON.stringify({error:{code:'invalid_api_key',message:'Mock credentials rejected'}}),{status:401});
       }
       const answer = '网页搜索用于查询公开信息。';
       const events = [
         {type:'response.output_text.delta',delta:answer},
         {type:'response.completed',response:{output:[
           {type:'web_search_call',status:'completed'},
           {type:'message',content:[{type:'output_text',text:answer,annotations:[
             {type:'url_citation',url:'https://developers.openai.com/api/docs/guides/tools-web-search',title:'Web search',end_index:answer.length},
           ]}]},
         ]}},
       ];
       return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''),{headers:{'content-type':'text/event-stream'}});
     };
   });
   const snapshot = () => page.evaluate(() => window.copilot.call('snapshot'));
   const previous = (await snapshot()).settings;
   await page.getByRole('button',{name:'设置',exact:true}).evaluate(button=>button.click());
   await page.getByLabel('API Key',{exact:true}).fill('fixture-only-invalid-openai-key');
   const connect = page.getByRole('button',{name:'连接并验证 GPT 搜索快答',exact:true});
   await connect.click();
   await page.getByRole('alert').filter({hasText:'invalid_api_key'}).waitFor();
   const afterFailure = (await snapshot()).settings;
   assert.equal(afterFailure.apiBaseUrl, previous.apiBaseUrl);
   assert.equal(afterFailure.model, previous.model);
   assert.equal(afterFailure.gptSearchFast, false);
   await connect.click();
   await page.getByRole('status').filter({hasText:'GPT 搜索快答已启用'}).waitFor();
   const connected = (await snapshot()).settings;
   assert.equal(connected.apiBaseUrl,'https://api.openai.com/v1');
   assert.equal(connected.gptSearchFast,true);
   assert.equal(connected.autoDetect,true);
   assert.equal(connected.answerStyle,'仅答案');
   await page.getByRole('button',{name:'辅助工作台',exact:true}).evaluate(button=>button.click());
   await page.getByLabel('当前问题',{exact:true}).fill('公开问题：网页搜索工具有什么用途？');
   await page.getByRole('button',{name:'生成回答',exact:true}).click();
   const citation = page.getByRole('link',{name:'来源 1 Web search',exact:true});
   await citation.waitFor();
   await citation.click();
   const opened = await app.evaluate(() => globalThis.openedCitations);
   assert.deepEqual(opened,['https://developers.openai.com/api/docs/guides/tools-web-search']);
   const calls = await app.evaluate(() => globalThis.gptRequests);
   assert.equal(calls.length,3);
   assert.equal(calls[2].model,'gpt-5.4-mini');
   assert.deepEqual(calls[2].tools,[{type:'web_search',search_context_size:'low'}]);
   assert.equal(calls[2].tool_choice,'required');
   assert.equal(calls[2].reasoning.effort,'low');
   assert.equal(calls[2].input.length,1);
   assert.match(calls[2].input[0].content,/公开问题/);
 });
 await check('local Codex selects only a ChatGPT login, searches without an API key, and preserves API settings', async () => {
   await app.evaluate(() => {
     const subprocess = process.getBuiltinModule('node:child_process');
     const {EventEmitter} = process.getBuiltinModule('node:events');
     const {PassThrough} = process.getBuiltinModule('node:stream');
     const {writeFileSync} = process.getBuiltinModule('node:fs');
     const {join, delimiter} = process.getBuiltinModule('node:path');
     const testDir = process.env.COPILOT_DATA_DIR;
     writeFileSync(join(testDir, 'codex.exe'), 'fixture only');
     process.env.Path = testDir + delimiter + process.env.Path;
     process.env.OPENAI_API_KEY = 'fixture-env-key';
     const execFile = subprocess.execFile;
     const spawn = subprocess.spawn;
     const isCodex = file => String(file).toLowerCase().endsWith('codex.exe');
     globalThis.codexLoginMode = 'API key';
     globalThis.codexCalls = [];
     subprocess.execFile = (file, args, options, callback) => {
       if (!isCodex(file)) return execFile(file, args, options, callback);
       queueMicrotask(() => callback(null, {stdout:`Logged in using ${globalThis.codexLoginMode}`,stderr:''}));
     };
     subprocess.spawn = (file, args, options) => {
       if (!isCodex(file)) return spawn(file, args, options);
       const child = new EventEmitter();
       child.stdin = new PassThrough();
       child.stdout = new PassThrough();
       child.stderr = new PassThrough();
       child.exitCode = null;
       child.kill = () => { child.stdout.end(); child.emit('close',1); };
       let prompt = '';
       child.stdin.on('data',chunk => {prompt+=chunk;});
       child.stdin.on('end',() => {
         globalThis.codexCalls.push({args,prompt,usesApiKey:Boolean(options.env.OPENAI_API_KEY)});
         const answer = JSON.stringify({answer:'网页搜索用于查证公开信息。',sources:[{url:'https://learn.chatgpt.com/docs/web-search',title:'Codex Web search'}]});
         child.stdout.end([
           {type:'item.completed',item:{type:'web_search'}},
           {type:'item.completed',item:{type:'agent_message',text:answer}},
           {type:'turn.completed'},
         ].map(event=>JSON.stringify(event)+'\n').join(''));
         child.stderr.end();
         child.exitCode = 0;
         child.emit('close',0);
       });
       return child;
     };
   });
   const snapshot = () => page.evaluate(() => window.copilot.call('snapshot'));
   await page.getByRole('button',{name:'设置',exact:true}).evaluate(button=>button.click());
   const connect = page.getByRole('button',{name:'连接本机 Codex',exact:true});
   await connect.click();
   await page.getByRole('alert').filter({hasText:'未检测到 Codex 的 ChatGPT 登录'}).waitFor();
   assert.equal((await snapshot()).settings.answerBackend,'api');
   await app.evaluate(()=>{ globalThis.codexLoginMode='ChatGPT'; });
   await connect.click();
   await page.getByRole('status').filter({hasText:'本机 Codex 登录快答已启用'}).waitFor();
   const connected = (await snapshot()).settings;
   assert.equal(connected.answerBackend,'codex');
   assert.equal(connected.gptSearchFast,true);
   await page.evaluate(()=>window.copilot.call('key-delete'));
   await page.getByRole('button',{name:'辅助工作台',exact:true}).evaluate(button=>button.click());
   await page.getByLabel('当前问题',{exact:true}).fill('Codex 的搜索工具有什么作用？');
   await page.getByRole('button',{name:'生成回答',exact:true}).click();
   await page.getByRole('link',{name:'来源 1 Codex Web search',exact:true}).waitFor();
   const calls = await app.evaluate(()=>globalThis.codexCalls);
   assert.equal(calls.length,1);
   assert.equal(calls[0].usesApiKey,false);
   assert.match(calls[0].prompt,/Codex 的搜索工具有什么作用/);
   assert.ok(calls[0].args.includes('--ephemeral') && calls[0].args.includes('read-only'));
   assert.ok(calls[0].args.includes('model_reasoning_effort="low"') && calls[0].args.includes('web_search="live"'));
   assert.equal((await snapshot()).auth.hasKey,false);
   await page.getByRole('button',{name:'设置',exact:true}).evaluate(button=>button.click());
   await page.getByRole('button',{name:'使用 API 问答',exact:true}).click();
   await page.getByRole('status').filter({hasText:'已切换到 API 问答'}).waitFor();
   assert.equal((await snapshot()).settings.answerBackend,'api');
 });
 await page.screenshot({path:join(output,'workflow-settings.png'),timeout:5000})
   .catch(() => console.warn('Optional workflow screenshot unavailable'));
}catch(error){results.push({name:'workflow suite',status:'failed',error:error.stack});await page.screenshot({path:join(output,'workflow-failure.png'),timeout:5000}).catch(()=>{});throw error;}
finally{await writeFile(join(output,packaged?'packaged-workflow-results.json':'workflow-results.json'),JSON.stringify({version,results,timings,postCount:posts.length,note:'Local controlled HTTP; genuine local OCR from injected fixture images. Not real provider or native capture proof.'},null,2));await app.close();await new Promise(r=>server.close(r));}
