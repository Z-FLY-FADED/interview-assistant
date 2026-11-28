import { _electron as electron } from 'playwright';
import initSqlJs from 'sql.js';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { readFile, writeFile, mkdir, copyFile, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolvePackagedExecutable } from './packaged-executable.mjs';

// Explicitly invoked live acceptance: two small provider requests at most.
// No credentials are printed or decrypted by this harness. The app uses safeStorage.
const requestedModel = process.env.COPILOT_TEST_MODEL;
const testDate = '2026-11-02';
const output = resolve('output', requestedModel ? `live-api-${testDate}-${requestedModel.replace(/[^a-zA-Z0-9.-]/g,'_')}` : `live-api-${testDate}`);
const isolated = resolve('.test-data', `live-api-${Date.now()}`);
await mkdir(output, { recursive: true });
await mkdir(isolated, { recursive: true });
const source = join(process.env.APPDATA, 'Interview Copilot');
const SQL = await initSqlJs({ locateFile: () => resolve('node_modules/sql.js/dist/sql-wasm.wasm') });
const original = new SQL.Database(await readFile(join(source, 'copilot.sqlite')));
const query = original.exec("SELECT value FROM settings WHERE key='preferences'");
const saved = JSON.parse(query[0]?.values[0]?.[0] || '{}');
original.close();
if (!saved.model || !saved.apiBaseUrl) throw new Error('No saved API URL/model');
const preferences = { ...saved, model: requestedModel || saved.model, cloudEnabled: true, overlay: false, compact: false, alwaysOnTop: false,
  clickThrough: false, startInBackground: false, showTaskbarIcon: true, showTrayIcon: true,
  shortcut: 'Control+Alt+Shift+F11', autoDetect: false, saveHistory: false,
  mode: 'practice', answerStyle: '仅答案', captureProtection: false };
