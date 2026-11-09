# Interview Copilot 个人桌面助手

Windows 11 / Electron 45 / React / TypeScript。默认打开接近透明的单窗口，只显示「收录的问题」与「回答内容」。管理视图与使用视图共用同一个原生窗口。

## 安装与使用

从 [GitHub Release v0.2.8](https://github.com/Z-FLY-FADED/interview-copilot/releases/tag/v0.2.8) 下载并运行 `Interview-Copilot-Setup-0.2.8.exe`。升级前先退出正在运行的旧版。安装包适用于 Windows 11 x64，发布页提供 SHA-256 校验值。

在悬浮窗右上角点击「工作台」，或按 **Ctrl+Shift+O** 切换。可直接输入问题，也可在「问题来源」中选择音频转录或屏幕识别。核对题目后点击「生成回答」。底栏显示采集和问答状态，并提供取消、暂停和停止操作。

使用本机账号时，先安装官方 Codex CLI 并运行 `codex login`，用自己的 ChatGPT 账号完成登录。然后在「设置 → 模型与问答」点击「连接本机 Codex」。应用检测到本地 ChatGPT 登录后启用低推理、网页搜索和仅答案。之后启动语音或连续 OCR，就能对完整问题快答。安装包可以交给其他使用者，每人独立登录并使用自己账号的 Codex 用量。Codex 连接不需要在助手里填 API Key，原有 API 配置可通过「使用 API 问答」切回。附图在切换服务后需要重新确认。[Codex 登录指南](https://learn.chatgpt.com/docs/developer-commands#codex-login)

在「设置 → 模型与问答」的 API Key 栏填写 OpenAI 官方密钥，再点击「连接并验证 GPT 搜索快答」。程序用固定问题验证网页搜索和引用，通过后加密保存密钥并切换到 GPT-5.4 Mini。快答使用低推理、较小的搜索上下文和流式仅答案，引用可在工作台或悬浮窗中点击查看。启动语音或连续识别后，完整问题会进入搜索快答。测试和后续搜索按 OpenAI API 计费。搜索请求使用当前问题和已确认的附图。[OpenAI Web Search](https://developers.openai.com/api/docs/guides/tools-web-search)

0.2.4 增加真实 Edge 网页端到端测试：浏览器实际画面 → 原生屏幕捕获 → 框选题区 → 本地 OCR → 回答显示。浏览器场景优先选择所在屏幕并框题，避开计时器；当前本机 Edge 的单窗口预览不可用，不将这条单窗口路径标为通过。网页双列数字选项的 A 被中英 OCR 误读时，使用纯英文 OCR 在相同位置、相同数值上的实际证据修正标签；核对失败仍会等待人工处理。捕获超时会在来源选择框中提示并恢复选择按钮。详见 `docs/浏览器测试-0.2.4.md`。

首次启动后，按 **Ctrl+Shift+O** 打开管理界面，在设置里填写模型服务的 **API URL 和 API Key**，点击「保存并连接」。程序会通过该服务的 `/models` 读取模型列表，选择可用文本模型。读取列表不会发送问答；它不证明模型已完成真实推理。没有列表接口时，可手动填写模型 ID，再打开 API 问答开关。问答用量按对应服务商规则计费，ChatGPT 订阅不会抵扣普通 API 账单。

支持 OpenAI 兼容 Chat Completions 和 Responses 两种流式协议。自动模式下，OpenAI 官方地址使用 Responses，其他兼容地址使用 Chat Completions；可在设置中手动切换。兼容不同模型的前提是服务商提供对应协议，不包含所有厂商的私有原生协议。不会在失败时自动换服务、换密钥、换计费路径或重复提交推理请求。

API URL 可填写服务根地址、`/v1` 等完整前缀，或完整的 `/chat/completions`、`/responses` 地址。程序会保留服务商路径并移除末尾的具体请求端点。根地址的 `/models` 返回 404 时，仅尝试同一主机的 `/v1/models`。远程服务要求 HTTPS，本机 `localhost`、`127.0.0.1` 可使用 HTTP，并允许空密钥。密钥与服务地址绑定；不会跟随 HTTP 重定向发送密钥。

在「个人资料库」中导入 PDF、DOCX、TXT、Markdown，或添加项目经历、岗位 JD、技术笔记。资料可编辑、删除；原始文件不被修改。检索使用中文双字片段和英文术语匹配，只发送排名最高的少量片段。0.2.0 会在本地提取教育背景、工作经历、项目经历、技术栈、职责、难点、方案、成果与求职目标，保留原文行号；缺失字段留空，并允许逐项补充、修改和核对。自动字段属于待核实资料，不能冒充已确认事实。字段独立于导入原文保存，不会覆盖原始文件；检索会使用字段并去除重复事实。它不是语义向量数据库，字段提取采用可追溯的本地规则，不保证所有简历版式均可完整识别。

面试准备时，可手动输入问题，或配置并开启本地语音。练习测试时，点击「选择屏幕」选择屏幕或窗口，在截图上框选题目区域，再手动 OCR 或开启连续识别。0.2.5 在识别到新内容后缩短首次复查间隔，保留两次稳定确认。选区像素完全相同时复用本地 OCR 结果，短暂空白时等待页面恢复，连续三次读不到题目时提示检查选区。识别结果不像题干时，可编辑文字后手动提交。选区应包含题干、全部选项和配图，避开计时器。「识别到完整问题时自动回答」默认关闭，需单独启用。

0.2.3 支持「仅答案」，减少解释和测试题之间的历史上下文。换题立即清除旧答案并取消旧请求，迟到的流式片段不能覆盖新题。题号和同屏多题记录在管理页的「本次识别记录」，选择记录可恢复已有文字；不会因此自动再次调用 API。同屏多题须选择其中一题。识别到明确提交完成提示后停止采集，不执行网页提交。

先在设置中点击「测试当前模型」，再点「测试看图能力」；它们各进行一次固定测试调用，显示耗时。模型列表可读不代表推理可用，文字成功也不代表图片可用。麦克风快答使用「语音快答（麦克风）」按钮，临时开启自动回答和仅答案；手机打开扬声器后对着电脑麦克风播放。停止全部任务会释放采集并恢复先前自动回答偏好；真实延迟仍取决于收音、停顿、CPU 和服务商。

## 极简透明使用界面

默认背景仅 **4% 不透明度**，管理设置中可调整为 0%–50%。这控制背景填充，文字保持可读；浅色底软件选深色文字，深色底软件选浅色文字。它不是把整块深色面板一起变淡。可拖动「收录的问题」或「回答内容」标题区域移动窗口，可从边缘缩放。

使用中只有一个窗口。按 Ctrl+Shift+O 切换到管理视图，再按一次返回使用视图。悬浮窗右上角也提供「工作台」入口。开启鼠标穿透后，点击会交给下方软件，必须用快捷键恢复交互。恢复快捷键未注册成功时，程序拒绝开启穿透；每次重启均恢复可交互状态。

| 快捷键 | 功能 |
| --- | --- |
| Ctrl+Shift+O | 极简使用视图 / 管理视图 |
| Ctrl+Shift+I | 开启 / 关闭鼠标穿透 |
| Ctrl+Shift+Space | 显示 / 隐藏窗口，可在设置修改 |
| Ctrl+Enter | 使用视图内提交问题 |
| Ctrl+Shift+Enter | 全局提交当前问题 |
| Ctrl+Shift+P | 暂停 / 恢复采集任务 |
| Ctrl+Shift+S | 停止全部采集与请求 |

透明不会消除文字本身的占用；需要时把窗口移到页面空白位置。默认未启用窗口捕获排除，悬浮窗可能出现在共享屏幕与截图中。独占全屏、安全桌面等场景受 Windows 限制。后台运行使用普通托盘进程，不隐藏任务管理器记录，不提供监考检测绕过，也不承诺不可检测。

## 0.2.2 无图标后台启动

在「设置 → 悬浮与窗口」点击“启用无图标后台启动”，会保存后台启动、隐藏任务栏与托盘图标、关闭窗口后继续后台的偏好。下次打开时不弹窗、不创建托盘；普通重复打开也保持后台。按 **Ctrl+Shift+Space** 显示/隐藏界面，按 **Ctrl+Shift+Q** 完全退出。快捷键冲突时会显示恢复入口；全新数据目录默认保留可见窗口。

也可显式运行 `Interview Copilot.exe --show` 找回界面。隐藏图标不隐藏正常 Windows 进程，也不自动启动采集或付费问答。本机交付时已启用这组偏好，升级继承本地配置。

[GitHub 核查记录](docs/GitHub窗口行为核查-2026-10-30.md)说明参考项目采用的窗口策略及限制，不把项目宣传当成“不可检测”证据。

## 托盘后台与共享预览

在「设置 → 悬浮与窗口」中，可启用“关闭窗口时继续在托盘运行”，或点击“后台运行（隐藏窗口）”。已主动启动的语音、连续 OCR 和回答会继续运行。双击托盘图标、右键选择“显示主界面”或使用显示快捷键恢复；托盘菜单提供暂停、停止和彻底退出。恢复窗口会关闭鼠标穿透，避免无法操作。默认关闭“关闭到托盘”，原有退出习惯不变。

“从屏幕捕获中排除此窗口”默认关闭，调用 [Electron setContentProtection](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows)。Windows 使用 `WDA_EXCLUDEFROMCAPTURE`，只对支持的捕获路径有效；[微软官方说明](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowdisplayaffinity)不保证严格保护。该设置不隐藏系统进程，不等于任何会议软件都无法看到，必须先查看共享预览。0.2.2 已通过本机桌面捕获与独立真实 Chromium WebRTC 的开关画面对照，包含隐藏/恢复与改变尺寸后复验；具体会议软件和远端接收画面仍待验收。不能从这两条本机路径推定所有共享都不可见。

0.2.1 对送入 OCR 的过大截图等比例缩小，避免超过 Windows OCR 引擎尺寸限制；原始截图预览与附图不会因此被替换。选项编号缺失时尝试第二套本地 OCR，仍不完整时停止该题自动回答并提示核对，不推测缺失内容。识别失败会结束“识别中”状态；临时空捕获帧只重取一次，不重试付费问答。

## 本地语音安装

项目中的本地转录采用 faster-whisper，CPU int8，无需额外 OpenAI 转录额度。开发本机已准备 `.venv/Scripts/python.exe` 和 `models/whisper-base`，可直接在设置中选择这两个路径。

在其他电脑使用时，先安装 Python 3.13，再在本项目目录运行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\native\setup-speech.ps1
```

该操作安装锁定版本依赖并下载 Systran 的 multilingual Whisper base 模型，模型约 145 MB。安装后选择生成的 Python 和模型文件夹，点击「检查转录环境」。模型目录必须包含 `model.bin`、`config.json`、`tokenizer.json` 和 `vocabulary.txt` 等下载文件。安装包不内嵌完整 Python 与 Whisper 模型；已配置的本地 Python 可直接复用。

PyAV 固定为 16.1.0，避免新版本移除 `metadata_errors` 参数造成转录失败。Python 锁定清单位于 `native/requirements-lock.txt`。官方 PyPI 下载慢时，可在明确选择镜像后手动安装相同清单，例如：

```powershell
.\.venv\Scripts\python.exe -m pip install -r .\native\requirements-lock.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
```

语音根据停顿分段，最长约 8 秒一段；讲话期间约每 2 秒对当前分句做本地滚动转录，显示“临时识别（待确认）”，停顿后输出最终分句。这不是逐字声学解码，实际延迟取决于 CPU 和模型。只有最终分句参与问题检测与自动问答；过时临时任务会被合并，不能挤占最终任务。暂停、停止与重启会取消旧会话，旧进程迟到消息不会覆盖新会话。麦克风与系统回环是两个独立来源，本版本同一时刻只采集一个来源。系统回环由 Electron 的 Windows loopback 实现，需实际播放设备正常工作；麦克风拒绝访问、设备移除或静音会显示错误或等待声音。暂停会释放设备，恢复会尝试重新打开原先音频来源。

## OCR

中文优先使用 Windows 内置 OCR；缺少语言包、英文短选项等场景使用随程序打包的 Tesseract.js 中英文本地模型。选项缺失或不足两个时尝试第二引擎补读，仍不完整则等待人工核对。OCR 在独立 utility 进程中执行，模型不在运行时从 CDN 下载。截图默认只供本地 OCR，不随问答上传。图表视觉理解需支持图片的模型：先验证看图能力，再选择题目区域。手动路径是“截取图片预览”→“确认附图到下一次手动提问”→“生成回答”；自动路径需明确勾选“本轮自动回答附上选区截图”并开启连续识别和自动回答。自动路径在两次画面稳定后发送当前选区，有图像用量；停止全部任务会关闭本轮自动附图。题干相同而图像变化时也会重新识别并清除旧答案。缺少配图的图题会等待补图。更换模型、协议或服务后，图片开关自动关闭。本机限制为 PNG、8 MB、单边 8192 像素及 2000 万像素以内。历史只保存文字，不保存图片字节；读不清的图表仍需人工核对，服务商拒绝图片时不自动退回文字重试。扫描 PDF 没有文本层时，需先在屏幕上打开进行 OCR。

## 数据与隐私

默认目录：`%APPDATA%/Interview Copilot/`。设置页面可打开实际目录。`copilot.sqlite` 保存设置、资料及可选问答历史；`api-key.enc` 使用 Electron safeStorage / Windows DPAPI 加密。密钥不回传前端，不存日志，不写入源码。加密保护的是密钥，资料库本身不是加密数据库。

截图临时文件在 OCR 完成后删除；语音临时 WAV 在转录后删除，停止进程时 Python finally 可能来不及执行，转录引擎启动时会清理本应用超过 10 分钟的残留 WAV。关闭历史记录后不再保存新的问答；历史最多 200 条。设置提供删除密钥、清空历史和删除全部本地资料的操作。首次升级旧数据库会生成 `copilot.pre-0.2.sqlite`。清空历史只清活动数据库，升级备份会保留；“删除全部本地数据”经确认后也会清理该升级备份，以及本应用 `backups/日期时间/` 中的数据库和密钥备份，不跟随目录链接，不删除原始导入文件或项目源码备份。退出不会在服务商端撤销 API Key，需到相应服务商控制台操作。

默认云端请求包含当前问题、最多 4 个相关资料片段；面试模式最多 3 轮必要文字上下文，测试模式不带前题对话。逐次附图或明确开启本轮自动附图时，还会发送对应选区截图，可能产生图像输入用量。Responses 请求使用 `store:false`；兼容 Chat Completions 服务是否保留请求，由其服务条款决定。自动答题默认关闭；语音、截图、连续识别均需主动启动。429、401、403、模型不存在、腾讯 401006 等配置错误会停用 API 问答开关，需要处理后手动恢复。网络错误不自动重试，不切换到其他服务。

## 开发、测试与打包

```powershell
npm ci
npm run dev
npm test
npm run test:desktop
npm run test:integration
npm run pack
```

需要 Node.js 24 与 npm。`npm run dev` 构建并启动原生 Electron 窗口，`npm start` 启动已构建版本。源码前端和预加载桥接分别编译，renderer 开启沙盒、上下文隔离、关闭 Node，IPC 检查调用窗口与页面来源。SQLite 使用 sql.js，避免 Electron 原生 SQLite ABI 重编译问题。测试写入隔离的 `.test-data` 目录，不读取真实密钥，不调用真实付费推理。`test:integration` 需先初始化本地语音，并关闭正在使用全局快捷键的正式应用；它会生成 PDF/DOCX/TXT 及本地合成语音测试数据，验证真实本地 Whisper、HTTP 兼容服务和图片协议。`vitest.config.ts` 仅收集 `tests/`，不重复执行源码备份中的旧测试。

本地打包输出在 `release/`。未配置代码签名证书，Windows 会显示未签名发布者提示。Electron 下载慢时，可在当前命令环境设置 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 后安装运行时，并核对官方校验和。

## 验证与故障排查

0.2.8 在同一台 Windows 11 电脑上以空白配置模拟新机，安装、首次启动和设置重启保留均通过。Edge 单窗口使用本地模拟题和模拟服务完成了 7 项回归。屏幕框选两轮均通过文字题识别与换题，但图题分别出现额外文本请求和授权附图后识别停止。测试截图及应用配置保存在本地。

0.2.7 的包内回归见 `output/qa-v027/packaged-workflow-results.json`。空白应用配置下的本机 Codex 登录检测见 `output/qa-v027/local-codex-login.json`。安装包和免安装版本的 SHA-256 校验值见 `release/checksums-0.2.7.json`。

0.2.5 的包内流程记录见 `output/qa-v025/packaged-workflow-results.json`。真实 Edge 单窗口配合本地模拟接口的 7 项回归见 `output/qa-v025/edge-window/local/results.json`。桌面启动与校验文件分别是 `output/qa-v025/final-native-launch.json` 和 `release/checksums-0.2.5.json`。0.2.4 的浏览器实测与真实服务调用记录保存在 `docs/浏览器测试-0.2.4.md`、`output/qa-v024/` 和 `output/qa-browser-2026-11-02/live/`。0.2.3 的完整回归见 `docs/验收报告-0.2.3.md`。

模型列表失败时检查 URL 前缀、Key、服务端权限及服务商是否提供 `/models`，可手动填写模型 ID。404 / 不支持能力错误时选择正确协议，不应反复提交；401 检查凭证；429 检查服务商余额与配额。API 网络使用系统网络设置，错误信息会显示实际 HTTP 状态和可用的请求 ID。

复制按钮会等待写入并检查结果；原生接口不能核实时，Windows 会尝试通过后台 STA 剪贴板桥接并再次核验。如果系统剪贴板不可用，会明确报错，不显示虚假的复制成功。本轮早期不可交互环境的读写未通过；用户确认桌面解锁后，包内复制及系统剪贴板读回复验通过。

窗口看不清时，按 Ctrl+Shift+O 打开管理页，修改背景填充或黑白文字。鼠标无法操作悬浮窗时，按 Ctrl+Shift+I 关闭穿透，或 Ctrl+Shift+S 停止任务恢复操作。快捷键冲突应关闭占用程序后重启，或修改显示/隐藏快捷键。

## 官方授权核实与设计参考

最初提示词要求核实 ChatGPT 订阅授权。2026-10-29 已阅读 [SIWC](https://developers.openai.com/siwc)、[快速入门](https://developers.openai.com/siwc/quickstart)、[订阅额度概览](https://developers.openai.com/siwc/token-sharing-open-source)、[授权流程](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)、[错误恢复](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery)。私人客户端资格不能由 Plus/Pro 订阅推定。用户随后明确选择 API，因此本版本实现 API，不包含未经资格验证的 OAuth 登录。

透明窗口研究参考 [COVAS-Labs/electron-overlay](https://github.com/COVAS-Labs/electron-overlay)、[Electron 官方窗口交互](https://github.com/electron/electron/blob/main/docs/tutorial/custom-window-interactions.md)，并查看了已归档的 [electron-transparency-mouse-fix](https://github.com/toonvanvr/electron-transparency-mouse-fix) 的平台限制。本项目使用 Electron 自带透明窗口与鼠标穿透 API，没有复制这些项目的代码。

模型协议与本地模块参考 [OpenAI 流式接口](https://developers.openai.com/api/docs/guides/streaming-responses)、[DeepSeek 兼容接口](https://api-docs.deepseek.com/)、[faster-whisper](https://github.com/SYSTRAN/faster-whisper)、[Tesseract.js](https://github.com/naptha/tesseract.js)。

图片协议参考 [OpenAI Images and vision](https://developers.openai.com/api/docs/guides/images-vision)。当前验收与未验证项见 `docs/验收报告.md`，0.2.2 无图标启动证据在 `output/qa-v022/`，既有功能证据在 `output/qa-v021/` 和 `output/qa-v02/`。
