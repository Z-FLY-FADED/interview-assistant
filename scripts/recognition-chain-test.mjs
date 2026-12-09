import { _electron as electron } from "playwright";
import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
GlobalFonts.registerFromPath("C:/Windows/Fonts/msyh.ttc", "QAChinese");
function fixture(second=false, omitFirst=false, prompt) {
 const canvas=createCanvas(3600,2400), ctx=canvas.getContext("2d");
 ctx.fillStyle="white";ctx.fillRect(0,0,3600,2400);ctx.scale(3,3);ctx.fillStyle="black";ctx.font="40px QAChinese";
 const lines=second?["单选题：2 + 3 = ?","A. 4","B. 5","C. 6","D. 7"]:["单选题：2 + 2 = ?","A. 3","B. 4","C. 5","D. 6"];
 if (prompt) lines[0] = prompt;
 lines.filter((_,i)=>!omitFirst||i!==1).forEach((line,i)=>ctx.fillText(line,60,90+i*105));
 return canvas.toDataURL("image/png");
}
const firstImage=fixture(),secondImage=fixture(true);
function captionsFixture(lines = []) {
  const canvas = createCanvas(1400, 880);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#282a30";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "white";
  ctx.font = "34px QAChinese";
  ctx.fillText("会议信息", 360, 130);
  lines.forEach((line, i) => ctx.fillText(line, 360, 665 + i * 55));
  return canvas.toDataURL("image/png");
}
const output=resolve("output/qa-v021");
await mkdir(output,{recursive:true});
await writeFile(resolve(output,"ocr-fixture.png"),Buffer.from(firstImage.split(",")[1],"base64"));
const results=[],posts=[];
const server=createServer((req,res)=>{
  if(req.url==="/v1/models") {res.setHeader("content-type","application/json");return res.end(JSON.stringify({data:[{id:"controlled-ocr-qa"}]}));}
  if(req.url==="/v1/chat/completions") {
    let raw="";req.on("data",c=>raw+=c);req.on("end",()=>{
      try {
        const body=JSON.parse(raw),text=body.messages.at(-1).content;
        assert.equal(typeof text,"string");
        const isSecond=/2\s*\+\s*3/.test(text);
        assert.ok(isSecond||/2\s*\+\s*2/.test(text),"OCR question did not reach the server");
        assert.match(text,/B[.、．\s]*[45]/);
        posts.push({answer:isSecond?5:4});
        res.writeHead(200,{"content-type":"text/event-stream"});
        res.write('data: '+JSON.stringify({choices:[{delta:{content:`受控测试答案：B，${isSecond?5:4}。`}}]})+'\n\n');
        setTimeout(()=>res.end('data: '+JSON.stringify({choices:[{delta:{content:' 这是本机测试接口的预设解释，验证 OCR 到流式回答的链路。'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'),700);
      }catch(error){res.writeHead(400);res.end(JSON.stringify({error:{message:error.message}}));}
    });return;
  }
  res.writeHead(404);res.end('{}');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const env={...process.env,COPILOT_DATA_DIR:resolve('.test-data',`chain-${Date.now()}`)};delete env.ELECTRON_RUN_AS_NODE;
const packaged=process.env.COPILOT_PACKAGED_EXE;
const app=await electron.launch({executablePath:packaged,args:packaged?[]:['.'],env});
const check=async(name,fn)=>{await fn();results.push({name,status:'passed'});console.log('PASS',name);};
try {
 const page=await app.firstWindow();page.setDefaultTimeout(45000);
 await page.getByLabel('悬浮问题').waitFor();
 await page.getByRole('button',{name:'打开管理界面'}).evaluate(b=>b.click());
 await page.getByRole('button',{name:'设置',exact:true}).evaluate(b=>b.click());
 await page.getByLabel('API URL',{exact:true}).fill(`http://127.0.0.1:${server.address().port}/v1`);
 await page.getByRole('button',{name:'保存并连接',exact:true}).click();
 await page.getByRole('status').filter({hasText:'已连接'}).waitFor();
 await page.getByRole('button',{name:'辅助工作台',exact:true}).evaluate(b=>b.click());
 await page.getByRole('button',{name:'线上测试',exact:true}).click();
 await app.evaluate(({desktopCapturer,nativeImage,screen},image)=>{
   globalThis.chainFixtureImage=image;
   desktopCapturer.getSources = async ({ types }) => {
     const thumbnail = nativeImage.createFromDataURL(globalThis.chainFixtureImage);
     const displays = types.includes("screen") && !globalThis.chainScreenUnavailable
       ? [{
         id: "screen:999:0",
         name: "Offline OCR Screen QA",
         display_id: String(screen.getPrimaryDisplay().id),
         thumbnail,
       }] : [];
     const windows = types.includes("window") && (types.length > 1 || !globalThis.chainSourceUnavailable)
       ? [{ id: "window:999999:0", name: "Offline OCR Fixture QA", display_id: "", thumbnail }] : [];
     return [...displays, ...windows];
   };
 },firstImage);
 await check('4K local fixture bitmap -> genuine local OCR -> streamed answer -> text history',async()=>{
   await page.getByRole('button',{name:'选择屏幕',exact:true}).click();
   await page.getByRole('dialog',{name:'选择捕获来源'}).getByRole('button',{name:'Offline OCR Fixture QA'}).click();
   await page.getByRole('button',{name:'使用完整画面',exact:true}).click();
   await page.getByRole('button',{name:'手动 OCR',exact:true}).click();
   await page.waitForFunction(()=>/2\s*\+\s*2/.test(document.querySelector('textarea[aria-label="当前问题"]')?.value||''));
   const text=await page.getByLabel('当前问题').inputValue();
   assert.match(text,/A[.、．\s]*3/);assert.match(text,/C[.、．\s]*5/);
   assert.match(text,/B[.、．\s]*4/);assert.match(text,/D[.、．\s]*6/);
   await writeFile(resolve(output,'ocr-chain-text.txt'),text);
   await page.getByRole('button',{name:'生成回答',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value.includes('受控测试答案：B，4'));
   await page.waitForFunction(()=>document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value.includes('预设解释'));
   const s=await page.evaluate(()=>window.copilot.call('snapshot'));
   assert.equal(s.history.length,1);assert.equal(posts.length,1);
   assert.match(s.history[0].answer,/答案：B，4/);
   const answerHeading=await page.locator('.answer-panel .panel-heading').boundingBox();
   assert.ok(answerHeading.y>=48 && answerHeading.y<250,JSON.stringify(answerHeading));
   await page.screenshot({path:resolve(output,'ocr-answer-chain.png')});
 });
 await check('continuous OCR detects changed question once and stop releases the scan loop',async()=>{
   await page.evaluate(()=>window.copilot.call('settings',{autoDetect:true}));
   await page.reload();
   await page.getByRole('button',{name:'辅助工作台',exact:true}).evaluate(b=>b.click());
   await app.evaluate((_electron,image)=>{globalThis.chainFixtureImage=image;},secondImage);
   await page.getByRole('button',{name:'选择屏幕',exact:true}).click();
   await page.getByRole('dialog',{name:'选择捕获来源'}).getByRole('button',{name:'Offline OCR Fixture QA'}).click();
   await page.getByRole('button',{name:'使用完整画面',exact:true}).click();
   await page.getByText('连续识别',{exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value.includes('受控测试答案：B，5'));
   await page.waitForTimeout(7500);
   assert.equal(posts.length,2);
   await page.getByRole('button',{name:'全部停止',exact:true}).click();
   await page.waitForTimeout(1500);
   assert.equal(posts.length,2);
 });
 await check('incomplete options block automatic answering, and failed capture clears the busy status',async()=>{
   await app.evaluate((_electron,image)=>{globalThis.chainFixtureImage=image;},fixture(true,true));
   await page.getByText('连续识别',{exact:true}).click();
   await page.getByRole('alert').filter({hasText:'识别出的选项缺少 A'}).waitFor();
   assert.equal(await page.getByLabel('回答内容（可编辑）').count(),0);
   await page.waitForTimeout(1700);
   assert.equal(posts.length,2);
   await page.getByRole('button',{name:'全部停止',exact:true}).click();
   await app.evaluate(() => {
     globalThis.chainSourceUnavailable = true;
     globalThis.chainScreenUnavailable = true;
   });
   await page.getByRole('button',{name:'手动 OCR',exact:true}).click();
   await page.getByRole('alert').filter({hasText:'屏幕预览也无法读取'}).waitFor();
   await page.getByText('屏幕：识别失败 · 请检查来源与选区',{exact:true}).waitFor();
   await page.getByRole('button',{name:'手动 OCR',exact:true}).waitFor();
 });

 await check("window capture failure opens a display preview and waits for an explicit crop", async () => {
   await app.evaluate((_electron, image) => {
     globalThis.chainScreenUnavailable = false;
     globalThis.chainFixtureImage = image;
   }, firstImage);
   const cropDialog = page.getByRole("dialog", { name: "设置题目区域" });
   const before = posts.length;
   await page.getByRole("button", { name: "手动 OCR", exact: true }).click();
   await cropDialog.getByText(/窗口抓取失败，已切换到整屏预览/).waitFor();
   assert.equal(await cropDialog.getByRole("button", { name: "识别并分析", exact: true }).isDisabled(), true);
   assert.equal(await cropDialog.getByRole("button", { name: "使用完整画面", exact: true }).count(), 0);
   const surface = await cropDialog.locator(".crop-surface").boundingBox();
   assert.ok(surface);
   await page.mouse.move(surface.x + surface.width * 0.025, surface.y + surface.height * 0.04);
   await page.mouse.down();
   await page.mouse.move(surface.x + surface.width * 0.75, surface.y + surface.height * 0.78, { steps: 8 });
   await page.mouse.up();
   await cropDialog.getByRole("button", { name: "识别并分析", exact: true }).click();
   await page.getByText("屏幕：本地分析完成 · 单选题", { exact: true }).waitFor();
   assert.match(await page.getByLabel("当前问题").inputValue(), /2\s*\+\s*2/);
   assert.equal(posts.length, before);

   await page.getByRole("button", { name: "选择屏幕", exact: true }).click();
   await page.getByRole("dialog", { name: "选择捕获来源" })
     .getByRole("button", { name: "Offline OCR Fixture QA" }).click();
   await cropDialog.getByText(/窗口抓取失败，已切换到整屏预览/).waitFor();
   await cropDialog.getByRole("button", { name: "关闭", exact: true }).click();
   assert.equal(await page.getByRole("button", { name: "手动 OCR", exact: true }).count(), 0);
   await app.evaluate(() => { globalThis.chainSourceUnavailable = false; });
 });

 await check("live captions collect the selected text, wait through silence, and update an extended caption once", async () => {
   await page.evaluate(() => window.copilot.call("settings", { autoDetect: false }));
   await page.reload();
   await page.getByRole("button", { name: "辅助工作台", exact: true }).evaluate(b => b.click());
   const showCaption = (lines) => app.evaluate((_, image) => {
     globalThis.chainFixtureImage = image;
   }, captionsFixture(lines));
   await showCaption([]);
   await page.getByRole("button", { name: "会议字幕", exact: true }).click();
   const sourceDialog = page.getByRole("dialog", { name: "选择捕获来源" });
   assert.equal(await sourceDialog.getByRole("button", { name: "Offline OCR Fixture QA" }).count(), 0);
   await sourceDialog.getByRole("button", { name: "Offline OCR Screen QA" }).click();
   const dialog = page.getByRole("dialog", { name: "设置字幕区域" });
   const start = dialog.getByRole("button", { name: "开始收录字幕" });
   await start.waitFor();
   assert.equal(await start.isDisabled(), true);
   const surface = await dialog.locator(".crop-surface").boundingBox();
   assert.ok(surface);
   await page.mouse.move(surface.x + surface.width * 0.22, surface.y + surface.height * 0.69);
   await page.mouse.down();
   await page.mouse.move(surface.x + surface.width * 0.77, surface.y + surface.height * 0.86, { steps: 8 });
   await page.mouse.up();
   await start.click();
   await page.getByText("屏幕：等待会议字幕", { exact: true }).waitFor();
   await page.waitForTimeout(4200);
   const continuous = page.getByRole("checkbox", { name: "连续收录字幕" });
   assert.equal(await continuous.isChecked(), true);
   assert.equal(await page.locator(".transcript-panel").count(), 0);

   await showCaption(["请介绍一下你的项目经历。"]);
   const transcript = page.locator(".transcript-panel p");
   await transcript.filter({ hasText: "请介绍一下你的项目经历" }).waitFor();
   await showCaption(["请介绍一下你的项目经历。", "你在项目中负责了哪些工作？"]);
   await transcript.filter({ hasText: "你在项目中负责了哪些工作" }).waitFor();
   await page.waitForTimeout(1700);
   assert.equal(await transcript.count(), 1);
   assert.match(await transcript.innerText(), /会议字幕/);
   assert.match(await page.getByLabel("当前问题", { exact: true }).inputValue(), /请介绍一下你的项目经历.*你在项目中负责了哪些工作/);
   assert.equal(await page.locator(".practice-question-list button").count(), 1);
   await page.getByRole("button", { name: "全部停止", exact: true }).click();
   assert.equal(await continuous.isChecked(), false);
 });

 await check("native caption source can fall back to a screen or fill the current question from Windows text", async () => {
   const initial = "请介绍一下你的项目经验，以及你负责的具体工作";
   const corrected = "请介绍一下你的项目经历，以及你负责的具体工作";
   await page.reload();
   await page.getByRole("button", { name: "辅助工作台", exact: true }).evaluate(b => b.click());
   await app.evaluate((_, text) => {
     const childProcess = process.getBuiltinModule("node:child_process");
     const originalExecFile = childProcess.execFile;
     const originalSpawn = childProcess.spawn;
     const { EventEmitter } = process.getBuiltinModule("node:events");
     const { PassThrough } = process.getBuiltinModule("node:stream");
     globalThis.captionFixtureText = text;
     globalThis.captionFixturePolls = [];
     const captionScript = args => Array.isArray(args) && args.some(value => typeof value === "string" && value.endsWith("meeting-captions.ps1"));
     childProcess.execFile = (file, args, options, callback) => {
       if (!captionScript(args)) return originalExecFile(file, args, options, callback);
       const pending = setImmediate(() => callback(null, JSON.stringify({ status: "text-unavailable" })));
       return { kill: () => { clearImmediate(pending); callback(new Error("cancelled"), ""); } };
     };
     childProcess.spawn = (file, args, options) => {
       if (!captionScript(args) || !args.includes("-Embedded")) return originalSpawn(file, args, options);
       const child = new EventEmitter();
       child.stdin = new PassThrough();
       child.stdout = new PassThrough();
       child.stderr = new PassThrough();
       const send = text => child.stdout.write(JSON.stringify({ status: "ready", windowHandle: "123456", text }) + "\n");
       setImmediate(() => send(""));
       child.stdin.on("data", data => {
         globalThis.captionFixturePolls.push(data.toString().trim());
         send(globalThis.captionFixtureText);
       });
       child.stdin.once("end", () => {
         globalThis.captionFixturePolls.push("closed");
         child.stdout.end();
         child.stderr.end();
         child.emit("close", 0);
       });
       return child;
     };
     globalThis.restoreCaptionFixture = () => {
       childProcess.execFile = originalExecFile;
       childProcess.spawn = originalSpawn;
     };
   }, initial);
   try {
     const before = posts.length;
     await page.getByRole("button", { name: "会议字幕", exact: true }).click();
     const source = page.getByRole("dialog", { name: "选择捕获来源" });
     await source.getByRole("button", { name: "腾讯会议原文", exact: true }).click();
     await source.getByRole("alert").filter({ hasText: "当前读不到腾讯会议字幕原文" }).waitFor();
     await source.getByRole("button", { name: "Offline OCR Screen QA" }).waitFor();
     await source.getByRole("button", { name: "Windows 实时字幕", exact: true }).click();
     const transcript = page.locator(".transcript-panel p");
     await transcript.filter({ hasText: "项目经验" }).waitFor();
     await app.evaluate((_, text) => { globalThis.captionFixtureText = text; }, corrected);
     await transcript.filter({ hasText: "项目经历" }).waitFor();
     assert.equal(await transcript.count(), 1);
     assert.match(await transcript.innerText(), /Windows 实时字幕/);
     assert.match(await page.getByLabel("实时字幕", { exact: true }).innerText(), /项目经历/);
     assert.match(await page.getByLabel("当前问题", { exact: true }).inputValue(), /请介绍一下你的项目经历/);
     assert.equal(await page.locator(".practice-question-list button").count(), 1);
     assert.ok(await app.evaluate(() => globalThis.captionFixturePolls.includes("read")));
     assert.equal(posts.length, before);
     await page.getByRole("button", { name: "全部停止", exact: true }).click();
     assert.equal(await page.getByRole("checkbox", { name: "连续收录字幕" }).isChecked(), false);
     assert.ok(await app.evaluate(() => globalThis.captionFixturePolls.includes("closed")));
   } finally {
     await app.evaluate(() => globalThis.restoreCaptionFixture());
   }
 });

 await check("an imported question image can be analyzed locally or sent as text for an answer", async () => {
   async function chooseImage(path) {
     await app.evaluate(({ dialog }, file) => {
       const original = dialog.showOpenDialog;
       dialog.showOpenDialog = async () => {
         dialog.showOpenDialog = original;
         return { canceled: false, filePaths: [file] };
       };
     }, path);
     await page.getByRole("button", { name: "导入题目图片", exact: true }).click();
     return page.getByRole("dialog", { name: "设置题目区域" });
   }
   const path = resolve(output, "imported-practice.png");
   const png = fixture(false, false, "单选题：练习图片 2 + 2 = ?");
   await writeFile(path, Buffer.from(png.split(",")[1], "base64"));
   const before = posts.length;
   let dialog = await chooseImage(path);
   await dialog.getByRole("button", { name: "识别并分析", exact: true }).click();
   await page.getByText("屏幕：本地分析完成 · 单选题", { exact: true }).waitFor();
   assert.match(await page.getByLabel("当前问题", { exact: true }).inputValue(), /2\s*\+\s*2/);
   assert.equal(posts.length, before);

   dialog = await chooseImage(path);
   await dialog.getByRole("button", { name: "识别并生成回答", exact: true }).click();
   await page.waitForFunction(() => document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value.includes("预设解释"));
   assert.equal(posts.length, before + 1);

   const incomplete = resolve(output, "imported-practice-incomplete.png");
   const partialPng = fixture(false, true, "单选题：缺少选项 2 + 2 = ?");
   await writeFile(incomplete, Buffer.from(partialPng.split(",")[1], "base64"));
   dialog = await chooseImage(incomplete);
   await dialog.getByRole("button", { name: "识别并生成回答", exact: true }).click();
   await page.getByRole("status").filter({ hasText: "请核对识别出的题干和选项，再生成回答" }).waitFor();
   assert.equal(posts.length, before + 1);
 });

 await check('question/answer and settings layouts fit supported window sizes without horizontal overflow',async()=>{
   for(const compact of [false,true]) {
     await page.evaluate(compact=>window.copilot.call('settings',{compact}),compact);
     await page.reload();
     for(const view of ['辅助工作台','个人资料库','历史记录','设置']) {
       await page.getByRole('button',{name:view,exact:true}).evaluate(b=>b.click());
       await page.waitForTimeout(80);
       const layout=await page.evaluate(()=>{
         const main=document.querySelector('main');
         return {viewport:innerWidth,root:document.documentElement.scrollWidth,main:main.clientWidth,scroll:main.scrollWidth};
       });
       assert.ok(layout.root<=layout.viewport+2&&layout.scroll<=layout.main+2,`${compact?'compact':'normal'} ${view}: ${JSON.stringify(layout)}`);
     }
   }
   await page.evaluate(()=>window.copilot.call('settings',{compact:false,overlay:true}));
   await page.reload();
   await page.getByLabel('悬浮问题').waitFor();
   for(const size of [[360,180],[680,440]]) {
     const native=await app.evaluate(({BrowserWindow},size)=>{const w=BrowserWindow.getAllWindows()[0];w.setSize(...size);return {size:w.getSize(),content:w.getContentSize(),minimum:w.getMinimumSize(),maximized:w.isMaximized()};},size);
     await page.waitForTimeout(200);
     console.log('LAYOUT',JSON.stringify({requested:size,native,renderer:await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}))}));
     await page.waitForFunction(width=>innerWidth===width,size[0],{timeout:5000});
     assert.equal(await page.locator('.usage-view textarea').count(),2);
     const rects=await page.locator('.usage-view textarea').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom};}));
     assert.ok(rects.every(r=>r.height>=25&&r.bottom<=size[1]),JSON.stringify(rects));
   }
 });
}catch(error){
 const p=await app.firstWindow();
 await p.screenshot({path:resolve(output,'recognition-failure.png')}).catch(()=>{});
 const diagnostic=await p.evaluate(()=>({question:document.querySelector('textarea[aria-label="当前问题"]')?.value,answer:document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value,text:document.querySelector('main')?.innerText})).catch(()=>({}));
 results.push({name:'recognition/UI chain suite',status:'failed',error:error.stack,diagnostic});throw error;}
finally{
 await writeFile(resolve(output,packaged?'packaged-recognition-results.json':'recognition-results.json'),JSON.stringify({results,posts,note:'Fixture bitmap injected as the capture source; genuine local OCR; controlled local HTTP answers. This does not establish native screen-capture availability or real model correctness.'},null,2));
 await app.close();await new Promise(r=>server.close(r));
}