const db = new SQL.Database();
db.run('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
db.run("INSERT INTO settings VALUES ('preferences', ?)", [JSON.stringify(preferences)]);
await writeFile(join(isolated, 'copilot.sqlite'), db.export());
db.close();
await copyFile(join(source, 'api-key.enc'), join(isolated, 'api-key.enc'));
// Windows Chromium safeStorage also needs the encrypted profile master key.
await copyFile(join(source, 'Local State'), join(isolated, 'Local State'));

GlobalFonts.registerFromPath('C:/Windows/Fonts/msyh.ttc', 'LiveQA');
const visualCanvas = createCanvas(640, 240), visual = visualCanvas.getContext('2d');
visual.fillStyle = 'white'; visual.fillRect(0, 0, 640, 240);
visual.fillStyle = '#e00000'; visual.beginPath(); visual.arc(110,120,58,0,Math.PI*2); visual.fill();
visual.fillStyle = '#004be0'; visual.fillRect(262,62,116,116);
visual.fillStyle = '#009b27'; visual.beginPath(); visual.moveTo(530,55); visual.lineTo(465,180); visual.lineTo(595,180); visual.closePath(); visual.fill();
const picture = visualCanvas.toDataURL('image/png');
const textCanvas = createCanvas(1200, 800), ink = textCanvas.getContext('2d');
ink.fillStyle = 'white'; ink.fillRect(0,0,1200,800); ink.fillStyle = 'black'; ink.font = '48px LiveQA';
['单选题：2 + 3 = ?', 'A. 4', 'B. 5', 'C. 6', 'D. 7'].forEach((line,i)=>ink.fillText(line,70,100+i*135));
const ocrPicture = textCanvas.toDataURL('image/png');
const report = { date: testDate, providerOrigin: new URL(saved.apiBaseUrl).origin,
  model: preferences.model, results: [], inferenceAttempts: 0,
  note: 'Isolated fresh database, encrypted credential copy, synthetic capture sources. No actual assessment content transmitted. Not proof of native capture or remote sharing exclusion.' };
const env = { ...process.env, COPILOT_DATA_DIR: isolated }; delete env.ELECTRON_RUN_AS_NODE;
let application;
const record = (name, status, extra={}) => { const result={name,status,...extra}; report.results.push(result); console.log(JSON.stringify(result)); };
try {
  application = await electron.launch({ executablePath: resolvePackagedExecutable(), args: [], env });
  const page = await application.firstWindow(); page.setDefaultTimeout(20000);
  await page.waitForFunction(()=>Boolean(window.copilot));
  const meta = await page.evaluate(()=>window.copilot.call('snapshot'));
  report.version = meta.version;
  record('encrypted configuration loaded by packaged app', meta.auth.hasKey && meta.auth.encrypted ? 'passed' : 'failed');
  try {
    const models = await page.evaluate(()=>window.copilot.call('models'));
    record('real provider model discovery', 'passed', { modelCount: models.length, selectedListed: models.includes(preferences.model) });
  } catch(error) { record('real provider model discovery', 'failed', { error: error.message }); }

  async function ask(question) {
    await page.getByLabel('当前问题', {exact:true}).fill(question);
    const started=Date.now(); report.inferenceAttempts++;
    await page.getByRole('button',{name:'生成回答',exact:true}).click();
    await page.waitForFunction(()=>{
      const alert=document.querySelector('[role="alert"]');
      return Boolean(alert?.textContent?.trim()) || document.body.innerText.includes('回答：已完成') ||
        [...document.querySelectorAll('.status-strip span')].some(el=>el.textContent.includes('已完成'));
    }, undefined, {timeout:135000});
    const outcome=await page.evaluate(()=>({
      answer:document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value || '',
      error:document.querySelector('[role="alert"]')?.textContent || '',
    }));
    if(outcome.error) throw new Error(outcome.error);
    return {answer:outcome.answer,elapsedMs:Date.now()-started};
  }
  let textPassed=false;
  try {
    const result=await ask('连接测试：2+3等于多少？请只输出一个数字，不要解释。');
    textPassed=/(?:^|\D)5(?:\D|$)/.test(result.answer);
    record('real text inference and rendered answer',textPassed?'passed':'failed',result);
    await page.screenshot({path:join(output,'text-answer.png')});
  }catch(error){record('real text inference and rendered answer','failed',{error:error.message});}

  async function selectFixture(image) {
    await application.evaluate(({desktopCapturer,nativeImage},image)=>{
      globalThis.liveQAPicture=image;
      desktopCapturer.getSources=async()=>[{id:'window:987654:0',name:'Local acceptance fixture',display_id:'',thumbnail:nativeImage.createFromDataURL(globalThis.liveQAPicture)}];
    },image);
    await page.getByRole('button',{name:'选择屏幕',exact:true}).click();
    await page.getByRole('dialog',{name:'选择捕获来源'}).getByRole('button',{name:'Local acceptance fixture'}).click();
    await page.getByRole('button',{name:'使用完整画面',exact:true}).click();
  }
  if(textPassed && process.env.COPILOT_TEST_TEXT_ONLY !== '1'){
    try {
      await page.evaluate(()=>window.copilot.call('settings',{visionEnabled:true}));
      await page.reload(); await page.getByLabel('当前问题',{exact:true}).waitFor();
      await selectFixture(picture);
      await page.getByLabel('当前问题',{exact:true}).fill('请识别图片，从左到右依次给出三个图形的颜色和形状。只用一句话回答。');
      await page.getByRole('button',{name:'截取图片预览',exact:true}).click();
      await page.getByRole('button',{name:'确认附图到下一次手动提问',exact:true}).click();
      const result=await ask('请识别图片，从左到右依次给出三个图形的颜色和形状。只用一句话回答。');
      const correct=/红[\s\S]*圆[\s\S]*蓝[\s\S]*(?:方|矩形)[\s\S]*绿[\s\S]*三角/.test(result.answer);
      record('real vision capability probe and one-shot attachment',correct?'passed':'failed',result);
      await page.screenshot({path:join(output,'vision-answer.png')});
    }catch(error){record('real vision capability probe and one-shot attachment','failed',{error:error.message});}
  }else record('real vision capability probe and one-shot attachment','unverified',{reason: textPassed ? 'Text-only preflight for live microphone test; image not requested.' : 'Text inference failed; no extra paid request attempted.'});
  try {
    await selectFixture(ocrPicture);
    await page.getByRole('button',{name:'手动 OCR',exact:true}).click();
    await page.waitForFunction(()=>{
      const value=document.querySelector('textarea[aria-label="当前问题"]')?.value||'';
      return /单选题/.test(value)&&/2\s*\+\s*3/.test(value)&&/D[.、．\s]*7/.test(value);
    },undefined,{timeout:45000});
    const text=await page.getByLabel('当前问题',{exact:true}).inputValue();
    record('genuine local OCR on fixture bitmap',/A[.、．\s]*4/.test(text)&&/D[.、．\s]*7/.test(text)?'passed':'failed',{text});
    await page.screenshot({path:join(output,'ocr-fixture.png')});
  }catch(error){record('genuine local OCR on fixture bitmap','failed',{error:error.message});}
  try {
    await page.getByRole('button',{name:'全部停止',exact:true}).click();
    await page.getByText('回答：已停止',{exact:true}).waitFor();
    record('stop control ends tasks without changing formal profile','passed');
  }catch(error){record('stop control ends tasks without changing formal profile','failed',{error:error.message});}
  const consoleSnapshot=await page.evaluate(()=>({question:document.querySelector('textarea[aria-label="当前问题"]')?.value,answer:document.querySelector('textarea[aria-label="回答内容（可编辑）"]')?.value}));
  report.finalUI=consoleSnapshot;
} catch(error) {record('live acceptance harness','failed',{error:error.message});}
finally {
  if(application)await application.close().catch(()=>{});
  await unlink(join(isolated,'api-key.enc')).catch(()=>{});
  await unlink(join(isolated,'Local State')).catch(()=>{});
  report.encryptedTestCopyRemoved=!(await import('node:fs')).existsSync(join(isolated,'api-key.enc'))&&!(await import('node:fs')).existsSync(join(isolated,'Local State'));
  await writeFile(join(output,'results.json'),JSON.stringify(report,null,2));
  console.log('REPORT '+join(output,'results.json'));
}
