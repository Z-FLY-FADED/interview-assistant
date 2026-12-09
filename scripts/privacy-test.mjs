import { _electron as electron } from "playwright";
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";

const output = resolve("output/qa-v021");
await mkdir(output, { recursive: true });
const results = [], posts = [];
const server = createServer((req, res) => {
  if (req.url === "/v1/models") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ data: [{ id: "local-background-qa" }] }));
  }
  if (req.url === "/v1/chat/completions") {
    let raw = "";
    req.on("data", chunk => raw += chunk);
    req.on("end", () => {
      const body = JSON.parse(raw);
      posts.push({ model: body.model, at: Date.now() });
      res.writeHead(200, { "content-type": "text/event-stream" });
      setTimeout(() => res.end('data: {"choices":[{"delta":{"content":"本地后台测试回答完成。"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'), 1200);
    });
    return;
  }
  res.writeHead(404); res.end("{}");
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const env = { ...process.env, COPILOT_DATA_DIR: resolve(".test-data", `privacy-${Date.now()}`) };
delete env.ELECTRON_RUN_AS_NODE;
const packaged = process.env.COPILOT_PACKAGED_EXE;
const flags = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${resolve(".test-data/speech-stream.wav")}%noloop`];
const app = await electron.launch({ executablePath: packaged, args: packaged ? flags : [".", ...flags], env });
const check = async (name, fn) => { const details = await fn(); const row = { name, status: "passed", ...details }; results.push(row); console.log(row.status.toUpperCase(), name); };
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(45000);
  await page.getByLabel("悬浮问题").waitFor();
  await check("capture exclusion and tray options are off by default; tray recovery is available", async () => {
    const s = await page.evaluate(() => window.copilot.call("snapshot"));
    assert.equal(s.settings.captureProtection, false);
    assert.equal(s.settings.closeToTray, false);
    assert.equal(s.desktop.captureProtectionApplied, false);
    assert.equal(s.desktop.trayAvailable, true);
  });
  await app.evaluate(async ({ BrowserWindow, screen }) => {
    const main = BrowserWindow.getAllWindows()[0];
    const area = screen.getPrimaryDisplay().workArea;
    const bounds = { x: area.x + 150, y: area.y + 150, width: 680, height: 440 };
    main.setBounds(bounds);
    globalThis.privacyFixture = new BrowserWindow({ ...bounds, frame: false, show: false, webPreferences: { nodeIntegration: false } });
    await globalThis.privacyFixture.loadURL("data:text/html," + encodeURIComponent('<title>Privacy Underlay QA</title><body style="margin:0;background:rgb(0,200,80);font:28px Arial">UNDERLYING WINDOW QA</body>'));
    globalThis.privacyFixture.setAlwaysOnTop(true, "screen-saver");
    globalThis.privacyFixture.show();
    main.setAlwaysOnTop(true, "screen-saver");
    main.show(); main.moveTop();
  });
  // A distinctive test-only marker makes native capture inclusion measurable.
  const marker = await page.addStyleTag({ content: ".usage-view { background: rgb(255,0,255) !important; }" });
  await page.getByLabel("悬浮问题").fill("WINDOW CAPTURE QA");
  const captureDesktop = async (label) => {
    await page.waitForTimeout(700); // display affinity takes effect on the next composition
    const result = await app.evaluate(async ({ app, BrowserWindow, desktopCapturer, screen }) => {
      const main = BrowserWindow.getAllWindows().find(w => w.getTitle() === app.name);
      const b = main.getBounds(), d = screen.getDisplayMatching(b);
      const rows = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) } });
      const image = rows.find(s => s.display_id === String(d.id)).thumbnail;
      const ratio = image.getSize().width / d.bounds.width;
      const crop = image.crop({ x: Math.round((b.x-d.bounds.x)*ratio), y: Math.round((b.y-d.bounds.y)*ratio), width: Math.round(b.width*ratio), height: Math.round(b.height*ratio) });
      const pixels = crop.toBitmap();
      let magenta = 0, green = 0, total = pixels.length/4;
      for(let i=0;i<pixels.length;i+=4) {
        const blue=pixels[i], g=pixels[i+1], r=pixels[i+2];
        if(r>230 && g<35 && blue>230) magenta++;
        if(r<35 && g>170 && g<230 && blue>45 && blue<110) green++;
      }
      return { png: crop.toPNG().toString("base64"), magenta: magenta/total, green: green/total, protected: main.isContentProtected() };
    });
    await writeFile(resolve(output, `${label}.png`), Buffer.from(result.png, "base64"));
    delete result.png; return result;
  };
  let captureAvailable = true;
  const unavailable = { status: "unverified", reason: "The unprotected control window was absent from desktop capture. No capture-exclusion conclusion is possible until the desktop is interactive." };
  await check("Windows desktop capture excludes the protected window and reveals the underlay", async () => {
    const before = await captureDesktop("capture-before");
    if (before.magenta <= 0.65) { captureAvailable = false; return { ...unavailable, before }; }
    await page.evaluate(() => window.copilot.call("settings", { captureProtection: true }));
    const after = await captureDesktop("capture-protected");
    assert.equal(after.protected, true);
    assert.ok(after.magenta < 0.01 && after.green > 0.65, JSON.stringify(after));
    return { before, after };
  });
  await check("real WebRTC display-capture control and protected frames exclude the window", async () => {
    if (!captureAvailable) return unavailable;
    // The ASR fixture uses fake-device flags. A separate receiver without those
    // flags is essential: otherwise Chromium returns its synthetic green video.
    const receiveEnv={...env,COPILOT_DATA_DIR:resolve(".test-data",`webrtc-receiver-${Date.now()}`)};
    const receiver=await electron.launch({executablePath:packaged,args:packaged?[]:["."],env:receiveEnv});
    try {
      const receiverPage=await receiver.firstWindow();
      await receiverPage.getByLabel("悬浮问题").waitFor({state:"attached"});
      await receiverPage.evaluate(()=>window.copilot.call("window","background"));
      const region=await app.evaluate(({app,BrowserWindow,screen})=>{
        const b=BrowserWindow.getAllWindows().find(w=>w.getTitle()===app.name).getBounds();
        const d=screen.getDisplayMatching(b);return {bounds:b,display:d.bounds,id:String(d.id)};
      });
      const readFrame=async(label)=>{
        const result=await receiverPage.evaluate(async(region)=>{
          const sources=await window.copilot.call("sources");
          const target=sources.find(s=>s.id.startsWith("screen:")&&s.displayId===region.id);
          if(!target)throw new Error("Matching screen unavailable for WebRTC control");
          await window.copilot.call("audio-grant",target.id);
          const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
          try {
            const video=document.createElement("video");video.srcObject=stream;video.muted=true;await video.play();
            await new Promise(r=>setTimeout(r,800));
            const ratio=video.videoWidth/region.display.width,b=region.bounds,d=region.display;
            const canvas=document.createElement("canvas");canvas.width=Math.round(b.width*ratio);canvas.height=Math.round(b.height*ratio);
            const ctx=canvas.getContext("2d");
            ctx.drawImage(video,Math.round((b.x-d.x)*ratio),Math.round((b.y-d.y)*ratio),canvas.width,canvas.height,0,0,canvas.width,canvas.height);
            const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
            let magenta=0,green=0;
            for(let i=0;i<pixels.length;i+=4){const r=pixels[i],g=pixels[i+1],b=pixels[i+2];if(r>230&&g<35&&b>230)magenta++;if(r<35&&g>170&&g<230&&b>45&&b<110)green++;}
            return {magenta:magenta/(pixels.length/4),green:green/(pixels.length/4),png:canvas.toDataURL("image/png").split(",")[1]};
          }finally{stream.getTracks().forEach(t=>t.stop());}
        },region);
        await writeFile(resolve(output,`${label}.png`),Buffer.from(result.png,"base64"));delete result.png;return result;
      };
      await page.evaluate(()=>window.copilot.call("settings",{captureProtection:false}));
      await page.waitForTimeout(700);
      const before=await readFrame("webrtc-control");
      await page.evaluate(()=>window.copilot.call("settings",{captureProtection:true}));
      await page.waitForTimeout(700);
      if(before.magenta<0.65)return {...unavailable,reason:"The real WebRTC control did not contain the unprotected marker; no exclusion claim is possible.",before};
      const after=await readFrame("webrtc-protected");
      assert.ok(after.magenta<0.01&&after.green>0.65,JSON.stringify(after));
      return {before,after};
    }finally{await receiver.close();}
  });
  await check("capture exclusion survives hide/show, resize and view switch; disabling restores capture", async () => {
    if (!captureAvailable) return unavailable;
    await page.evaluate(()=>window.copilot.call("window","background"));
    assert.equal(await app.evaluate(({app,BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.getTitle()===app.name).isVisible()),false);
    await page.evaluate(()=>window.copilot.call("window","show"));
    await app.evaluate(({app,BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.getTitle()===app.name).setSize(700,450));
    await page.evaluate(()=>window.copilot.call("settings",{overlay:false}));
    await page.evaluate(()=>window.copilot.call("settings",{overlay:true}));
    await app.evaluate(({app,BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.getTitle()===app.name).setSize(680,440));
    const protectedAgain=await captureDesktop("capture-after-restore");
    assert.ok(protectedAgain.magenta<0.01 && protectedAgain.green>0.65,JSON.stringify(protectedAgain));
    await page.evaluate(()=>window.copilot.call("settings",{captureProtection:false}));
    const unprotected=await captureDesktop("capture-disabled");
    assert.ok(unprotected.magenta>0.65,JSON.stringify(unprotected));
  });
  await marker.evaluate(el=>el.remove());
  await app.evaluate(()=> { globalThis.privacyFixture.close();globalThis.privacyFixture=undefined; });
  await page.getByRole("button",{name:"打开管理界面"}).evaluate(b=>b.click());
  await page.getByRole("button",{name:"设置",exact:true}).evaluate(b=>b.click());
  await page.getByRole("button",{name:"悬浮与窗口",exact:true}).click();
  await check("privacy settings show actual applied state and can be disabled",async()=>{
    await page.getByLabel("从屏幕捕获中排除此窗口").click();
    await page.getByRole("status").filter({hasText:"系统已应用窗口捕获排除"}).waitFor();
    await page.getByLabel("从屏幕捕获中排除此窗口").click();
    await page.getByRole("status").filter({hasText:"窗口捕获排除未启用"}).waitFor();
  });
  await page.getByRole("button",{name:"模型与问答",exact:true}).click();
  await page.getByLabel("API URL",{exact:true}).fill(`http://127.0.0.1:${server.address().port}/v1`);
  await page.getByRole("button",{name:"保存并连接",exact:true}).click();
  await page.getByRole("status").filter({hasText:"已连接"}).waitFor();
  await page.getByRole("button",{name:"辅助工作台",exact:true}).evaluate(b=>b.click());
  await check("a streamed answer completes while the native window is hidden; normal process remains alive", async()=>{
    await page.getByLabel("当前问题").fill("后台测试：如何设计温度控制系统？");
    await page.getByRole("button",{name:"生成回答",exact:true}).click();
    await page.evaluate(()=>window.copilot.call("window","background"));
    await page.waitForFunction(()=>document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value.includes("后台测试回答完成"));
    const state=await page.evaluate(()=>window.copilot.call("snapshot"));
    assert.equal(state.desktop.visible,false); assert.equal(state.history.length,1); assert.equal(posts.length,1);
    await page.evaluate(()=>window.copilot.call("window","show"));
  });
  await check("genuine local Whisper and automatic text answer continue while hidden",async()=>{
    await page.evaluate(()=>window.copilot.call("settings",{autoDetect:true}));
    await page.reload();
    await page.getByRole("button",{name:"辅助工作台",exact:true}).evaluate(b=>b.click());
    const baseline=posts.length;
    await page.getByRole("button",{name:"麦克风",exact:true}).click();
    await page.evaluate(()=>window.copilot.call("window","background"));
    await page.locator(".transcript-panel").waitFor();
    await page.waitForFunction(()=>document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value.includes("后台测试回答完成"));
    assert.equal(posts.length,baseline+1);
    assert.equal((await page.evaluate(()=>window.copilot.call("snapshot"))).desktop.visible,false);
    await page.evaluate(()=>window.copilot.call("window","show"));
    await page.getByRole("button",{name:"全部停止",exact:true}).click();
  });
  await check("close-to-tray hides without destroying the window, and explicit show restores it",async()=>{
    await page.evaluate(()=>window.copilot.call("settings",{closeToTray:true}));
    await page.evaluate(()=>window.copilot.call("window","close"));
    const hidden=await page.evaluate(()=>window.copilot.call("snapshot"));
    assert.equal(hidden.desktop.visible,false);assert.equal(hidden.desktop.trayAvailable,true);
    await page.evaluate(()=>window.copilot.call("window","show"));
    assert.equal((await page.evaluate(()=>window.copilot.call("snapshot"))).desktop.visible,true);
    assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),1);
  });
} catch(error) {
  results.push({name:"privacy/background suite",status:"failed",error:error.stack});
  throw error;
} finally {
  await writeFile(resolve(output,packaged?"packaged-privacy-results.json":"privacy-results.json"),JSON.stringify({results,posts,note:"Local Windows desktop and Chromium WebRTC paths only; no remote meeting, no process hiding, no external API use"},null,2));
  await app.close();
  await new Promise(r=>server.close(r));
}
