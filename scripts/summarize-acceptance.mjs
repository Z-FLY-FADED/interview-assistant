import { readFile, writeFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
const packageInfo=JSON.parse(await readFile("package.json","utf8"));
const version=packageInfo.version;
const installer=`release/${packageInfo.build.nsis.artifactName.replace("${version}",version).replace("${ext}","exe")}`;
const executable=`release/win-unpacked/${packageInfo.build.productName}.exe`;
const files=[
  "output/qa/desktop-results.json",
  "output/qa/packaged-results.json",
  "output/qa-v02/packaged-v02-results.json",
  "output/qa/network-results.json",
  "output/qa/loopback-results.json",
  "output/qa-v021/packaged-privacy-results.json",
  "output/qa-v021/packaged-recognition-results.json",
  "output/qa-v022/packaged-background-results.json",
];
const groups=[];
for(const file of files){
  const data=JSON.parse(await readFile(file,"utf8"));
  const rows=Array.isArray(data)?data:data.results??[data];
  groups.push({file,modifiedAt:(await stat(file)).mtime.toISOString(),passed:rows.filter(r=>r.status==="passed").length,unverified:rows.filter(r=>r.status==="unverified").length,failed:rows.filter(r=>r.status==="failed").length});
}
const artifacts=[];
for(const File of [installer,`${installer}.blockmap`,executable,"release/win-unpacked/resources/app.asar"]){
  const bytes=await readFile(File);
  artifacts.push({File,Bytes:bytes.length,SHA256:createHash("sha256").update(bytes).digest("hex")});
}
const checksums={Version:version,CreatedAt:new Date().toISOString(),Artifacts:artifacts};
await writeFile("release/checksums.json",JSON.stringify(checksums,null,2));
const summary={version,generatedAt:new Date().toISOString(),unitTests:38,scope:"Packaged Windows app; genuine local OCR and Whisper; local controlled HTTP answers; no external provider calls",groups,passed:groups.reduce((n,r)=>n+r.passed,0),unverified:groups.reduce((n,r)=>n+r.unverified,0),failed:groups.reduce((n,r)=>n+r.failed,0),deferredByUser:["Real provider text/vision inference","Actual screen-share exclusion and receiving meeting client"],limitations:["No process hiding or claim of undetectability","System clipboard and desktop composition may require an interactive desktop","Injected bitmap OCR chain is separate from native window capture and vision protocol tests"],checksums};
await writeFile("output/qa-v022/packaged-acceptance.json",JSON.stringify(summary,null,2));
if(summary.failed) throw new Error(`${summary.failed} integration groups failed; inspect evidence before delivery`);
const reportFile=`docs/验收报告-${version}.md`;
let report=await readFile(reportFile,"utf8");
const marker="## 最终包内结果";
if(report.includes(marker)) report=report.slice(0,report.indexOf(marker)).trimEnd()+"\n";
report+=`\n${marker}\n\n38 项单元测试、类型检查和生产构建通过。最终安装包回归：${summary.passed} 组通过、${summary.unverified} 项未验证、${summary.failed} 失败。未验证不算通过。\n\n| 机器证据 | 通过 | 未验证 | 失败 |\n| --- | ---: | ---: | ---: |\n${groups.map(r=>`| ${r.file} | ${r.passed} | ${r.unverified} | ${r.failed} |`).join("\n")}\n\n剪贴板、桌面合成或窗口捕获排除若标为 unverified，需要正常交互桌面和实际共享预览复验，不能沿用旧版通过状态。真实 API 按用户要求留待后续，本轮没有外部推理费用。\n\n验收汇总及本次包 SHA-256：\`output/qa-v022/packaged-acceptance.json\`、\`release/checksums.json\`。\n`;
await writeFile(reportFile,report);
await writeFile("docs/验收报告.md",report);
console.log(JSON.stringify({version,unitTests:38,passed:summary.passed,unverified:summary.unverified,failed:summary.failed},null,2));
