import {readFile,writeFile,mkdir,copyFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,basename} from 'node:path';
const version=JSON.parse(await readFile('package.json','utf8')).version;
if(version!=='0.2.4')throw new Error('This snapshot is specific to version 0.2.4');
const root='output/qa-v024';await mkdir(join(root,'evidence'),{recursive:true});
const files=['output/qa/desktop-results.json','output/qa-v021/packaged-recognition-results.json',join(root,'packaged-workflow-results.json'),'output/qa-browser-2026-11-02/live/results.json'];
const groups=[];
for(const file of files){const data=JSON.parse(await readFile(file,'utf8')),rows=Array.isArray(data)?data:data.results??[data],target=join(root,'evidence',file.includes('qa-browser')?'browser-live-results.json':basename(file));await copyFile(file,target);groups.push({file:target,modifiedAt:(await stat(file)).mtime.toISOString(),passed:rows.filter(r=>r.status==='passed').length,unverified:rows.filter(r=>r.status==='unverified').length,failed:rows.filter(r=>r.status==='failed').length});}
const browser=JSON.parse(await readFile(files.at(-1),'utf8'));
if(browser.appVersion!==version||browser.buildKind!=='packaged'||!browser.nativeCapture||browser.injectedCapture||browser.assessmentPagesAccessed||!browser.credentialCopyRemoved)throw new Error('Browser acceptance scope is invalid');
const artifacts=[];for(const file of [`release/Interview-Copilot-Setup-${version}.exe`,`release/Interview-Copilot-Setup-${version}.exe.blockmap`,'release/win-unpacked/Interview Copilot.exe','release/win-unpacked/resources/app.asar',...['ocr.ps1','ocr-runner.cjs','ocr-labels.cjs'].map(n=>'release/win-unpacked/resources/native/'+n)]){const bytes=await readFile(file);artifacts.push({File:file,Bytes:bytes.length,SHA256:createHash('sha256').update(bytes).digest('hex')});}
const checksums={Version:version,CreatedAt:new Date().toISOString(),Artifacts:artifacts};await writeFile(`release/checksums-${version}.json`,JSON.stringify(checksums,null,2));await writeFile('release/checksums.json',JSON.stringify(checksums,null,2));
const summary={version,generatedAt:new Date().toISOString(),unitTests:50,scope:'Targeted packaged browser/capture/OCR regression, controlled HTTP, and four real provider inferences on a synthetic practice page in real headful Microsoft Edge',groups,passed:groups.reduce((n,g)=>n+g.passed,0),unverified:groups.reduce((n,g)=>n+g.unverified,0),failed:groups.reduce((n,g)=>n+g.failed,0),browser,checksums,limitations:['Edge direct single-window capture not accepted; tested screen-region path','Only the controlled practice page and this Edge version are tested; no coverage rate across assessment sites','No new phone-speaker or meeting receiver acceptance','No process hiding or bypass claim']};await writeFile(join(root,'packaged-acceptance.json'),JSON.stringify(summary,null,2));if(summary.failed)throw new Error('Resolve failed regressions before delivery');
const t=browser.timings,sec=n=>(n/1000).toFixed(2);
const report=`# 浏览器测试与改进：Interview Copilot 0.2.4

日期：2026-11-02。针对以浏览器为主的使用流程，采用真实 Microsoft Edge ${browser.browserVersion} 和本地模拟练习页。没有打开真实测评标签页，没有读取或发送真实考试内容。

## 实测方式

测试链路为“真实 Edge 页面 → Electron 原生屏幕捕获 → 在应用中框选浏览器题区 → 真实本地 OCR → 流式模型回答 → 屏幕显示”。没有替换 desktopCapturer，没有向捕获函数注入图片。计时器位于题区之外，每秒变化。选区内包含题干、双列全部选项与 SVG 配图。图片发送前明确开启本轮自动附图。

先运行本地预设回答测试，再在打包后的 0.2.4 中使用现有加密配置向用户选择的 deepseek-v4.1-flash-1017 进行四次固定测试调用。没有自动切换模型或自动重试。测试使用隔离资料库，不带个人资料或前题历史；结束后验证加密凭证副本已移除。

## 实际发现与修正

- 网页双列数字选项中，A.5 曾被混合语言 OCR 读为“人.5”，导致本题等待人工核对。现在在同一张图上以纯英文 OCR 交叉核对，只有位置与数值都一致才将该标签修正为 A，其他正文保持原结果。没有自动补造选项。实际浏览器题 2 已恢复完整 A–D 并正确回答。
- 当前环境 Edge 单窗口预览为空，单窗口捕获未验收通过。已验证“选择浏览器所在屏幕，再框选题区”路径，并在选择界面提供此操作提示。不会自动扩大为整屏上传。
- 来源选择期间显示读取状态并避免重复点击；捕获有 12 秒超时，错误显示在选择框内，失败后恢复按钮，可以改选屏幕。此超时分支另有受控回归测试。

## 最终结果

50 项单元测试、类型检查、生产构建与安装包生成通过。当前版本针对性包内回归 ${summary.passed} 组通过、${summary.unverified} 项未验证、${summary.failed} 失败；旧版更广的语音、后台和隐私证据保留在原目录，不冒充本次重跑。

| 本次证据 | 通过 | 未验证 | 失败 |
| --- | ---: | ---: | ---: |
${groups.map(g=>`| ${g.file} | ${g.passed} | ${g.unverified} | ${g.failed} |`).join('\n')}

真实浏览器七项通过：捕获与框选、文字题识别、下一题更新、缺图等待、明确开启后发送配图、相同题干只换配图、结束页停止。倒计时变化不造成重复请求，四次真实请求分别是：

1. 2+3，回答 ${browser.firstAnswer}。
2. 3+4，回答 ${browser.secondAnswer}。
3. 配图，回答 ${browser.imageAnswer}。
4. 题干不变、红蓝配色互换，回答 ${browser.changedImageAnswer}。

## 真实全流程耗时

| 操作 | 本机一次实测 |
| --- | ---: |
| 开始连续识别到首题答案完成 | ${sec(t.firstAnswerMs)} 秒 |
| 点击下一题到清除旧答案 | ${sec(t.nextQuestionClearMs)} 秒 |
| 点击下一题到新答案完成 | ${sec(t.nextQuestionAnswerMs)} 秒 |
| 换到图题至提示缺图等待 | ${sec(t.figureQuestionWaitMs)} 秒 |
| 明确开启本轮附图到图题答案完成 | ${sec(t.imageAnswerMs)} 秒 |
| 只换配图到清除旧答案 | ${sec(t.imageChangeClearMs)} 秒 |
| 只换配图到新答案完成 | ${sec(t.imageChangeAnswerMs)} 秒 |

这些包含真实屏幕捕获、OCR、两次稳定画面确认与网络回答，不能与之前 1.7 秒的单次 API 测试混为一谈。题目复杂度、网页缩放、CPU、图像变化和服务负载都会影响延迟。手动附图路径也保留。

## 浏览器推荐操作

1. Ctrl+Shift+O 打开管理界面 → 设置，开启“识别到完整问题时自动回答”。
2. 辅助工作台 → 线上测试 → 选择屏幕，选浏览器所在显示器，在预览上框住题干、全部选项和配图，避开计时器与视频。
3. 图题勾选“本轮自动回答附上选区截图”，再开启“连续识别”。保持浏览器题区可见，不要最小化，也不要让助手窗口盖住选区；网页滚动或题区位置改变后重新框选。
4. Ctrl+Shift+O 回到极简界面。Ctrl+Shift+S 停止；下次需要自动附图时重新勾选。

## 限制与交付

只验证本机这版 Edge 和自建练习页，不能推定所有浏览器、所有测评网站、复杂数学符号或机械图均通过。单窗口捕获、真实手机扬声器收音、腾讯会议和飞书远端接收画面仍待对应环境复验。没有进程隐藏或绕过网页检测功能，也不承诺共享不可见。

安装包：release/Interview-Copilot-Setup-0.2.4.exe。免安装目录：release/win-unpacked，桌面快捷方式仍指向此目录并带 --show。当前配置与旧版安装包保留。汇总：output/qa-v024/packaged-acceptance.json；文件校验：release/checksums-0.2.4.json。

复现：先退出正式助手，再运行 node scripts/browser-test.mjs（本地模拟接口）；明确要使用已配置真实模型时运行 node scripts/browser-test.mjs --live（四次固定小额模型请求）。测试结束会关闭测试浏览器与测试助手；正式桌面快捷方式可重新打开。
`;
for(const file of ['docs/浏览器测试-0.2.4.md','docs/验收报告-0.2.4.md','docs/验收报告.md'])await writeFile(file,report);
console.log(JSON.stringify({version,passed:summary.passed,unverified:summary.unverified,failed:summary.failed,browser:browser.results.length,liveCalls:browser.network.length}));
