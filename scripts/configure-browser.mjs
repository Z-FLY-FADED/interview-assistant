// Apply browser-practice defaults only while the formal application is exited.
import initSqlJs from 'sql.js';
import {readFile,writeFile,copyFile,mkdir,rename} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
const running=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`@(Get-CimInstance Win32_Process -Filter "Name='Interview Assistant.exe' OR Name='Interview Copilot.exe'" | Where-Object { $_.CommandLine -notmatch '--type=' }).Count`],{encoding:'utf8',windowsHide:true}).trim();
if(Number(running))throw new Error('Exit the formal application before applying browser defaults');
const evidence=JSON.parse(await readFile('output/qa-v024/packaged-acceptance.json','utf8'));
if(evidence.version!=='0.2.4'||evidence.failed||evidence.browser.results.length!==7||evidence.browser.results.some(r=>r.status!=='passed'))throw new Error('Packaged real-browser acceptance is required');
const root=join(process.env.APPDATA,'Interview Copilot'),file=join(root,'copilot.sqlite'),backup=join(root,'backups',`20261102-browser-${Date.now()}`);await mkdir(backup,{recursive:true});
for(const name of ['copilot.sqlite','api-key.enc','Local State'])if(existsSync(join(root,name)))await copyFile(join(root,name),join(backup,name));
const SQL=await initSqlJs({locateFile:()=>resolve('node_modules/sql.js/dist/sql-wasm.wasm')}),db=new SQL.Database(await readFile(file));
const preferences=JSON.parse(db.exec("SELECT value FROM settings WHERE key='preferences'")[0].values[0][0]);
Object.assign(preferences,{mode:'practice',answerStyle:'仅答案',autoDetect:true,overlay:true});
db.run("UPDATE settings SET value=? WHERE key='preferences'",[JSON.stringify(preferences)]);await writeFile(file+'.browser.tmp',db.export());db.close();await rename(file+'.browser.tmp',file);
const report={mode:preferences.mode,answerStyle:preferences.answerStyle,autoDetect:preferences.autoDetect,model:preferences.model,visionEnabled:preferences.visionEnabled,cloudEnabled:preferences.cloudEnabled,backup,recordingStarted:false,screenCaptureStarted:false};
await writeFile('output/qa-v024/deployed-preferences.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
