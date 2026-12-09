# Interview Assistant

[简体中文](README.md) · **English**

Interview Assistant is a Windows 11 desktop assistant for interview preparation and practice that permits AI assistance. Enter a question manually, transcribe audio locally, or read it from the screen with OCR. The assistant generates an answer using the configured model. The workbench and floating view share one window.

## Install and get started

The current release is **v0.2.10** for **Windows 11 x64**. The installed app appears as **Interview Assistant** on the desktop and in the Start menu. Quit the running app before upgrading. The release page includes the installer and SHA-256 checksums. [v0.2.10 release](https://github.com/Z-FLY-FADED/interview-assistant/releases/tag/v0.2.10)

1. Download and run the installer. To verify the download, run `Get-FileHash .\Interview-Assistant-Setup-0.2.10.exe -Algorithm SHA256` from the download folder and compare the hash with the installer entry in the manifest. [Installer](https://github.com/Z-FLY-FADED/interview-assistant/releases/download/v0.2.10/Interview-Assistant-Setup-0.2.10.exe) · [Checksum manifest](https://github.com/Z-FLY-FADED/interview-assistant/releases/download/v0.2.10/checksums-0.2.10.json)
2. Open the app. Click **Workbench** (工作台) in the upper-right corner of the floating view or press **Ctrl+Shift+O**. In **Settings → Model and Q&A** (设置 → 模型与问答), connect the local Codex CLI or configure a compatible API service.
3. Return to the workbench, enter a practice question, and click **Generate answer** (生成回答). After a manual answer succeeds, try screen OCR or audio transcription under **Question source** (问题来源). The bottom bar lets you pause or stop capture and answering.

Open **Settings → Appearance** (设置 → 外观) to choose Dark, Light, or Follow system and a mint, blue, amber, or coral accent. The app saves your selection locally. Adjust the floating view's text color and background opacity under **Floating view and window** (悬浮与窗口).

Installation, startup, and screen OCR use the bundled runtime. The Codex backend requires a signed-in Codex CLI. Local transcription requires Python and a Whisper model.

Install the official Codex CLI and run `codex login` to sign in with your ChatGPT account. In **Model and Q&A**, click **Connect local Codex** (连接本机 Codex). After detecting the local sign-in, the app enables low reasoning effort, web search, and answer-only output. Voice capture and continuous OCR can send complete questions once started. Each user signs in independently and uses their own Codex allowance. The **Use API for Q&A** (使用 API 问答) button restores the API configuration. Confirm any image attachment again after changing the backend. [Codex sign-in guide](https://learn.chatgpt.com/docs/developer-commands#codex-login)

To use OpenAI search through the API, enter an OpenAI API key and click **Connect and verify GPT Search** (连接并验证 GPT 搜索快答). The app uses a fixed test question to check web search and citations. On success, it encrypts the key and switches to GPT-5.4 Mini. Search uses low reasoning effort, a small search context, and streamed answer-only output. Citations open from either view. Requests include the current question and any confirmed image. Test and search requests incur OpenAI API charges. [OpenAI web search](https://developers.openai.com/api/docs/guides/tools-web-search)

For a compatible API service, enter the **API URL** and **API key** in **Model and Q&A**, then click **Save and connect** (保存并连接). The app reads the model list from `/models`. Use **Test current model** (测试当前模型) to verify inference. If the service has no model list endpoint, enter the model ID and enable API answering manually. The provider sets the usage charges.

The app supports streaming through OpenAI-compatible Chat Completions and Responses. Automatic mode selects Responses for the official OpenAI endpoint and Chat Completions for other compatible endpoints. You can choose either protocol in settings. If an inference request fails, the app reports the error and keeps the configured service and credentials.

The API URL can be a service root, a prefix such as `/v1`, or a full `/chat/completions` or `/responses` endpoint. The app keeps the provider's path prefix and strips the endpoint suffix. If `/models` at the root returns 404, it tries `/v1/models` on the same host. Remote services require HTTPS. `localhost` and `127.0.0.1` accept HTTP and a blank key. API keys are bound to the service URL and are withheld on HTTP redirects.

The **Personal materials library** (个人资料库) accepts PDF, DOCX, TXT, and Markdown. You can also add project experience, job descriptions, and technical notes. Edits and deletions apply to the library copy. Retrieval ranks excerpts using Chinese character pairs and English terms. Since v0.2.0, local rules extract fields such as education, work history, projects, skills, responsibilities, challenges, solutions, outcomes, and job goals with references to the original line numbers. Missing fields stay blank. Review and edit the extracted fields before treating them as verified. The app stores the fields separately from the original text and removes duplicates during retrieval.

For interview practice, enter a question manually or enable local transcription. For on-screen practice, open **Workbench → Online practice** (辅助工作台 → 线上测试), choose a display or window, draw around the prompt and choices in the preview, and click **Recognize and analyze** (识别并分析). OCR, question classification, and material retrieval run locally on the confirmed preview. For multiple questions, select one from **Recognition history** (本次识别记录) to see its analysis. To read a new frame from the same region, click **Manual OCR** (手动 OCR).

For an existing practice screenshot or photo, click **Import question image** (导入题目图片), choose a PNG or JPEG file up to 25 MB, and draw around the prompt and choices. **Recognize and analyze** runs locally. When a model is connected, **Recognize and generate an answer** (识别并生成回答) sends text recognized for a single question to the current model. Handle each question from a multi-question image in the recognition history. For a question with a diagram, review the prompt and confirm the attachment before generating the answer.

Continuous recognition requires two stable readings. It reuses results for identical pixels, waits through a brief blank transition, and asks you to check the region after three empty readings. Include the prompt, all choices, and any diagrams in the region. Keep timers outside it. Review and edit misread text before submitting it. Automatic answering for complete questions is off by default.

Answer-only mode, introduced in v0.2.3, reduces explanations and keeps practice questions independent. Changing questions clears the old answer and cancels its request. Late stream events are ignored. Numbered questions and multiple questions on one screen are listed in **Recognition history** (本次识别记录). Select one question when several are visible. Selecting a history entry restores its text without making an API call. A clear completion message stops capture. Web submissions are left to the user.

For practice questions from Feishu Questionnaires and similar forms, paste the prompts and choices into **Workbench → Online practice** (工作台 → 线上测试) and choose **Organize pasted questions** (整理粘贴题目). Use headings such as `1.` or `第 1 题` and separate plain-text questions with blank lines. If the choices have no letters or selection marks, add a line that reads `选项` above them and put each choice on its own line. Review each question in **Recognition history** (本次识别记录).

**Test current model** and **Test image support** (测试看图能力) each make one fixed request and report its duration. Run both checks if you plan to attach images. **Quick voice answers (microphone)** (语音快答（麦克风）) temporarily enables automatic answering and answer-only output. You can play audio through a phone speaker near the computer's microphone. Stopping all tasks releases the audio source and restores your previous automatic answering setting. Latency depends on the audio, pauses, CPU, and provider.

### Tencent Meeting

- **Live captions.** Turn on captions under **Apps** in Tencent Meeting. **Apps** may appear in the **More** menu. In the assistant, go to **Workbench → Question source → Meeting captions** (辅助工作台 → 问题来源 → 会议字幕) and choose **Tencent Meeting text** (腾讯会议原文). If the client does not expose the text, select the display showing the captions, draw around the text, and click **Start collecting captions** (开始收录字幕). Caption availability depends on your plan and meeting permissions. [Tencent Meeting caption documentation](https://meeting.tencent.com/support/topic/1862/index.html)
- **Windows Live Captions.** On Windows 11, choose **Windows Live Captions** (Windows 实时字幕) in the assistant's **Meeting captions** picker. Complete the Windows speech and language setup on first use. Once connected, live text appears below **Current question** and the Windows caption bar is minimized. Pausing or stopping restores a previously open bar or closes the window launched by the assistant. [Windows Live Captions documentation](https://support.microsoft.com/en-us/accessibility/windows/use-live-captions-to-better-understand-audio)
- **Spoken interviews.** Join Tencent Meeting with computer audio. Open **Settings → Audio** and use the same speaker or headphones as the Windows default playback device. After configuring local transcription, select **System audio** (系统音频) under **Workbench → Question source** (辅助工作台 → 问题来源) and choose a display. Use a practice question to check the sound indicator and transcript. [Tencent Meeting audio setup and testing](https://meeting.tencent.com/support/topic/1727/index.html)
- **Questions on a shared screen or in a browser.** Open **Workbench → Online practice** (辅助工作台 → 线上测试) and click **Choose screen** (选择屏幕). Select the meeting window or the display showing the question. If the window cannot be captured, the app opens a preview of its display. Draw around the prompt, all choices, and any diagrams, then click **Recognize and analyze** (识别并分析).

## Floating view and shortcuts

The floating view defaults to **4% background opacity**, adjustable from 0% to 50%. The setting applies to the background fill. Choose dark text over a light app and light text over a dark app. Drag the question or answer heading to move the window, or drag its edges to resize it.

Press **Ctrl+Shift+O** to switch between the floating view and the workbench. Click-through mode passes mouse input to the app below. Use its shortcut to restore interaction. The app requires a working recovery shortcut before it enables click-through. Restarting restores mouse interaction.

| Shortcut | Action |
| --- | --- |
| Ctrl+Shift+O | Switch between the floating view and workbench |
| Ctrl+Shift+I | Toggle click-through |
| Ctrl+Shift+Space | Show or hide the window. Configurable in settings |
| Ctrl+Enter | Submit the current question from the floating view |
| Ctrl+Shift+Enter | Submit the current question globally |
| Ctrl+Shift+P | Pause or resume capture |
| Ctrl+Shift+S | Stop all capture and requests |

Move the window to an unused part of the screen if its text obscures the content below. Capture exclusion is off by default, so the floating view may appear in screenshots and screen sharing. Windows limits window behavior in exclusive fullscreen and on the secure desktop. The app runs as a normal Windows process.

## Background startup without icons

In **Settings → Floating view and window** (设置 → 悬浮与窗口), **Enable background startup without icons** (启用无图标后台启动) saves preferences for starting in the background, hiding the taskbar and tray icons, and continuing after the window closes. Press **Ctrl+Shift+Space** to show or hide the window and **Ctrl+Shift+Q** to exit. The app provides a recovery entry if a shortcut conflicts. A fresh profile starts with a visible window.

From the installation directory, run `& '.\Interview Assistant.exe' --show` to bring back the window. The v0.2.8 executable is named `Interview Copilot.exe`. [Earlier window behavior review (Chinese)](docs/GitHub窗口行为核查-2026-10-30.md)

## System tray and sharing preview

In **Floating view and window**, you can enable closing to the tray or choose **Run in the background** (后台运行（隐藏窗口）). Active transcription, OCR, and answering continue. Double-click the tray icon, choose **Show main window** (显示主界面) from its menu, or use the show shortcut. The menu also offers pause, stop, and exit. Restoring the window disables click-through. Closing to the tray is off by default.

Before entering an exam that restricts background apps or requires the exam page to stay in focus, choose **Quit Assistant** (完全退出助手) in the floating view or workstation title bar. If **Ctrl+Shift+Q** is registered, it also works. Quitting stops capture and answering and ends the app process.

The optional capture exclusion setting uses Electron's `setContentProtection`, backed by `WDA_EXCLUDEFROMCAPTURE` on Windows. Its effect depends on the capture method. Check the sharing preview before relying on it. The v0.2.2 test covered local desktop capture and a separate Chromium WebRTC receiver, including hiding, restoring, and resizing. Remote receiver behavior in individual meeting apps still requires testing. [Electron BrowserWindow documentation](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows) · [Microsoft display affinity documentation](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowdisplayaffinity)

For OCR, the app scales down oversized screenshots to fit the Windows OCR limits and keeps the full-size preview and attachment. It tries a second OCR engine when choices are missing. If the result remains incomplete, review the question manually. A failed read ends the recognition state. An empty frame can trigger one new capture, independently of paid inference requests.

## Set up local speech transcription

The app uses faster-whisper on the CPU. Install Python 3.13, download and extract the source archive from the release page, and run the following command from the source folder.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\native\setup-speech.ps1
```

The script installs pinned dependencies and downloads Systran's multilingual Whisper base model, about 145 MB. In settings, select the Python executable and the model folder, then click **Check transcription environment** (检查转录环境). The model folder needs `model.bin`, `config.json`, `tokenizer.json`, and `vocabulary.txt`. You can reuse a compatible Python environment.

PyAV is pinned to 16.1.0 for compatibility with `metadata_errors`. The pinned dependencies are listed in `native/requirements-lock.txt`. If you use a package mirror, install the same dependency list. The command below uses the Tsinghua mirror.

```powershell
.\.venv\Scripts\python.exe -m pip install -r .\native\requirements-lock.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
```

The app splits speech at pauses, with segments up to about eight seconds. While you speak, it shows interim text roughly every two seconds and finalizes the segment after a pause. Only final segments trigger question detection and automatic answering. The app coalesces stale interim work and cancels old sessions on pause, stop, or restart. It captures one source at a time, either the microphone or Windows system audio through Electron loopback. System audio requires a working playback device. The app reports access or device errors and shows when it is waiting for audio. Pausing releases the device, and resuming tries to reopen the previous source.

## Screen OCR and image attachments

The app prefers Windows OCR for Chinese and uses bundled Chinese and English Tesseract.js models when the Windows language pack is missing or the result needs a second pass. If choices are still missing, review the result manually. OCR runs locally in a separate utility process using the bundled models.

For image questions, test the model's image support first. For a manual attachment, click **Capture image preview** (截取图片预览), confirm the image for the next manual question, and click **Generate answer**. To attach images automatically, enable continuous recognition and automatic answering, then select **Attach region screenshots to automatic answers for this session** (本轮自动回答附上选区截图). The app sends the region after two stable captures. Stopping all tasks turns off automatic attachments for the session. Changing the model, protocol, or service also turns off image attachments.

When an image changes while the text stays the same, the app reads the region again and clears the previous answer. An image question without an attachment waits for a picture. The app accepts PNG files up to 8 MB, with a maximum edge of 8,192 pixels and no more than 20 million pixels. History stores text only. If a provider rejects an image, the app reports the failure. For a scanned PDF without a text layer, open it on screen and use OCR.

## Data and privacy

The app uses `%APPDATA%/Interview Copilot/` as its default data directory so it can read existing local data. Open it from settings. `copilot.sqlite` stores settings, materials, and optional answer history. Electron safeStorage uses Windows DPAPI to encrypt the key in `api-key.enc`. Credentials stay in the main process and out of logs and source. The materials database is unencrypted.

Temporary screenshots are removed after OCR. Temporary WAV files are removed after transcription. The transcription engine clears leftover app WAV files older than ten minutes on startup. History keeps up to 200 entries and can be disabled. Settings provide actions to delete the stored key, clear history, or delete all local app data. An upgrade from an old database creates `copilot.pre-0.2.sqlite`. Clearing history affects the active database. Confirming deletion of all app data also clears the migration backup and the app's timestamped database and key backups. Imported originals are preserved. Use the provider's console to revoke an API key.

Cloud requests typically contain the current question and up to four relevant material excerpts. Interview mode can include up to three relevant recent turns. Practice questions are handled independently. Screenshots stay local for OCR unless you confirm an attachment or enable automatic attachments for the session. Image requests may incur charges. Responses requests set `store:false`. Chat Completions retention depends on the provider. Voice capture, screen capture, and continuous recognition start when you enable them. Certain configuration errors, including HTTP 401, 403, and 429, missing models, and Tencent error 401006, disable API answering until you address the problem and re-enable it. Network failures are reported without automatic retries or fallback to another provider.

## Develop, test, and package

```powershell
npm ci
npm run dev
npm test
npm run test:desktop
npm run test:integration
npm run pack
```

Use Node.js 24 and npm. `npm run dev` builds and launches the Electron window. `npm start` launches an existing build. The renderer runs with sandboxing and context isolation, with Node integration disabled. IPC checks the caller's window and page origin. The app uses sql.js for SQLite. The standard test commands use isolated data in `.test-data` and mock model endpoints. Before running `npm run test:integration`, set up local transcription and quit the app if it holds the global shortcuts. The integration test generates documents and synthetic audio to exercise local Whisper, compatible HTTP endpoints, and image requests. Vitest collects tests in `tests/`.

Packaged builds go to `release/`. The installer is named `Interview-Assistant-Setup-<version>.exe`. Windows may display an unsigned publisher prompt. If the Electron download is slow, you can set `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` for that shell and verify the official checksum.

## Verification and troubleshooting

Before v0.2.8 shipped, 53 unit tests, type checking, and the build passed. On one Windows 11 computer with a clean app profile, installation, first launch, settings persistence, and the workbench at 125% display scaling passed. Edge window capture passed seven checks on a local practice page with a mock answer endpoint. [v0.2.8 release notes](https://github.com/Z-FLY-FADED/interview-assistant/releases/tag/v0.2.8)

Both screen-region runs passed text recognition and question changes. The first run sent an extra text-only request for an image question. In the second, continuous recognition stopped after image attachment was enabled. If this happens, choose the Edge window or inspect and attach the screenshot manually. [v0.2.4 browser tests (Chinese)](docs/浏览器测试-0.2.4.md) · [v0.2.3 verification report (Chinese)](docs/验收报告-0.2.3.md)

If model discovery fails, check the URL prefix, API key, provider permissions, and `/models` support. You can enter the model ID manually. For a 404 or unsupported capability, check the selected protocol. For a 401, check the credentials. For a 429, check the provider's quota and balance. Requests use the system network settings. Errors show the HTTP status and request ID when available.

Copy verifies the clipboard write. On Windows, the app tries a background clipboard bridge and verifies again if it cannot confirm the native write. It reports an error if the clipboard is unavailable. Clipboard write and read-back passed on the test machine with the desktop unlocked.

If the floating view is hard to read, press **Ctrl+Shift+O** and adjust the background opacity or text color. If it stops receiving clicks, press **Ctrl+Shift+I** to turn off click-through or **Ctrl+Shift+S** to stop all tasks. If a shortcut conflicts, close the app using it and restart Interview Assistant, or change the show and hide shortcut.

## References

The floating view uses Electron's window and click-through APIs. [COVAS-Labs/electron-overlay](https://github.com/COVAS-Labs/electron-overlay) · [Electron window customization](https://github.com/electron/electron/blob/main/docs/tutorial/custom-window-interactions.md) · [Archived electron-transparency-mouse-fix](https://github.com/toonvanvr/electron-transparency-mouse-fix)

[OpenAI streaming responses](https://developers.openai.com/api/docs/guides/streaming-responses) · [DeepSeek API](https://api-docs.deepseek.com/) · [faster-whisper](https://github.com/SYSTRAN/faster-whisper) · [Tesseract.js](https://github.com/naptha/tesseract.js) · [OpenAI images and vision](https://developers.openai.com/api/docs/guides/images-vision) · [Earlier verification report (Chinese)](docs/验收报告.md)
