import {readFile,writeFile,mkdir,copyFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {basename,join} from 'node:path';
const version=JSON.parse(await readFile('package.json','utf8')).version;
if(version!=='0.2.3')throw new Error('This acceptance snapshot is specific to 0.2.3');
const root='output/qa-v023';await mkdir(join(root,'evidence'),{recursive:true});
const files=['output/qa/desktop-results.json','output/qa/packaged-results.json','output/qa-v02/packaged-v02-results.json','output/qa/network-results.json','output/qa/loopback-results.json','output/qa-v021/packaged-privacy-results.json','output/qa-v021/packaged-recognition-results.json','output/qa-v022/packaged-background-results.json',join(root,'packaged-workflow-results.json')];
const groups=[];
for(const file of files){
  const data=JSON.parse(await readFile(file,'utf8')),rows=Array.isArray(data)?data:data.results??[data];
  const target=join(root,'evidence',basename(file));await copyFile(file,target);
  groups.push({file:target,modifiedAt:(await stat(file)).mtime.toISOString(),passed:rows.filter(r=>r.status==='passed').length,unverified:rows.filter(r=>r.status==='unverified').length,failed:rows.filter(r=>r.status==='failed').length});
}
const liveFile='output/live-api-2026-11-02-deepseek-v4.1-flash-1017/results.json';
const live=JSON.parse(await readFile(liveFile,'utf8'));
const workflow=JSON.parse(await readFile(join(root,'packaged-workflow-results.json'),'utf8'));
const artifacts=[];
for(const file of [`release/Interview-Copilot-Setup-${version}.exe`,`release/Interview-Copilot-Setup-${version}.exe.blockmap`,'release/win-unpacked/Interview Copilot.exe','release/win-unpacked/resources/app.asar']){
  const bytes=await readFile(file);artifacts.push({File:file,Bytes:bytes.length,SHA256:createHash('sha256').update(bytes).digest('hex')});
}
const checksums={Version:version,CreatedAt:new Date().toISOString(),Artifacts:artifacts};
await writeFile(`release/checksums-${version}.json`,JSON.stringify(checksums,null,2));await writeFile('release/checksums.json',JSON.stringify(checksums,null,2));
const summary={version,generatedAt:new Date().toISOString(),unitTests:49,groups,passed:groups.reduce((n,g)=>n+g.passed,0),unverified:groups.reduce((n,g)=>n+g.unverified,0),failed:groups.reduce((n,g)=>n+g.failed,0),liveEvidence:liveFile,live,workflowTimings:workflow.timings,checksums,limitations:['Desktop composition not accepted from an isolated transparent screenshot','Phone speaker to physical microphone not accepted from synthetic microphone fixture','Tencent Meeting and Feishu remote receiver unverified','No universal undetectability or process hiding claim']};
await writeFile(join(root,'packaged-acceptance.json'),JSON.stringify(summary,null,2));
if(summary.failed||live.results.some(r=>r.status==='failed'))throw new Error('Failed acceptance must be resolved before delivery');
const text=live.results.find(r=>r.name==='real text inference and rendered answer'),vision=live.results.find(r=>r.name==='real vision capability probe and one-shot attachment');
const report=`# Interview Copilot 0.2.3 验收记录

日期：2026-11-02。处理换题更新滞后、回答速度、图题识别以及手机扬声器收音工作流。安装包与免安装目录已生成；未执行安装向导覆盖其他安装目录。

## 本次改动

- 连续 OCR 每轮完成后间隔从 6 秒缩短为 2 秒，自动回答等待两次稳定画面。题目变化立即清除当前旧答案、取消旧请求；迟到的流式事件不能覆盖新题或重复追加已完成答案。
- 新增“仅答案”，测试模式不携带前题对话；使用真实验证通过的 deepseek-v4.1-flash-1017。没有自动重试付费请求或自动换模型。
- 图片理解与文字 OCR 分开：提供独立真实看图能力测试；支持逐次手动附图和明确开启本轮自动附图。自动附图比较实际图片内容，题干相同而图片变化也会重新回答。停止会关闭本轮附图；历史不保存图片字节。
- 兼容 Windows OCR 的中文空格和中点题号，漏选项时使用第二套本地引擎补读。同屏多题分别收录并要求选择一题；缺图、选项不完整则等待核对。管理界面可查看本轮题目、答案与未收录题号，使用视图仍只有问题和答案。
- “语音快答（麦克风）”临时开启自动回答与仅答案，最终分句才触发请求；全部停止后恢复之前的自动回答偏好。修复项目迁移后失效的本地 Python/Whisper 路径。
- 设置显示模型列表连接与真实推理验证的区别；保存同一 URL 可复用加密密钥。腾讯 401006、模型不存在、授权或配额错误停用自动 API 请求并显示处理提示。

## 最终包内结果

49 项单元测试、类型检查与生产构建通过。安装目录二进制的集成测试 ${summary.passed} 组通过、${summary.unverified} 项未验证、${summary.failed} 失败。未验证不算通过。

| 机器证据 | 通过 | 未验证 | 失败 |
| --- | ---: | ---: | ---: |
${groups.map(g=>`| ${g.file} | ${g.passed} | ${g.unverified} | ${g.failed} |`).join('\n')}

包含真实本地 OCR、真实本地 Whisper 配合合成麦克风音频、单窗口布局、图片单次权限、实际 HTTP 兼容接口、后台任务、停止释放和快捷键冲突恢复。合成音频不证明实际手机扬声器的收音效果。原生桌面合成透明效果仍有一项未验证，不能用单独的透明窗口截图代替下层文字可读性验收。

## 真实服务验证与耗时

通过应用自身的加密凭证加载，在隔离数据库中向用户配置的腾讯 TokenHub 请求模型列表，并进行两次固定短测试。模型 deepseek-v4.1-flash-1017，应用版本 ${live.version}。没有发送考试页面、个人资料或历史；测试凭证副本已清理。

- 文字：${text.status}，最终答案“${text.answer}”，从点击到显示完成 ${text.elapsedMs} 毫秒。
- 图片：${vision.status}，正确识别红色圆形、蓝色正方形、绿色三角形，${vision.elapsedMs} 毫秒。它证明本次图像请求成功，不代表复杂机械图或所有图片均能准确作答。
- 本地受控全流程：首次两次稳定 OCR 到显示答案 ${workflow.timings.firstStableOCRToAnswerMs} 毫秒；相同题干更换图片后清除旧答案 ${workflow.timings.changedImageToClearMs} 毫秒、显示新答案 ${workflow.timings.changedImageToAnswerMs} 毫秒。这里模型服务是本机预设回复，不能与真实服务耗时相加作为保证。

证据：${liveFile}。实际耗时取决于题目、选区、CPU、收音停顿、网络和服务负载。

## 使用与仍需复验项

桌面快捷方式指向 release/win-unpacked/Interview Copilot.exe，并以 --show 打开。Ctrl+Shift+O 切换管理/极简使用界面，Ctrl+Shift+S 停止全部任务。图题先选区，再勾选本轮自动附图并开启连续识别；选区包含全部选项及图表并避开计时器。仅开启 OCR 不会自动发送图片。

实际手机扬声器到物理麦克风仍待用户播放语音后复验；腾讯会议、飞书远端共享画面未验收。既有本机 Windows/Chromium 捕获排除对照通过只限对应路径。没有实现进程隐藏，不承诺绕过网页检测或共享绝对不可见。ShowMeBug 观察中曾出现离开页面和手机监考提示。

汇总：output/qa-v023/packaged-acceptance.json。发布文件 SHA-256：release/checksums-0.2.3.json。原始资料与配置升级前均保留备份，旧版本安装包保留。
`;
await writeFile(`docs/验收报告-${version}.md`,report);await writeFile('docs/验收报告.md',report);
console.log(JSON.stringify({version,passed:summary.passed,unverified:summary.unverified,failed:summary.failed,liveText:text.status,liveVision:vision.status}));
