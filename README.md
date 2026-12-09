# Interview Assistant

**简体中文** · [English](README.en.md)

Interview Assistant 是面向 Windows 11 的桌面助手，用于面试准备和允许使用 AI 的练习。它可以接收手动输入、本地语音转录和屏幕 OCR 识别的题目，并通过配置的模型生成回答。工作台和悬浮视图共用一个窗口。

## 安装与使用

当前发布版本为 **v0.2.10**，适用于 **Windows 11 x64**。安装后可在桌面或开始菜单中找到 **Interview Assistant**。升级前先退出正在运行的旧版。安装包和 SHA-256 清单见 [v0.2.10 发布页](https://github.com/Z-FLY-FADED/interview-assistant/releases/tag/v0.2.10)。

1. 下载并运行 [Interview-Assistant-Setup-0.2.10.exe](https://github.com/Z-FLY-FADED/interview-assistant/releases/download/v0.2.10/Interview-Assistant-Setup-0.2.10.exe)。如需核对下载文件，在其所在目录执行 `Get-FileHash .\Interview-Assistant-Setup-0.2.10.exe -Algorithm SHA256`，将结果与 [校验清单](https://github.com/Z-FLY-FADED/interview-assistant/releases/download/v0.2.10/checksums-0.2.10.json) 中的安装包条目比较。
2. 打开程序，点击悬浮窗右上角的「工作台」，或按 **Ctrl+Shift+O**。在「设置 → 模型与问答」连接本机 Codex CLI 或填写兼容 API 服务的配置。
3. 回到「辅助工作台」，输入一道练习题并点击「生成回答」。手动问答验证通过后，可在「问题来源」选用屏幕 OCR 或音频转录。底栏可以暂停或停止采集和问答。

在「设置 → 外观」可切换深色、浅色或跟随系统，并选择薄荷青、雾蓝、琥珀或珊瑚强调色。应用会在本机保存所选外观。悬浮窗的文字配色和背景不透明度可在「设置 → 悬浮与窗口」调整。

安装、启动和屏幕 OCR 使用随包提供的运行时。本机 Codex 问答需要已登录的 Codex CLI，本地语音转录需要另行准备 Python 和 Whisper 模型。

使用本机账号时，先安装官方 Codex CLI 并运行 `codex login`，用自己的 ChatGPT 账号完成登录。然后在「设置 → 模型与问答」点击「连接本机 Codex」。应用检测到本地 ChatGPT 登录后启用低推理、网页搜索和仅答案。之后启动语音或连续 OCR，就能对完整问题快答。安装包可以交给其他使用者，每人独立登录并使用自己账号的 Codex 用量。Codex 连接不需要在助手里填 API Key，原有 API 配置可通过「使用 API 问答」切回。附图在切换服务后需要重新确认。[Codex 登录指南](https://learn.chatgpt.com/docs/developer-commands#codex-login)

在「设置 → 模型与问答」的 API Key 栏填写 OpenAI 官方密钥，再点击「连接并验证 GPT 搜索快答」。程序用固定问题验证网页搜索和引用，通过后加密保存密钥并切换到 GPT-5.4 Mini。快答使用低推理、较小的搜索上下文和流式仅答案，引用可在工作台或悬浮窗中点击查看。启动语音或连续识别后，完整问题会进入搜索快答。测试和后续搜索按 OpenAI API 计费。搜索请求使用当前问题和已确认的附图。[OpenAI Web Search](https://developers.openai.com/api/docs/guides/tools-web-search)

使用兼容 API 服务时，在「模型与问答」填写 **API URL 和 API Key**，点击「保存并连接」。程序通过 `/models` 读取模型列表，可用「测试当前模型」验证推理。没有列表接口时，可手动填写模型 ID，再打开 API 问答开关。问答用量按对应服务商规则计费。

支持 OpenAI 兼容 Chat Completions 和 Responses 两种流式协议。自动模式下，OpenAI 官方地址使用 Responses，其他兼容地址使用 Chat Completions；可在设置中手动切换。兼容不同模型的前提是服务商提供对应协议，不包含所有厂商的私有原生协议。不会在失败时自动换服务、换密钥、换计费路径或重复提交推理请求。

API URL 可填写服务根地址、`/v1` 等完整前缀，或完整的 `/chat/completions`、`/responses` 地址。程序会保留服务商路径并移除末尾的具体请求端点。根地址的 `/models` 返回 404 时，仅尝试同一主机的 `/v1/models`。远程服务要求 HTTPS，本机 `localhost`、`127.0.0.1` 可使用 HTTP，并允许空密钥。密钥与服务地址绑定；不会跟随 HTTP 重定向发送密钥。

在「个人资料库」中导入 PDF、DOCX、TXT、Markdown，或添加项目经历、岗位 JD、技术笔记。资料可编辑、删除；原始文件不被修改。检索使用中文双字片段和英文术语匹配，只发送排名最高的少量片段。0.2.0 会在本地提取教育背景、工作经历、项目经历、技术栈、职责、难点、方案、成果与求职目标，保留原文行号；缺失字段留空，并允许逐项补充、修改和核对。自动字段属于待核实资料，不能冒充已确认事实。字段独立于导入原文保存，不会覆盖原始文件；检索会使用字段并去除重复事实。它不是语义向量数据库，字段提取采用可追溯的本地规则，不保证所有简历版式均可完整识别。

面试准备时，可手动输入问题，或配置并开启本地语音。练习时，在「辅助工作台 → 线上测试」点「选择屏幕」，选择屏幕或窗口，在预览里框住题干和选项，再点「识别并分析」。助手在本机对确认的画面做 OCR、判断题型并检索资料。同屏多题可在「本次识别记录」逐题查看分析。要读取同一选区的新画面，可点击「手动 OCR」。

已有练习截图或拍照样张时，点「导入题目图片」选择 PNG 或 JPEG 文件（最多 25 MB），再框住题干和选项。「识别并分析」在本机处理。模型已连接时，也可点「识别并生成回答」，把框选区识别出的单题文字发送给当前模型。同图多题可在识别记录中逐题处理。图表题可核对题干并确认附图后再生成回答。

开启连续识别后，助手会在两次读到相同内容后确认题目。选区像素完全相同时复用本地 OCR 结果，短暂空白时等待页面恢复，连续三次读不到题目时提示检查选区。识别结果可编辑。选区应包含题干、全部选项和配图，避开计时器。「识别到完整问题时自动回答」默认关闭，需单独启用。

0.2.3 支持「仅答案」，减少解释和测试题之间的历史上下文。换题立即清除旧答案并取消旧请求，迟到的流式片段不能覆盖新题。题号和同屏多题记录在管理页的「本次识别记录」，选择记录可恢复已有文字；不会因此自动再次调用 API。同屏多题须选择其中一题。识别到明确提交完成提示后停止采集，不执行网页提交。

练习飞书问卷或同类表单的题目时，在「工作台 → 线上测试」粘贴题干和选项，点击「整理粘贴题目」。题号可以用 `1.` 或 `第 1 题`，多道普通文本题之间留一个空行。选项没有字母或选择符号时，在选项前单独加一行「选项」，每行放一项。整理后可在「本次识别记录」逐题核对。

先在设置中点击「测试当前模型」，再点「测试看图能力」；它们各进行一次固定测试调用，显示耗时。模型列表可读不代表推理可用，文字成功也不代表图片可用。麦克风快答使用「语音快答（麦克风）」按钮，临时开启自动回答和仅答案；手机打开扬声器后对着电脑麦克风播放。停止全部任务会释放采集并恢复先前自动回答偏好；真实延迟仍取决于收音、停顿、CPU 和服务商。

### 腾讯会议

- **实时字幕**。在腾讯会议的「应用」里开启字幕。「应用」也可能在「更多」菜单中。在助手的「辅助工作台 → 问题来源 → 会议字幕」选择「腾讯会议原文」。如果客户端没有提供可读的字幕文字，可以选择字幕所在屏幕，框选正文并点「开始收录字幕」。腾讯会议字幕的开启受会中权限和套餐影响。[腾讯会议字幕说明](https://meeting.tencent.com/support/topic/1862/index.html)
- **Windows 实时字幕**。在 Windows 11 的助手里选择「会议字幕 → Windows 实时字幕」。首次使用需要完成系统的语音和语言包设置。连接后，实时文字显示在助手的「当前问题」下方，系统字幕栏收起。暂停或停止时，助手恢复此前打开的系统字幕栏，或关闭由助手启动的字幕窗口。[Windows 实时字幕说明](https://support.microsoft.com/zh-cn/accessibility/windows/use-live-captions-to-better-understand-audio)
- **语音面试**。用「电脑音频」加入腾讯会议，在「设置 → 音频」选择与 Windows 默认播放设备一致的扬声器。配置好助手的本地语音后，在「辅助工作台 → 问题来源」点「系统音频」，选择显示器。先用一条练习问题确认音量指示和转录文字。[腾讯会议音频选择与测试](https://meeting.tencent.com/support/topic/1727/index.html)
- **会议共享或浏览器里的题目**。在「辅助工作台 → 线上测试」点「选择屏幕」，选显示题目的会议窗口或屏幕。会议窗口抓取失败时，助手会自动打开所在屏幕的预览。框选题干、全部选项和配图，再点「识别并分析」。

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

也可在安装目录运行 `& '.\Interview Assistant.exe' --show` 找回界面。v0.2.8 的程序文件名为 `Interview Copilot.exe`。

[GitHub 核查记录](docs/GitHub窗口行为核查-2026-10-30.md)说明参考项目采用的窗口策略及限制，不把项目宣传当成“不可检测”证据。

## 托盘后台与共享预览

在「设置 → 悬浮与窗口」中，可启用“关闭窗口时继续在托盘运行”，或点击“后台运行（隐藏窗口）”。已主动启动的语音、连续 OCR 和回答会继续运行。双击托盘图标、右键选择“显示主界面”或使用显示快捷键恢复；托盘菜单提供暂停、停止和彻底退出。恢复窗口会关闭鼠标穿透，避免无法操作。默认关闭“关闭到托盘”，原有退出习惯不变。

进入限制后台程序或切离考试页面的考试前，可以在悬浮窗或工作台右上角选择“完全退出助手”，也可以使用已注册的 **Ctrl+Shift+Q**。完全退出会停止采集和问答，并结束助手进程。

“从屏幕捕获中排除此窗口”默认关闭，调用 [Electron setContentProtection](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows)。Windows 使用 `WDA_EXCLUDEFROMCAPTURE`，只对支持的捕获路径有效；[微软官方说明](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowdisplayaffinity)不保证严格保护。该设置不隐藏系统进程，不等于任何会议软件都无法看到，必须先查看共享预览。0.2.2 已通过本机桌面捕获与独立真实 Chromium WebRTC 的开关画面对照，包含隐藏/恢复与改变尺寸后复验；具体会议软件和远端接收画面仍待验收。不能从这两条本机路径推定所有共享都不可见。

0.2.1 对送入 OCR 的过大截图等比例缩小，避免超过 Windows OCR 引擎尺寸限制；原始截图预览与附图不会因此被替换。选项编号缺失时尝试第二套本地 OCR，仍不完整时停止该题自动回答并提示核对，不推测缺失内容。识别失败会结束“识别中”状态；临时空捕获帧只重取一次，不重试付费问答。

## 本地语音安装

本地转录使用 faster-whisper，在 CPU 上运行。先安装 Python 3.13，再从发布页下载源码压缩包并解压，在源码目录运行：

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

应用使用 `%APPDATA%/Interview Copilot/` 作为默认数据目录，以便读取已有的本地数据。设置页面可打开实际目录。`copilot.sqlite` 保存设置、资料及可选问答历史；`api-key.enc` 使用 Electron safeStorage / Windows DPAPI 加密。密钥不回传前端，不存日志，不写入源码。加密保护的是密钥，资料库本身不是加密数据库。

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

本地打包输出在 `release/`，安装包命名为 `Interview-Assistant-Setup-<版本号>.exe`。未配置代码签名证书，Windows 会显示未签名发布者提示。Electron 下载慢时，可在当前命令环境设置 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 后安装运行时，并核对官方校验和。

## 验证与故障排查

v0.2.8 发布前通过了 53 项单元测试、类型检查和构建。在同一台 Windows 11 电脑上以空白配置模拟新机，安装、首次启动、重启后保留设置和 125% 缩放下的工作台均通过。Edge 单窗口捕获使用本地模拟题和模拟问答接口通过了 7 项回归。[v0.2.8 发布说明](https://github.com/Z-FLY-FADED/interview-assistant/releases/tag/v0.2.8)

屏幕框选的两轮测试均通过文字题识别与换题。图题首轮多发了一次纯文本模拟请求，复测时授权附图后连续识别停止。遇到这种情况，可以选择 Edge 窗口，或用「截取图片预览」核对后手动附图。早期版本记录见 [v0.2.4 浏览器测试](docs/浏览器测试-0.2.4.md) 和 [v0.2.3 验收报告](docs/验收报告-0.2.3.md)。

模型列表失败时检查 URL 前缀、Key、服务端权限及服务商是否提供 `/models`，可手动填写模型 ID。404 / 不支持能力错误时选择正确协议，不应反复提交；401 检查凭证；429 检查服务商余额与配额。API 网络使用系统网络设置，错误信息会显示实际 HTTP 状态和可用的请求 ID。

复制按钮会等待写入并检查结果；原生接口不能核实时，Windows 会尝试通过后台 STA 剪贴板桥接并再次核验。如果系统剪贴板不可用，会明确报错，不显示虚假的复制成功。本轮早期不可交互环境的读写未通过；用户确认桌面解锁后，包内复制及系统剪贴板读回复验通过。

窗口看不清时，按 Ctrl+Shift+O 打开管理页，修改背景填充或黑白文字。鼠标无法操作悬浮窗时，按 Ctrl+Shift+I 关闭穿透，或 Ctrl+Shift+S 停止任务恢复操作。快捷键冲突应关闭占用程序后重启，或修改显示/隐藏快捷键。

## 设计参考

透明窗口研究参考 [COVAS-Labs/electron-overlay](https://github.com/COVAS-Labs/electron-overlay)、[Electron 官方窗口交互](https://github.com/electron/electron/blob/main/docs/tutorial/custom-window-interactions.md)，并查看了已归档的 [electron-transparency-mouse-fix](https://github.com/toonvanvr/electron-transparency-mouse-fix) 的平台限制。本项目使用 Electron 自带透明窗口与鼠标穿透 API，没有复制这些项目的代码。

模型协议与本地模块参考 [OpenAI 流式接口](https://developers.openai.com/api/docs/guides/streaming-responses)、[DeepSeek 兼容接口](https://api-docs.deepseek.com/)、[faster-whisper](https://github.com/SYSTRAN/faster-whisper)、[Tesseract.js](https://github.com/naptha/tesseract.js)。

图片协议参考 [OpenAI Images and vision](https://developers.openai.com/api/docs/guides/images-vision)。早期验收记录见 [验收报告](docs/验收报告.md)。
