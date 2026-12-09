import { _electron as electron } from "playwright";
import { strict as assert } from "node:assert";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync, spawn } from "node:child_process";
import initSqlJs from "sql.js";
const output=resolve("output/qa-v022");
await mkdir(output,{recursive:true});
const results=[];
const packaged=process.env.COPILOT_PACKAGED_EXE;
const executable=packaged || (await import("electron")).default;
const silent={startInBackground:true,showTaskbarIcon:false,showTrayIcon:false,closeToTray:true};
async function launch(name) {
  const dataDir=resolve(".test-data",`${name}-${Date.now()}`);
  await mkdir(dataDir,{recursive:true});
  const SQL=await initSqlJs({locateFile:()=>resolve("node_modules/sql.js/dist/sql-wasm.wasm")});
  const db=new SQL.Database();
  db.run("CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)");
  db.run("INSERT INTO settings VALUES('preferences',?)",[JSON.stringify(silent)]);
  await writeFile(resolve(dataDir,"copilot.sqlite"),db.export());db.close();
  const env={...process.env,COPILOT_DATA_DIR:dataDir};delete env.ELECTRON_RUN_AS_NODE;
  return {app:await electron.launch({executablePath:executable,args:packaged?[]:["."],env}),env};
}
const check=async(name,fn)=>{const detail=await fn();results.push({name,status:"passed",...detail});console.log("PASS",name);};
const launched=await launch("background-start");
let app=launched.app, conflict;
const winState=async(instance)=>{
 const handle=await instance.evaluate(({BrowserWindow})=>{const b=BrowserWindow.getAllWindows()[0].getNativeWindowHandle();return (b.length===8?b.readBigUInt64LE():BigInt(b.readUInt32LE())).toString();});
 return JSON.parse(execFileSync("py",["-3.13",resolve("scripts/window-state.py"),handle],{encoding:"utf8",windowsHide:true}));
};
const duplicate=async(args=[])=>{
 const child=spawn(executable,[...(packaged?[]:["."]),...args],{env:launched.env,cwd:process.cwd(),windowsHide:true,stdio:"ignore"});
 await new Promise((resolve,reject)=>{child.once("exit",code=>code===0?resolve():reject(new Error(`Second instance exited ${code}`)));child.once("error",reject);});
};
try{
 const page=await app.firstWindow();
 page.setDefaultTimeout(15000);
 await page.getByLabel("悬浮问题").waitFor({state:"attached"});
 await page.waitForTimeout(500);
 await check("silent startup never shows the native window, creates no tray, and disables the taskbar icon setting",async()=>{
   const s=await page.evaluate(()=>window.copilot.call("snapshot"));
   assert.equal(s.desktop.visible,false);assert.equal(s.desktop.windowWasShown,false);
   assert.equal(s.desktop.trayAvailable,false);assert.equal(s.shortcutRegistered,true);
   assert.equal(s.desktop.exitShortcutRegistered,true);assert.equal(s.desktop.visibilityFallback,"");
   const native=await winState(app);
   assert.equal(native.visible,false);assert.equal(s.settings.showTaskbarIcon,false);
   assert.equal(native.pid,await app.evaluate(()=>process.pid));
   await app.evaluate(({BrowserWindow})=>{
     const main=BrowserWindow.getAllWindows()[0], original=main.setSkipTaskbar.bind(main);
     globalThis.taskbarRequests=[];
     main.setSkipTaskbar=(skip)=>{globalThis.taskbarRequests.push(skip);return original(skip);};
   });
   return {native};
 });
 await check("opening a second instance does not reveal a background-configured app",async()=>{
   await duplicate();await page.waitForTimeout(250);
   const s=await page.evaluate(()=>window.copilot.call("snapshot"));
   assert.equal(s.desktop.visible,false);assert.equal(s.desktop.windowWasShown,false);
 });
 await check("explicit --show restores the existing window without creating taskbar or tray entries",async()=>{
   await duplicate(["--show"]);
   await page.waitForFunction(async()=> (await window.copilot.call("snapshot")).desktop.visible);
   const s=await page.evaluate(()=>window.copilot.call("snapshot"));
   assert.equal(s.desktop.trayAvailable,false);
   const native=await winState(app);assert.equal(native.visible,true);
   assert.equal(await app.evaluate(()=>globalThis.taskbarRequests.at(-1)),true);
   await page.evaluate(()=>window.copilot.call("window","background"));
   assert.equal((await winState(app)).visible,false);
 });
 await check("users can restore normal icons and re-enable the silent profile through settings",async()=>{
   await page.evaluate(()=>window.copilot.call("window","show"));
   await page.getByRole("button",{name:"打开管理界面"}).evaluate(b=>b.click());
   await page.getByRole("button",{name:"设置",exact:true}).evaluate(b=>b.click());
   await page.getByRole("button",{name:"悬浮与窗口",exact:true}).evaluate(b=>b.click());
   await page.getByLabel("显示托盘图标").evaluate(b=>b.click());
   await page.waitForFunction(async()=> (await window.copilot.call("snapshot")).desktop.trayAvailable);
   await page.getByLabel("显示任务栏图标").evaluate(b=>b.click());
   await page.waitForFunction(async()=> (await window.copilot.call("snapshot")).settings.showTaskbarIcon);
   assert.equal(await app.evaluate(()=>globalThis.taskbarRequests.at(-1)),false);
   await page.getByRole("button",{name:"启用无图标后台启动",exact:true}).evaluate(b=>b.click());
   await page.waitForFunction(async()=>!(await window.copilot.call("snapshot")).desktop.visible);
   const hidden=await page.evaluate(()=>window.copilot.call("snapshot"));
   assert.equal(hidden.desktop.trayAvailable,false);assert.equal(hidden.settings.startInBackground,true);
 });
 await check("hotkey conflicts force a visible recovery window and tray instead of trapping an iconless process",async()=>{
   conflict=(await launch("background-conflict")).app;
   const p=await conflict.firstWindow();await p.getByLabel("悬浮问题").waitFor();
   let s;
   const deadline=Date.now()+10000;
   do { s=await p.evaluate(()=>window.copilot.call("snapshot")); if(s.desktop.visible)break; await new Promise(r=>setTimeout(r,100)); } while(Date.now()<deadline);
   assert.equal(s.shortcutRegistered,false);assert.equal(s.desktop.exitShortcutRegistered,false);
   assert.equal(s.desktop.visible,true,JSON.stringify(s.desktop));assert.equal(s.desktop.trayAvailable,true,JSON.stringify(s.desktop));
   assert.match(s.desktop.visibilityFallback,/快捷键被占用/);
   const message=await p.evaluate(async()=>{try{await window.copilot.call("settings",{showTrayIcon:false});return "";}catch(e){return e.message;}});
   assert.match(message,/不能关闭托盘/);
   await conflict.close();conflict=undefined;
 });
 await check("the title bar distinguishes closing to the background from quitting", async () => {
   await page.evaluate(() => window.copilot.call("window", "show"));
   const titlebar = page.locator(".titlebar");
   await titlebar.getByRole("button", { name: "完全退出助手", exact: true }).waitFor();
   await titlebar.getByRole("button", { name: "关闭窗口并继续后台运行", exact: true })
     .evaluate(button => button.click());
   await page.waitForFunction(async () => !(await window.copilot.call("snapshot")).desktop.visible);
   await page.evaluate(() => window.copilot.call("window", "show"));
   await page.getByRole("button", { name: "辅助工作台", exact: true }).evaluate(button => button.click());
   await page.getByRole("button", { name: "近透明悬浮", exact: true }).evaluate(button => button.click());
 });
 await check("the floating quit button ends the process with close-to-background enabled", async () => {
   const quit = page.locator(".usage-view")
     .getByRole("button", { name: "完全退出助手", exact: true });
   await quit.waitFor();
   const child = app.process();
   const closed = app.waitForEvent("close", { timeout: 15000 });
   await quit.evaluate(button => button.click());
   await closed;
   assert.equal(child.exitCode, 0);
   app = undefined;
 });
}catch(error){results.push({name:"background startup suite",status:"failed",error:error.stack});throw error;}
finally{
 await writeFile(resolve(output,packaged?"packaged-background-results.json":"background-results.json"),JSON.stringify({results,note:"Normal visible Windows processes; no recording, API calls, process hiding or detection bypass. Native style and visibility are read-only Win32 observations."},null,2));
 await conflict?.close().catch(()=>{});await app?.close().catch(()=>{});
}
