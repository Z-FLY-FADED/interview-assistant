import { CaptureAttachment } from "./CaptureAttachment";
import { AppearancePanel } from "./AppearancePanel";
import { PracticeSession } from "./PracticeSession";
import {
  collectPracticeQuestions,
  parseFormPracticeQuestions,
  parsePracticeScan,
  practiceReport,
  StablePracticeScan,
  type PracticeQuestion,
} from "../shared/practice";
import type { SpeechResult } from "../shared/types";
import { CitedAnswer } from "./CitedAnswer";
import { ProfileEditor } from "./ProfileEditor";
import { refreshProfile } from "../shared/profile";
import { ConnectionPanel } from "./ConnectionPanel";
import { Dialog } from "./Dialog";
import { UsageView } from "./UsageView";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  FileText,
  History,
  KeyRound,
  Layers,
  LoaderCircle,
  Maximize2,
  MessageSquareText,
  Mic,
  Minus,
  Monitor,
  Palette,
  PanelTop,
  Pause,
  Pin,
  Play,
  Plus,
  Power,
  RefreshCw,
  ScanLine,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  Analysis,
  AnswerStyle,
  Capture,
  CaptureResult,
  Citation,
  Crop,
  Material,
  NativeCaptionApp,
  NativeCaptionRead,
  Page,
  ScreenCaptureFallback,
  Settings,
  Snapshot,
  Source,
} from "../shared/types";
import { isQuestion, questionKey, requiresFigure } from "../shared/engine";
import { canAsk, canAttachImage, usesSearchFast } from "../shared/connection";
import { missingOptionLabels, optionLabels } from "../shared/ocr";
import { mergeCaption, normalizeCaption, type CaptionLine } from "../shared/captions";
import { AudioCapture } from "./audio";
const api = <T,>(method: string, data?: unknown) =>
  window.copilot.call<T>(method, data);
const captureSource = (source: Source, crop?: Crop) =>
  api<CaptureResult<Capture>>("capture", {
    id: source.id,
    displayId: source.displayId,
    crop,
    windowFallback: true,
  });
const nativeCaptionLabels: Record<NativeCaptionApp, string> = {
  tencent: "腾讯会议原文",
  windows: "Windows 实时字幕",
};
function captionSourceHint(source: NativeCaptionApp, status: NativeCaptionRead["status"]) {
  if (status === "multiple-windows") return "检测到多个字幕窗口。请选择下方屏幕并框选当前字幕。";
  if (status === "cannot-hide") return "系统字幕栏未能收起。请关闭系统字幕窗口后，在助手里重新开启。";
  if (source === "windows") return status === "window-missing"
    ? "无法启动 Windows 实时字幕。请按 Win+Ctrl+L 检查系统字幕是否可用。"
    : "请在 Windows 实时字幕窗口完成首次设置，再回到助手开启字幕。";
  if (status === "window-missing") return "请先打开腾讯会议的会中窗口，再开启字幕。";
  return "当前读不到腾讯会议字幕原文。请确认会中字幕已开启，或在下方选择屏幕框选可见字幕。";
}
const styles: AnswerStyle[] = [
  "仅答案",
  "短答",
  "标准",
  "详细",
  "技术解释",
  "口语回答",
  "答案加解析",
];
const pages = [
  { id: "workspace", label: "辅助工作台", icon: Layers, description: "输入面试问题，或从音频和屏幕收录。" },
  { id: "library", label: "个人资料库", icon: BookOpen, description: "导入简历、项目经历和岗位要求，供回答时检索。" },
  { id: "history", label: "历史记录", icon: History, description: "查看已完成的问答，最多保留 200 条。" },
  { id: "settings", label: "设置", icon: Settings2, description: "管理模型、语音、窗口和本地数据。" },
] as const;
const settingsSections = [
  { id: "connection", label: "模型与问答", icon: KeyRound },
  { id: "appearance", label: "外观", icon: Palette },
  { id: "speech", label: "语音转录", icon: Mic },
  { id: "window", label: "悬浮与窗口", icon: Layers },
  { id: "data", label: "数据与历史", icon: ShieldCheck },
] as const;
type SettingsSection = (typeof settingsSections)[number]["id"];
type ActiveAudio = { kind: "microphone" | "system"; sourceId: string };
type CapturePicker = "ocr" | "audio" | "caption";
type Transcript = { text: string; source: string; time: string };
type NativeCaptionSource = { kind: "native"; source: NativeCaptionApp; windowHandle: string };
type CaptionMode = NativeCaptionSource | { kind: "region" };
type PracticeStatus = "idle" | "active" | "ended";
type OCRPreview = { image: string; crop?: Crop } & (
  | { kind: "screen" }
  | { kind: "file"; generateAnswer: boolean }
);
type OCRCapture = Omit<Capture, "image"> & {
  image?: string;
  text: string;
  language: string;
  frameKey: string;
};
export function App() {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [page, setPage] = useState<Page>("workspace");
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("connection");
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [page, settingsSection]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [question, setQuestion] = useState("");
  const [analysis, setAnalysis] = useState<Analysis>();
  const [answer, setAnswer] = useState("");
  const [citations, setCitations] = useState<Citation[]>([]);
  const [busy, setBusy] = useState(false);
  const [requestState, setRequestState] = useState("待命");
  const [paused, setPaused] = useState(false);
  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const [captionPreview, setCaptionPreview] = useState("");
  const lastCaption = useRef<(CaptionLine & { entry: Transcript; seenAt: number }) | undefined>(undefined);
  const [audioState, setAudioState] = useState("未采集");
  const [partialSpeech, setPartialSpeech] = useState<SpeechResult>();
  const confirmedUtterances = useRef(new Set<string>());
  const [audioActive, setAudioActive] = useState<ActiveAudio>();
  const [level, setLevel] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [sourceModal, setSourceModal] = useState<CapturePicker | null>(null);
  const [sourceSelecting, setSourceSelecting] = useState(false);
  const [source, setSource] = useState<Source>();
  const [captionMode, setCaptionMode] = useState<CaptionMode>();
  const [captureConfirmed, setCaptureConfirmed] = useState(false);
  const [frame, setFrame] = useState<Capture & { requiresSelection?: boolean }>();
  const [questionImage, setQuestionImage] = useState<Capture>();
  const [openingQuestionImage, setOpeningQuestionImage] = useState(false);
  const [crop, setCrop] = useState<Crop>();
  const [screenshot, setScreenshot] = useState<Capture>();
  const [imageAttachment, setImageAttachment] = useState<Capture>();
  const [screenActive, setScreenActive] = useState(false);
  const [screenBusy, setScreenBusy] = useState(false);
  const [screenState, setScreenState] = useState("未采集");
  const [practiceStatus, setPracticeStatus] = useState<PracticeStatus>("idle");
  const [stopping, setStopping] = useState(false);
  const [practiceQuestions, setPracticeQuestions] = useState<PracticeQuestion[]>([]);
  const practiceRef = useRef<PracticeQuestion[]>([]);
  const stableScan = useRef(new StablePracticeScan());
  const lastVisualFrame = useRef("");
  const [autoVision, setAutoVision] = useState(false);
  const autoVisionRef = useRef(false);
  autoVisionRef.current = autoVision;
  const [editor, setEditor] = useState<Partial<Material>>();
  const [shortcut, setShortcut] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const audio = useRef(new AudioCapture());
  const stopPending = useRef<Promise<void> | undefined>(undefined);
  const audioEpoch = useRef(0);
  const ocrEpoch = useRef(0);
  const requestId = useRef("");
  const completedRequestId = useRef("");
  const activeQuestion = useRef("");
  const lastDetected = useRef("");
  const autoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const resumedAudio = useRef<ActiveAudio | undefined>(undefined);
  const restoreAutoDetect = useRef<boolean | undefined>(undefined);
  const stateRef = useRef({
    snapshot,
    paused,
    busy,
    question,
    source,
    captionMode,
    crop,
    imageAttachment,
  });
  stateRef.current = {
    snapshot,
    paused,
    busy,
    question,
    source,
    captionMode,
    crop,
    imageAttachment,
  };
  const refresh = useCallback(async () => {
    const next = await api<Snapshot>("snapshot");
    setSnapshot(next);
    return next;
  }, []);
  const run = useCallback(async <T,>(task: () => Promise<T>) => {
    setError("");
    try {
      return await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    }
  }, []);
  useEffect(() => {
    void run(refresh);
    return () => {
      void audio.current.stop();
      clearTimeout(autoTimer.current);
    };
  }, [run, refresh]);
  const { overlay, theme, accent } = snapshot?.settings ?? {};
  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    dataset.overlay = overlay ? "true" : "false";
    dataset.theme = theme ?? "dark";
    dataset.accent = accent ?? "mint";
  }, [overlay, theme, accent]);
  const imageAvailable = snapshot ? canAttachImage(snapshot.settings) : false;
  useEffect(() => {
    setImageAttachment(undefined);
    setAutoVision(false);
    autoVisionRef.current = false;
    clearTimeout(autoTimer.current);
  }, [imageAvailable, snapshot?.settings.answerBackend]);
  function updatePractice(next: PracticeQuestion[]) {
    practiceRef.current = next;
    setPracticeQuestions(next);
  }
  function recordQuestion(text: string, replaces?: string) {
    if (stateRef.current.snapshot?.settings.mode !== "practice") return;
    if (practiceRef.current.some(q => questionKey(q.text) === questionKey(text))) return;
    const previousKey = replaces ? questionKey(replaces) : "";
    const previous = previousKey
      ? practiceRef.current.filter(q => q.status !== "recorded" || questionKey(q.text) !== previousKey)
      : practiceRef.current;
    updatePractice(collectPracticeQuestions(previous, parsePracticeScan(text).questions));
  }
  function organizePastedQuestions() {
    const incoming = parseFormPracticeQuestions(question);
    const first = incoming[0];
    if (!first) return;

    const existing = new Set(practiceRef.current.map(item => questionKey(item.text)));
    const added = incoming.filter(item => !existing.has(questionKey(item.text)));
    if (added.length) {
      updatePractice(collectPracticeQuestions(practiceRef.current, added, true));
    }
    changeQuestion(first.text);
    setError("");
    setNotice(added.length ? `已收录 ${added.length} 道练习题` : "题目已在本次记录中");
  }
  function markPractice(text: string, patch: Partial<PracticeQuestion>) {
    updatePractice(practiceRef.current.map(q => questionKey(q.text) === questionKey(text) ? {...q, ...patch} : q));
  }
  function changeQuestion(text: string, force = false, preserveAttachment = false) {
    if (force || questionKey(text) !== questionKey(stateRef.current.question)) {
      clearTimeout(autoTimer.current);
      lastDetected.current = "";
      requestId.current = "";
      activeQuestion.current = "";
      if (stateRef.current.busy) {
        markPractice(stateRef.current.question, {status:"review"});
        void api("cancel").catch(() => {});
      }
      stateRef.current.busy = false;
      setBusy(false);
      setAnswer("");
      setCitations([]);
      setAnalysis(undefined);
      if (!preserveAttachment) {
        setImageAttachment(undefined);
        stateRef.current.imageAttachment = undefined;
        setScreenshot(undefined);
      }
      setRequestState("等待本题回答");
    }
    stateRef.current.question = text;
    setQuestion(text);
  }
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(
    () =>
      window.copilot.onStream((event) => {
        if (event.id !== requestId.current || event.id === completedRequestId.current) return;
        if (event.type === "delta")
          setAnswer((prev) => prev + (event.text || ""));
        setRequestState(
          event.type === "queued"
            ? "队列等待"
            : event.type === "started"
              ? "正在思考"
              : event.type === "searching" ? "联网搜索中" : "流式回答中",
        );
      }),
    [],
  );
  async function patch(patch: Partial<Settings>) {
    const next = await api<Settings>("settings", patch);
    setSnapshot((prev) => (prev ? { ...prev, settings: next } : prev));
    if (["captureProtection", "showTrayIcon", "showTaskbarIcon", "startInBackground"].some(key => key in patch)) await refresh();
  }
  const ask = useCallback(
    async (text?: string, force = false, automaticImage?: Capture) => {
      const current = stateRef.current;
      if (stopPending.current || current.paused || current.busy) return;
      const value = (text ?? current.question).trim();
      if (!value) return;
      setBusy(true);
      stateRef.current.busy = true;
      setError("");
      setAnswer("");
      setCitations([]);
      setRequestState("检查请求");
      if ((text === undefined || force) && !current.snapshot?.settings.overlay)
        requestAnimationFrame(() =>
          document.querySelector(".answer-panel")?.scrollIntoView({ block: "nearest" }),
        );
      const id = crypto.randomUUID();
      completedRequestId.current = "";
      requestId.current = id;
      activeQuestion.current = value;
      recordQuestion(value);
      markPractice(value, {status:"answering"});
      const startedAt = performance.now();
      const image =
        automaticImage?.image || (text === undefined ? current.imageAttachment?.image : undefined);
      if (image) { setImageAttachment(undefined); stateRef.current.imageAttachment = undefined; }
      try {
        const result = await api<{
          answer: string;
          analysis: Analysis;
          cached: boolean;
          citations?: Citation[];
        }>("ask", {
          question: value,
          id,
          force,
          image,
          imageConsent: Boolean(image),
        });
        if (requestId.current !== id) return;
        completedRequestId.current = id;
        setAnalysis(result.analysis);
        setAnswer(result.answer);
        setCitations(result.citations ?? []);
        markPractice(value, {answer:result.answer, status:"answered", elapsedMs:performance.now()-startedAt});
        setRequestState(result.cached ? "本地缓存" : "已完成");
        await refresh();
      } catch (e) {
        if (requestId.current === id) {
          completedRequestId.current = id;
          setError(e instanceof Error ? e.message : String(e));
          if (current.snapshot && usesSearchFast(current.snapshot.settings)) setAnswer("");
          setRequestState("请求已停止");
          markPractice(value, {status:"review"});
          await refresh();
        }
      } finally {
        if (requestId.current === id) {
          stateRef.current.busy = false;
          setBusy(false);
        }
      }
    },
    [refresh],
  );
  function autoQuestion(text: string, image?: Capture, confirmed = false) {
    if (/单选|多选/.test(text) && optionLabels(text).length < 2) {
      setError("选择题的选项尚不完整，自动回答已等待。请包含全部选项。");
      return;
    }
    if (stateRef.current.snapshot?.settings.mode === "practice" && requiresFigure(text) && !image) {
      setError("本题依赖图示，自动回答已等待。请确认附图，或明确开启本轮自动附图。");
      return;
    }
    const missing = missingOptionLabels(text);
    if (missing.length) {
      setError(`识别出的选项缺少 ${missing.join("、")}，已暂停本题自动回答。请核对题目选区并补齐。`);
      return;
    }
    const s = stateRef.current;
    if (
      !s.snapshot?.settings.autoDetect ||
      !canAsk(s.snapshot.settings) ||
      s.paused ||
      s.busy
    )
      return;
    const key = questionKey(text);
    if (key === lastDetected.current) return;
    clearTimeout(autoTimer.current);
    const submit = () => {
      const current = stateRef.current;
      if (current.paused || current.busy || !current.snapshot?.settings.autoDetect || !canAsk(current.snapshot.settings) || questionKey(current.question) !== key) return;
      lastDetected.current = key;
      void ask(text, false, image);
    };
    if (confirmed) submit();
    else autoTimer.current = setTimeout(submit, 350);
  }
  async function analyzeQuestion(text: string, epoch = ocrEpoch.current) {
    const result = await api<Analysis>("analyze", { question: text });
    if (epoch !== ocrEpoch.current || stateRef.current.question !== text) return;
    setAnalysis(result);
    return result;
  }
  async function prepare(text = stateRef.current.question) {
    if (await analyzeQuestion(text)) setNotice("已在本地提取题型并检索相关资料");
  }
  async function startAudio(kind: "microphone" | "system", sourceId = "") {
    if (stopPending.current) return;
    if (stateRef.current.paused) throw new Error("请先恢复任务");
    const epoch = ++audioEpoch.current;
    setAudioState("初始化本地模型…");
    try {
      await api("speech-start");
      if (epoch !== audioEpoch.current) return;
      await audio.current.start(
        kind,
        device,
        sourceId,
        (blob, metadata) => {
          setAudioState(metadata.final ? "确认分句中…" : "临时识别中…");
          void api<SpeechResult>("transcribe", { audio: blob, ...metadata })
            .then((result) => {
              if (epoch !== audioEpoch.current || result.skipped) return;
              if (!result.final) {
                if (
                  !confirmedUtterances.current.has(result.utteranceId) &&
                  result.text
                )
                  setPartialSpeech((previous) =>
                    previous?.utteranceId === result.utteranceId &&
                    previous.revision > result.revision
                      ? previous
                      : result,
                  );
              } else {
                if (confirmedUtterances.current.has(result.utteranceId)) return;
                confirmedUtterances.current.add(result.utteranceId);
                if (confirmedUtterances.current.size > 80)
                  confirmedUtterances.current.delete(
                    confirmedUtterances.current.values().next().value!,
                  );
                setPartialSpeech((previous) =>
                  previous?.utteranceId === result.utteranceId
                    ? undefined
                    : previous,
                );
                if (result.text) {
                  setTranscripts((prev) => [
                    ...prev.slice(-39),
                    {
                      text: result.text,
                      source: kind === "microphone" ? "麦克风" : "系统音频",
                      time: new Date().toLocaleTimeString("zh-CN", {
                        hour12: false,
                      }),
                    },
                  ]);
                  if (isQuestion(result.text)) {
                    changeQuestion(result.text);
                    recordQuestion(result.text);
                    autoQuestion(result.text);
                  } else if (!stateRef.current.busy) changeQuestion(result.text);
                }
              }
              setAudioState("正在聆听");
            })
            .catch((e) => {
              if (epoch !== audioEpoch.current) return;
              setError(String(e.message));
              void stopAudio();
            });
        },
        setLevel,
        () => {
          setError("音频设备连接已结束，请重新选择。");
          void stopAudio();
        },
      );
      if (epoch !== audioEpoch.current) {
        await audio.current.stop();
        return;
      }
      setAudioActive({ kind, sourceId });
      setAudioState("正在聆听");
    } catch (e) {
      if (epoch === audioEpoch.current) {
        setAudioState("未采集");
        await audio.current.stop();
        await api("speech-stop");
      }
      throw e;
    }
  }
  async function stopAudio() {
    audioEpoch.current++;
    setPartialSpeech(undefined);
    await audio.current.stop();
    await api("speech-stop");
    setAudioActive(undefined);
    setAudioState("未采集");
    setLevel(0);
  }
  function resetLocalTasks() {
    if (stateRef.current.busy) markPractice(stateRef.current.question, {status:"review"});
    setPracticeStatus((status) => (status === "active" ? "ended" : status));
    audioEpoch.current++;
    setPartialSpeech(undefined);
    setCaptionPreview("");
    ocrEpoch.current++;
    requestId.current = "";
    clearTimeout(autoTimer.current);
    stableScan.current.reset();
    lastVisualFrame.current = "";
    setAutoVision(false);
    autoVisionRef.current = false;
    lastDetected.current = "";
    resumedAudio.current = undefined;
    setScreenActive(false);
    setScreenshot(undefined);
    setImageAttachment(undefined);
    setScreenState("未采集");
    setScreenBusy(false);
    setAudioActive(undefined);
    setAudioState("未采集");
    setLevel(0);
    setPaused(false);
    setBusy(false);
    setRequestState("已停止");
    stateRef.current.busy = false;
    stateRef.current.paused = false;
    stateRef.current.imageAttachment = undefined;
  }
  function stopAll() {
    if (stopPending.current) return stopPending.current;
    setStopping(true);
    resetLocalTasks();
    stopPending.current = Promise.all([audio.current.stop(), api("stop")])
      .then(async () => {
        const previous = restoreAutoDetect.current;
        if (previous !== undefined) {
          restoreAutoDetect.current = undefined;
          await patch({ autoDetect: previous });
        }
      })
      .finally(() => {
        stopPending.current = undefined;
        setStopping(false);
      });
    return stopPending.current;
  }
  function resetScreenScan() {
    ocrEpoch.current++;
    stableScan.current.reset();
    clearTimeout(autoTimer.current);
    setScreenBusy(false);
    setCaptionPreview("");
  }
  function setContinuousRecognition(enabled: boolean) {
    if (enabled && captionMode?.kind === "region" && !crop) return;
    resetScreenScan();
    setScreenActive(enabled);
    if (!enabled && captionMode?.kind === "native" && captionMode.source === "windows") {
      void run(() => api("native-caption-stop"));
    }
    setScreenState(captionMode
      ? enabled ? "等待会议字幕" : "字幕收录已停止"
      : enabled ? "准备连续识别…" : "连续识别已停止");
  }
  function startPractice() {
    if (stopPending.current || paused || practiceStatus === "active" || screenActive || busy) {
      return;
    }
    setError("");
    setPracticeStatus("active");
    if (source && captureConfirmed && !captionMode) setContinuousRecognition(true);
  }
  async function endPractice() {
    await stopAll();
    setPracticeStatus("ended");
  }
  async function switchMode(mode: Settings["mode"]) {
    if (mode === stateRef.current.snapshot?.settings.mode) return;
    if (mode === "interview" && practiceStatus === "active") await stopAll();
    await patch({ mode });
  }
  async function togglePause() {
    if (stopPending.current) return;
    if (!paused) {
      resumedAudio.current = audioActive;
      const epoch = ++audioEpoch.current;
      setPartialSpeech(undefined);
      setCaptionPreview("");
      ocrEpoch.current++;
      requestId.current = "";
      clearTimeout(autoTimer.current);
      stableScan.current.reset();
      lastDetected.current = "";
      await audio.current.stop();
      if (epoch !== audioEpoch.current) return;
      setAudioActive(undefined);
      setAudioState("已暂停");
      setScreenBusy(false);
      setPaused(true);
      setBusy(false);
      setRequestState("已暂停");
      await api("pause", true);
    } else {
      const epoch = audioEpoch.current;
      await api("pause", false);
      if (epoch !== audioEpoch.current) return;
      const caption = stateRef.current.captionMode;
      if (screenActive && caption?.kind === "native" && caption.source === "windows")
        setScreenState("正在连接 Windows 实时字幕…");
      setPaused(false);
      stateRef.current.paused = false;
      setAudioState("未采集");
      setRequestState("待命");
      if (resumedAudio.current) {
        const last = resumedAudio.current;
        resumedAudio.current = undefined;
        await startAudio(last.kind, last.sourceId);
      }
    }
  }
  useEffect(
    () =>
      window.copilot.onControl((command) => {
        if (command === "stop") {
          resetLocalTasks();
          void audio.current.stop();
          setScreenActive(false);
          setAudioActive(undefined);
          setAudioState("未采集");
        }
        if (command === "settings" || command === "stop") void refresh();
        if (command === "ask") void ask();
        if (command === "toggle-pause") void run(togglePause);
        if (command === "emergency-stop") void run(stopAll);
      }),
    [refresh, ask, run, paused, audioActive],
  );
  async function openSources(kind: CapturePicker) {
    if (stopPending.current) return;
    if (kind !== "audio") {
      resetScreenScan();
      setScreenActive(false);
      setScreenState("请选择捕获来源");
      if (stateRef.current.captionMode?.kind === "native") await api("native-caption-stop");
    }
    const epoch = kind === "audio" ? audioEpoch : ocrEpoch;
    const before = epoch.current;
    if (kind === "caption") {
      setSources([]);
      setSourceModal(kind);
    }
    const available = await api<Source[]>("sources");
    if (before !== epoch.current) return;
    setSources(available);
    if (kind !== "caption") setSourceModal(kind);
  }
  async function chooseSource(item: Source) {
    if (sourceModal === "audio") {
      setSourceModal(null);
      await startAudio("system", item.id);
      return;
    }
    const epoch = ++ocrEpoch.current;
    clearTimeout(autoTimer.current);
    stableScan.current.reset();
    lastVisualFrame.current = "";
    setScreenActive(false);
    setScreenBusy(false);
    setSourceSelecting(true);
    try {
      const selectedFrame = await captureSource(item);
      if (epoch !== ocrEpoch.current) return;
      if ("fallback" in selectedFrame) showScreenFallback(selectedFrame);
      else showCaptureFrame(item, selectedFrame, false, sourceModal === "caption");
    } catch (error) {
      if (epoch === ocrEpoch.current) throw error;
    } finally { setSourceSelecting(false); }
  }
  async function chooseNativeCaption(provider: NativeCaptionApp) {
    const epoch = ocrEpoch.current;
    setSourceSelecting(true);
    try {
      const result = await api<NativeCaptionRead>("native-caption", { source: provider });
      if (epoch !== ocrEpoch.current) return;
      if (result.status !== "ready") throw new Error(captionSourceHint(provider, result.status));
      const previous = stateRef.current.captionMode;
      if (previous?.kind !== "native" || previous.source !== provider || previous.windowHandle !== result.windowHandle)
        lastCaption.current = undefined;
      const mode: NativeCaptionSource = { kind: "native", source: provider, windowHandle: result.windowHandle };
      setCaptionMode(mode);
      setSource(undefined);
      setCaptureConfirmed(false);
      setCrop(undefined);
      setFrame(undefined);
      setScreenshot(undefined);
      setImageAttachment(undefined);
      Object.assign(stateRef.current, { captionMode: mode, source: undefined, crop: undefined, imageAttachment: undefined });
      setSourceModal(null);
      collectCaption(result.text, nativeCaptionLabels[provider], false);
      setScreenActive(true);
    } catch (error) {
      if (epoch === ocrEpoch.current) throw error;
    } finally { setSourceSelecting(false); }
  }
  function showCaptureFrame(item: Source, preview: Capture, requiresSelection = false, captions = false) {
    const mode: CaptionMode | undefined = captions ? { kind: "region" } : undefined;
    if (item.id !== stateRef.current.source?.id || mode?.kind !== stateRef.current.captionMode?.kind)
      lastCaption.current = undefined;
    setSource(item);
    setCaptionMode(mode);
    setCaptureConfirmed(false);
    stateRef.current.source = item;
    stateRef.current.captionMode = mode;
    stateRef.current.crop = undefined;
    stateRef.current.imageAttachment = undefined;
    setScreenshot(undefined);
    setImageAttachment(undefined);
    setCrop(undefined);
    setFrame({ ...preview, requiresSelection });
    setSourceModal(null);
    setScreenState(captions ? "已选屏幕 · 等待框选字幕" :
      requiresSelection ? `已切换到 ${item.name} · 等待框选` : "已选来源 · 等待识别");
  }
  function showScreenFallback({ fallback }: ScreenCaptureFallback) {
    resetScreenScan();
    lastVisualFrame.current = "";
    setScreenActive(false);
    setError("");
    showCaptureFrame(fallback.source, fallback.frame, true);
  }
  function dismissCaptureFrame() {
    if (frame?.requiresSelection || (captionMode && !captureConfirmed)) {
      setSource(undefined);
      stateRef.current.source = undefined;
      setScreenState("未采集");
    } else if (captionMode) {
      setScreenState("字幕收录已停止");
    }
    setFrame(undefined);
  }
  async function adjustCaptureSelection(item: Source) {
    if (captionMode) {
      resetScreenScan();
      setScreenActive(false);
      setScreenState("等待调整字幕区");
    }
    const epoch = ocrEpoch.current;
    const preview = await captureSource(item);
    if (epoch !== ocrEpoch.current) return;
    if ("fallback" in preview) showScreenFallback(preview);
    else setFrame(preview);
  }
  async function capturePreview() {
    const current = stateRef.current;
    if (!current.source || current.paused)
      throw new Error("请先选择屏幕，并确保任务未暂停");
    const epoch = ocrEpoch.current;
    const next = await captureSource(current.source, current.crop);
    if (epoch !== ocrEpoch.current) return;
    if ("fallback" in next) {
      showScreenFallback(next);
      return;
    }
    setScreenshot(next);
    setImageAttachment(undefined);
    stateRef.current.imageAttachment = undefined;
  }
  async function importQuestionImage() {
    const epoch = ocrEpoch.current;
    setOpeningQuestionImage(true);
    try {
      const image = await api<Capture | undefined>("open-question-image");
      if (!image || epoch !== ocrEpoch.current) return;
      resetScreenScan();
      setScreenActive(false);
      if (stateRef.current.captionMode?.kind === "native") await api("native-caption-stop");
      setQuestionImage(image);
    } finally {
      setOpeningQuestionImage(false);
    }
  }
  function applyQuestionImage(value: Crop | undefined, generateAnswer: boolean) {
    if (!questionImage) return;
    resetScreenScan();
    stateRef.current.imageAttachment = undefined;
    setScreenshot(undefined);
    setImageAttachment(undefined);
    setQuestionImage(undefined);
    void run(() => performOCR(false, { kind: "file", image: questionImage.image, crop: value, generateAnswer }));
  }
  function collectCaption(raw: string, label: string, fromImage: boolean) {
    const text = normalizeCaption(raw, fromImage);
    if (!fromImage) setCaptionPreview(text);
    if (!/[\p{L}\p{N}]/u.test(text)) {
      stableScan.current.reset();
      setScreenState(`等待${label}`);
      return "waiting";
    }
    if (!stableScan.current.observe(text)) {
      setScreenState(`正在读取${label}`);
      return "pending";
    }
    setScreenState(`${label}收录中`);
    const previous = lastCaption.current;
    const now = performance.now();
    const change = mergeCaption(previous, text, previous !== undefined && now - previous.seenAt < 4500);
    if (!change) {
      if (previous) previous.seenAt = now;
      return "ready";
    }

    const revised = change.update ? previous?.entry : undefined;
    const entry: Transcript = {
      text: change.text,
      source: label,
      time: revised?.time ?? new Date().toLocaleTimeString("zh-CN", { hour12: false }),
    };
    lastCaption.current = { text: change.text, frame: change.frame, entry, seenAt: now };
    setTranscripts((entries) => {
      const index = revised ? entries.indexOf(revised) : -1;
      return index < 0 ? [...entries.slice(-39), entry] : entries.map((line, i) => i === index ? entry : line);
    });
    if (isQuestion(entry.text)) {
      changeQuestion(entry.text);
      recordQuestion(entry.text, revised?.text);
      autoQuestion(entry.text);
    }
    return "ready";
  }
  async function performOCR(continuous = false, preview?: OCRPreview) {
    if (stopPending.current || stateRef.current.paused) return;
    const { source, crop, question: initialQuestion } = stateRef.current;
    const captions = stateRef.current.captionMode?.kind === "region" && !preview;
    if (!source && !preview) throw new Error("请先选择屏幕、窗口或题目图片");
    if (captions && !crop) throw new Error("请先框选会议字幕");
    const epoch = ocrEpoch.current;
    const attachImage = !captions && preview?.kind !== "file" && autoVisionRef.current;
    setScreenBusy(true);
    if (!captions) setScreenState("本地 OCR 中…");
    try {
      const result = await api<CaptureResult<OCRCapture>>(
        "capture-ocr",
        {
          id: preview?.kind === "file" ? undefined : source?.id,
          displayId: source?.displayId,
          windowFallback: !preview && !captions,
          crop: preview ? preview.crop : crop,
          preview: preview?.image,
          reuse: continuous,
          captions,
          includeImage: !captions && (!continuous || attachImage),
        },
      );
      if (epoch !== ocrEpoch.current) return;
      if ("fallback" in result) {
        showScreenFallback(result);
        return;
      }
      if (captions) return collectCaption(result.text, "会议字幕", true);
      if (preview && stateRef.current.question !== initialQuestion) {
        setScreenState("已保留编辑的题目 · 可重新识别");
        return;
      }
      if (continuous && attachImage !== autoVisionRef.current) return "pending";
      const image = result.image ? { image: result.image, width: result.width, height: result.height } : undefined;
      const practice = stateRef.current.snapshot?.settings.mode === "practice";
      const scan = practice
        ? parsePracticeScan(result.text, { formLayout: !continuous })
        : { completed: false, questions: result.text.trim() ? [{ text: result.text }] : [] };
      if (scan.completed) {
        await stopAll();
        setPracticeStatus("ended");
        setScreenState("页面显示已结束 · 已停止采集");
        setNotice("已停止采集和请求；没有执行网页提交操作");
        return;
      }
      if (!scan.questions.length) {
        if (!continuous) throw new Error("未读到完整题目，请调整选区或放大题目");
        stableScan.current.reset();
        clearTimeout(autoTimer.current);
        setScreenState("等待页面显示题目");
        return "empty";
      }
      const stableText = scan.questions.map(q => `${q.number || ""}:${q.text}`).join("\n");
      const identity = stableText + (attachImage ? result.frameKey : "");
      const stable = !continuous || stableScan.current.observe(identity, attachImage);
      if (practice && stable) updatePractice(collectPracticeQuestions(practiceRef.current, scan.questions));
      if (scan.questions.length > 1) {
        clearTimeout(autoTimer.current);
        changeQuestion("");
        setError(`同屏识别到 ${scan.questions.length} 题，已分别收录。请在本次识别记录中选择一题查看分析。`);
        setScreenState(stable ? "多题已收录 · 请选择" : "等待画面稳定");
        return stable ? "ready" : "pending";
      }
      const scannedQuestion = scan.questions[0];
      const nextText = scannedQuestion.text;
      const numberedPrompt = "number" in scannedQuestion && Boolean(scannedQuestion.number) &&
        nextText.replace(/^\s*第\s*\d+\s*题\s*/, "").trim().length >= 3;
      const looksLikeQuestion = numberedPrompt ||
        isQuestion(nextText) || requiresFigure(nextText) || /(?:单选|多选|判断|填空|问答|编程)题/.test(nextText) ||
        /^(?:请)?(?:计算|求解|证明|简述|比较|分析|列出)/m.test(nextText);
      const visualChanged = attachImage && lastVisualFrame.current !== result.frameKey;
      if (visualChanged) {
        lastVisualFrame.current = result.frameKey;
        markPractice(nextText, {status:"recorded",answer:""});
      }
      const textChanged = questionKey(nextText) !== questionKey(stateRef.current.question);
      if (!continuous || visualChanged || textChanged) changeQuestion(nextText, visualChanged);
      if (!continuous) setScreenshot(image);
      setScreenState(!stable ? "等待两次画面稳定 · 选区应避开计时器" :
        continuous && !looksLikeQuestion ? "未确认题干 · 请核对选区" : `本地 OCR · ${result.language}`);
      if (continuous && stable && looksLikeQuestion) autoQuestion(nextText, attachImage ? image : undefined, true);
      if (!continuous || textChanged) {
        const nextAnalysis = await analyzeQuestion(nextText, epoch);
        if (!continuous && nextAnalysis) setScreenState(`本地分析完成 · ${nextAnalysis.type}`);
        if (preview?.kind === "file" && preview.generateAnswer && nextAnalysis) {
          const incompleteChoices = (nextAnalysis.type === "单选题" || nextAnalysis.type === "多选题") &&
            (optionLabels(nextText).length < 2 || missingOptionLabels(nextText).length > 0);
          if (requiresFigure(nextText)) {
            setNotice("请核对题干并确认附图，再生成回答");
          } else if (!looksLikeQuestion || incompleteChoices) {
            setNotice("请核对识别出的题干和选项，再生成回答");
          } else if (stateRef.current.snapshot?.settings.mode === "practice") {
            await ask(nextText);
          }
        }
      }
      return stable ? "ready" : "pending";
    } catch (error) {
      if (epoch !== ocrEpoch.current) return;
      setScreenState("识别失败 · 请检查来源与选区");
      throw error;
    } finally {
      if (epoch === ocrEpoch.current) setScreenBusy(false);
    }
  }
  function applyCaptureSelection(value?: Crop, preview?: Capture) {
    const captions = captionMode?.kind === "region";
    if (captions && !value) return;
    resetScreenScan();
    lastVisualFrame.current = "";
    stateRef.current.crop = value;
    stateRef.current.imageAttachment = undefined;
    setCrop(value);
    setCaptureConfirmed(true);
    setScreenshot(undefined);
    setImageAttachment(undefined);
    setFrame(undefined);
    if (captions) {
      setScreenActive(true);
      setScreenState("等待会议字幕");
      return;
    }
    if (preview) {
      setScreenActive(false);
      void run(() => performOCR(false, { kind: "screen", image: preview.image, crop: value }));
      return;
    }
    if (practiceStatus === "active" && stateRef.current.snapshot?.settings.mode === "practice" && !paused && !stopping) {
      setScreenActive(true);
      setScreenState("准备连续识别…");
    }
    setNotice(value ? "已设置题目选区" : "将识别完整来源");
  }
  async function scanNativeCaption({ source, windowHandle }: NativeCaptionSource) {
    const epoch = ocrEpoch.current;
    try {
      const result = await api<NativeCaptionRead>("native-caption", { source, windowHandle });
      if (epoch !== ocrEpoch.current) return;
      if (result.status !== "ready" && (source === "windows" || result.status !== "text-unavailable"))
        throw new Error(captionSourceHint(source, result.status));
      return collectCaption(result.status === "ready" ? result.text : "", nativeCaptionLabels[source], false);
    } catch (error) {
      if (epoch === ocrEpoch.current) throw error;
    }
  }
  useEffect(() => {
    if (!screenActive || paused) return;
    let stopped = false;
    let emptyScans = 0;
    let confirming = false;
    let timer: ReturnType<typeof setTimeout>;
    async function loop() {
      let delay = 1200;
      try {
        const mode = stateRef.current.captionMode;
        const status = await (mode?.kind === "native" ? scanNativeCaption(mode) : performOCR(true));
        if (stopped) return;
        emptyScans = status === "empty" ? emptyScans + 1 : 0;
        if (emptyScans >= 3) throw new Error("连续三次未识别到题目，请检查浏览器是否可见并调整选区");
        if ((status === "pending" && !confirming) || status === "empty") delay = 300;
        else if (mode) delay = mode.kind !== "native" ? 700 : mode.source === "windows" ? 250 : 400;
        confirming = status === "pending";
      } catch (e) {
        if (!stopped) {
          setError(String((e as Error).message));
          setScreenActive(false);
          setCaptionPreview("");
          setScreenState("识别已停止");
          if (stateRef.current.captionMode?.kind === "native") void api("native-caption-stop").catch(() => {});
        }
        return;
      }
      if (!stopped) timer = setTimeout(loop, delay);
    }
    timer = setTimeout(loop, 100);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [screenActive, paused]);
  async function enumerateDevices() {
    const all = await navigator.mediaDevices.enumerateDevices();
    setDevices(all.filter((d) => d.kind === "audioinput"));
  }
  async function saveEditor() {
    if (!editor?.content?.trim()) throw new Error("请输入资料内容");
    await api("material-save", {
      ...editor,
      title: editor.title || "未命名资料",
      kind: editor.kind || "技术笔记",
    });
    setEditor(undefined);
    await refresh();
    setNotice("资料已保存到本机");
  }
  if (!snapshot)
    return (
      <div className="loading">
        <Sparkles size={30} />
        <p>{error || "正在打开本地工作空间…"}</p>
      </div>
    );
  const settings = snapshot.settings;
  const nativeCaption = captionMode?.kind === "native" ? nativeCaptionLabels[captionMode.source] : undefined;
  const compact = settings.compact;
  const closeToBackground = settings.closeToTray &&
    (snapshot.desktop.trayAvailable || snapshot.shortcutRegistered);
  const closeLabel = closeToBackground ? "关闭窗口并继续后台运行" : "完全退出助手";
  const quitHint = snapshot.desktop.exitShortcutRegistered
    ? "完全退出助手（Ctrl+Shift+Q）"
    : "完全退出助手";
  const quitAssistant = () => void run(() => api("window", "quit"));
  const modelReady = canAsk(settings);
  const practiceActive = practiceStatus === "active";
  const practiceWorking = practiceActive || screenActive || busy;
  const practiceLabel = stopping
    ? "正在结束…"
    : practiceWorking
      ? (paused ? "已暂停" : "答题中")
      : (practiceStatus === "ended" ? "已结束" : "未开始");
  const practiceControls = settings.mode === "practice" && (
    <div className="practice-controls" role="group" aria-label="答题控制">
      <button
        className="primary"
        type="button"
        disabled={practiceWorking || paused || stopping}
        title={
          captureConfirmed ? "开始连续识别已确认的区域" : "开始后可输入题目或选择屏幕"
        }
        onClick={startPractice}
      >
        <Play size={14} aria-hidden="true" />
        开始答题
      </button>
      <button
        className="danger-text"
        type="button"
        disabled={stopping || (!practiceWorking && !screenBusy && !audioActive)}
        title="停止采集与回答，保留本轮记录"
        onClick={() => void run(endPractice)}
      >
        <Square size={12} aria-hidden="true" />
        结束答题
      </button>
      <span className={`practice-status${practiceWorking && !paused ? " live" : ""}`} role="status">
        {practiceLabel}
      </span>
    </div>
  );
  const backendLabel = settings.answerBackend === "codex"
    ? "本机 Codex"
    : settings.gptSearchFast
      ? "GPT 搜索快答"
      : settings.model || "API 问答";
  const showSettings = (section: SettingsSection) => {
    setSettingsSection(section);
    setPage("settings");
  };
  const dismissSources = () => {
    if (sourceModal !== "audio") resetScreenScan();
    if (sourceModal === "caption") void api("native-caption-stop").catch(() => {});
    setSourceModal(null);
  };
  const currentPage = pages.find((item) => item.id === page);
  if (settings.overlay)
    return (
      <UsageView
        question={question}
        answer={answer}
        citations={citations}
        onEditCitations={() => setCitations([])}
        onQuestion={text => changeQuestion(text, false, true)}
        onAnswer={setAnswer}
        onAsk={() => void ask()}
        practiceControls={practiceControls}
        partialText={partialSpeech?.text}
        status={
          (imageAttachment ? "附图已确认 · " : "") +
          (paused
            ? "已暂停"
            : settings.clickThrough
              ? "鼠标穿透中"
              : busy && usesSearchFast(settings)
                ? requestState
                : audioActive
                ? "音频采集中"
                : screenActive
                  ? "屏幕识别中"
                  : busy
                    ? "回答中"
                    : "")
        }
        error={error}
        background={settings.overlayBackground}
        textColor={settings.overlayText}
        onManage={() => void run(() => patch({ overlay: false }))}
        onQuit={quitAssistant}
        quitHint={quitHint}
      />
    );

  return (
    <div className={`app ${compact ? "compact" : ""}`}>
      <header className="titlebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <AudioLines size={18} />
          </span>
          <b>Interview Assistant</b>
          <span className="version">v{snapshot.version}</span>
        </div>
        <div className="window-actions">
          <button
            title={settings.alwaysOnTop ? "取消置顶" : "窗口置顶"}
            aria-pressed={settings.alwaysOnTop}
            onClick={() =>
              void run(() => patch({ alwaysOnTop: !settings.alwaysOnTop }))
            }
          >
            <Pin size={14} />
          </button>
          <button
            title={compact ? "展开窗口" : "紧凑模式"}
            aria-pressed={compact}
            onClick={() => void run(() => patch({ compact: !compact }))}
          >
            <Layers size={14} />
          </button>
          <button title="最小化" onClick={() => void api("window", "minimize")}>
            <Minus size={15} />
          </button>
          <button
            title="最大化 / 还原"
            onClick={() => void api("window", "maximize")}
          >
            <Maximize2 size={13} />
          </button>
          {closeToBackground && (
            <button
              type="button"
              aria-label="完全退出助手"
              title={quitHint}
              onClick={quitAssistant}
            >
              <Power size={15} aria-hidden="true" />
            </button>
          )}
          <button
            className="close"
            type="button"
            aria-label={closeLabel}
            title={closeToBackground ? closeLabel : quitHint}
            onClick={closeToBackground
              ? () => void run(() => api("window", "close"))
              : quitAssistant}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="shell">
        <aside className="sidebar">
          <nav aria-label="主导航">
            {pages.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                aria-label={label}
                aria-current={page === id ? "page" : undefined}
                className={page === id ? "selected" : ""}
                onClick={() => setPage(id)}
                title={label}
              >
                <Icon size={18} />
                <span>{label}</span>
                {id === "library" && snapshot.materials.length > 0 && (
                  <small>{snapshot.materials.length}</small>
                )}
              </button>
            ))}
          </nav>
          <div className="local-card">
            <ShieldCheck size={17} aria-hidden="true" />
            <span>资料存于本机</span>
          </div>
        </aside>
        <div className="main-column">
          <main ref={mainRef}>
            <div className="main-heading">
              <div>
                <h1>{currentPage?.label}</h1>
                <p>
                  {page === "workspace" && settings.mode === "practice"
                    ? "用于练习和明确允许 AI 辅助的测评。"
                    : currentPage?.description}
                </p>
              </div>
              {page === "workspace" && (
                <button
                  className="overlay-entry"
                  title="Ctrl+Shift+O"
                  onClick={() => void run(() => patch({ overlay: true }))}
                >
                  <PanelTop size={16} />
                  近透明悬浮
                </button>
              )}
            </div>
            {error && !sourceModal && (
              <div className="error" role="alert">
                <CircleAlert size={16} aria-hidden="true" />
                <span>{error}</span>
                <button title="关闭提示" onClick={() => setError("")}>
                  <X size={14} />
                </button>
              </div>
            )}
            {page === "workspace" && (
              <>
                <div className="mode-row">
                  <div
                    className="mode-switch"
                    role="group"
                    aria-label="问答模式"
                  >
                    <button
                      className={settings.mode === "interview" ? "active" : ""}
                      aria-pressed={settings.mode === "interview"}
                      disabled={stopping}
                      onClick={() => void run(() => switchMode("interview"))}
                    >
                      <Mic size={16} />
                      面试模式
                    </button>
                    <button
                      className={settings.mode === "practice" ? "active" : ""}
                      aria-pressed={settings.mode === "practice"}
                      disabled={stopping}
                      onClick={() => void run(() => switchMode("practice"))}
                    >
                      <ScanLine size={16} />
                      线上测试
                    </button>
                  </div>
                  <button
                    className={`model-status ${modelReady ? "connected" : ""}`}
                    aria-label={
                      modelReady
                        ? `当前问答服务 ${backendLabel}`
                        : "问答未启用 · 配置模型"
                    }
                    title={modelReady ? backendLabel : "打开模型与问答设置"}
                    onClick={() => showSettings("connection")}
                  >
                    <span className="model-dot" aria-hidden="true" />
                    <span>
                      {modelReady ? (
                        backendLabel
                      ) : (
                        <>
                          <span className="model-off">问答未启用 · </span>
                          配置模型
                        </>
                      )}
                    </span>
                    <ChevronRight size={14} />
                  </button>
                  {practiceControls}
                </div>
                <section
                  className="panel source-panel"
                  aria-labelledby="source-heading"
                >
                  <div className="source-header">
                    <h2 id="source-heading">问题来源</h2>
                    <button
                      className={`auto-answer-status${settings.autoDetect ? " enabled" : ""}`}
                      onClick={() => showSettings("connection")}
                    >
                      自动回答{settings.autoDetect ? "已开启" : "已关闭"}
                      <ChevronRight size={14} />
                    </button>
                  </div>
                  <div className="source-groups">
                    <div
                      className="source-group"
                      role="group"
                      aria-labelledby="audio-heading"
                    >
                      <h3 id="audio-heading">
                        <AudioLines size={15} /> 音频转录
                      </h3>
                      <div className="source-actions">
                        <button
                          disabled={paused || stopping || audioState.includes("初始化")}
                          className={audioActive ? "recording" : ""}
                          onClick={() =>
                            void run(() =>
                              audioActive
                                ? stopAudio()
                                : startAudio("microphone"),
                            )
                          }
                        >
                          <Mic size={15} />
                          {audioActive ? "停止音频" : "麦克风"}
                        </button>
                        <button
                          disabled={
                            paused ||
                            stopping ||
                            Boolean(audioActive) ||
                            audioState.includes("初始化")
                          }
                          onClick={() => void run(() => openSources("audio"))}
                        >
                          <AudioLines size={15} />
                          系统音频
                        </button>
                        <button
                          disabled={paused || stopping}
                          onClick={() => void run(() => openSources("caption"))}
                        >
                          <MessageSquareText size={15} />
                          会议字幕
                        </button>
                        <button
                          className="quick-answer"
                          disabled={
                            paused ||
                            stopping ||
                            Boolean(audioActive) ||
                            audioState.includes("初始化") ||
                            !modelReady
                          }
                          title={
                            modelReady
                              ? "确认完整问题后自动生成简短答案"
                              : "请先在模型与问答设置中启用问答"
                          }
                          onClick={() =>
                            void run(async () => {
                              if (restoreAutoDetect.current === undefined)
                                restoreAutoDetect.current = settings.autoDetect;
                              try {
                                await patch({
                                  autoDetect: true,
                                  answerStyle: "仅答案",
                                });
                                await startAudio("microphone");
                                setNotice(
                                  "语音快答已启动。停顿并确认问题后会自动生成答案。",
                                );
                              } catch (error) {
                                const previous = restoreAutoDetect.current;
                                restoreAutoDetect.current = undefined;
                                if (previous !== undefined)
                                  await patch({ autoDetect: previous });
                                throw error;
                              }
                            })
                          }
                        >
                          <Sparkles size={14} />
                          语音快答（麦克风）
                        </button>
                      </div>
                      {audioActive && (
                        <div className="audio-meter">
                          <div>
                            <span
                              style={{
                                width: `${Math.min(100, level * 600)}%`,
                              }}
                            />
                          </div>
                          <small>
                            {audioActive.kind === "system"
                              ? "系统音频回环"
                              : "麦克风"}{" "}
                            · {level < 0.005 ? "等待声音" : "检测到声音"}
                          </small>
                        </div>
                      )}
                    </div>
                    <div
                      className="source-group"
                      role="group"
                      aria-labelledby="screen-heading"
                    >
                      <h3 id="screen-heading">
                        <ScanLine size={15} /> 屏幕识别
                      </h3>
                      <div className="source-actions">
                        <button
                          disabled={paused || stopping}
                          onClick={() => void run(() => openSources("ocr"))}
                        >
                          <Monitor size={15} />
                          选择屏幕
                        </button>
                        {settings.mode === "practice" && (
                          <button
                            type="button"
                            disabled={paused || stopping || screenBusy || busy || openingQuestionImage}
                            onClick={() => void run(importQuestionImage)}
                          >
                            <Upload size={15} aria-hidden="true" />
                            导入题目图片
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  {(source || nativeCaption) && (
                    <div className="capture-control">
                      <b>
                        <Monitor size={13} />
                        <span title={source?.name}>{nativeCaption ?? (captionMode ? `会议字幕 · ${source?.name}` : source?.name)}</span>
                      </b>
                      <div className="button-row">
                        {!captionMode && (
                          <button
                            disabled={paused || stopping || screenBusy}
                            title="重新抓取选区并在本地分析题目"
                            onClick={() => void run(() => performOCR())}
                          >
                            <ScanLine size={14} />
                            {screenBusy ? "识别中…" : "手动 OCR"}
                          </button>
                        )}
                        {source && (
                          <button
                            disabled={paused || stopping || screenBusy}
                            onClick={() => void run(() => adjustCaptureSelection(source))}
                          >
                            {captionMode ? "调整字幕区" : "调整选区"}
                          </button>
                        )}
                        <label className="check-label">
                          <input
                            type="checkbox"
                            checked={screenActive}
                            disabled={paused || stopping || (captionMode?.kind === "region" && !crop)}
                            onChange={(e) => setContinuousRecognition(e.target.checked)}
                          />
                          {captionMode ? "连续收录字幕" : "连续识别"}
                        </label>
                      </div>
                    </div>
                  )}
                  {source && !captionMode && (
                    <label className="check-label auto-vision">
                      <input
                        aria-label="本轮自动回答附上选区截图"
                        type="checkbox"
                        checked={autoVision}
                        disabled={!imageAvailable || paused}
                        onChange={(e) => {
                          setAutoVision(e.target.checked);
                          autoVisionRef.current = e.target.checked;
                          stableScan.current.reset();
                          lastVisualFrame.current = "";
                          clearTimeout(autoTimer.current);
                          lastDetected.current = "";
                        }}
                      />
                      <span>
                        本轮自动回答附上选区截图{" "}
                        <small>会发送至当前服务，可能产生图像用量。</small>
                      </span>
                    </label>
                  )}
                  {((source && !captionMode) || screenshot || imageAttachment) && (
                    <CaptureAttachment
                      screenshot={screenshot}
                      attached={imageAttachment}
                      enabled={imageAvailable}
                      disabled={paused || stopping || screenBusy || busy}
                      onCapture={source && !captionMode ? () => void run(capturePreview) : undefined}
                      onAttach={() => {
                        if (screenshot) {
                          setImageAttachment(screenshot);
                          setNotice(
                            "已确认本次附图，下一次手动提问会发送该图片",
                          );
                        }
                      }}
                      onRemove={() => setImageAttachment(undefined)}
                    />
                  )}
                </section>
                <div className="work-grid">
                  <section className="panel input-panel">
                    <div className="panel-heading">
                      <span className="pane-icon" aria-hidden="true">
                        <FileText size={16} />
                      </span>
                      <h2>
                        {settings.mode === "interview"
                          ? "当前问题"
                          : "识别题目"}
                      </h2>
                    </div>
                    <textarea
                      className="question"
                      aria-label="当前问题"
                      placeholder={
                        settings.mode === "interview"
                          ? "输入面试问题，或在上方开启语音转录。"
                          : "粘贴题目和选项，也可导入图片或选择屏幕。"
                      }
                      value={question}
                      onChange={(e) =>
                        changeQuestion(e.target.value, false, true)
                      }
                      onKeyDown={(event) => {
                        if (
                          event.key !== "Enter" ||
                          !event.ctrlKey ||
                          event.shiftKey ||
                          event.altKey ||
                          event.metaKey ||
                          event.nativeEvent.isComposing
                        ) {
                          return;
                        }
                        event.preventDefault();
                        if (!event.repeat && !busy && !paused && question.trim()) {
                          void ask();
                        }
                      }}
                    />
                    {partialSpeech?.text && (
                      <p className="speech-partial" role="status">
                        临时识别（待确认）：{partialSpeech.text}
                      </p>
                    )}
                    {captionPreview && (
                      <p className="speech-partial" role="status" aria-label="实时字幕">
                        {captionPreview}
                      </p>
                    )}
                    <div className="input-meta">
                      <span>
                        {question.length.toLocaleString()} / 16,000 字
                      </span>
                      {settings.mode === "practice" && (
                        <button
                          type="button"
                          disabled={!question.trim() || busy || screenActive || screenBusy || stopping}
                          title="按题号和选项格式整理到本次识别记录"
                          onClick={organizePastedQuestions}
                        >
                          整理粘贴题目
                        </button>
                      )}
                      <button
                        disabled={!question || busy}
                        onClick={() => {
                          changeQuestion("", true);
                          setAnalysis(undefined);
                          setAnswer("");
                          lastDetected.current = "";
                        }}
                      >
                        清除当前题目
                      </button>
                    </div>
                    <div className="question-bottom">
                      <label className="answer-style">
                        <span>回答风格</span>
                        <select
                          aria-label="回答风格"
                          value={
                            usesSearchFast(settings)
                              ? "仅答案"
                              : settings.answerStyle
                          }
                          disabled={usesSearchFast(settings)}
                          onChange={(e) =>
                            void run(() =>
                              patch({
                                answerStyle: e.target.value as AnswerStyle,
                              }),
                            )
                          }
                        >
                          {styles.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      </label>
                      <button
                        className="primary"
                        title="在问题输入框按 Ctrl+Enter 提交"
                        aria-keyshortcuts="Control+Enter"
                        disabled={busy || paused || stopping || !question.trim()}
                        onClick={() => void ask()}
                      >
                        {busy ? (
                          <LoaderCircle className="spinner" size={16} />
                        ) : (
                          <Sparkles size={16} />
                        )}
                        {busy ? "生成中…" : "生成回答"}
                      </button>
                    </div>
                  </section>
                  <section className="panel answer-panel">
                    <div className="panel-heading">
                      <span className="pane-icon" aria-hidden="true">
                        <MessageSquareText size={16} />
                      </span>
                      <h2>回答内容</h2>
                      {analysis && <span className="tag">{analysis.type}</span>}
                      <button
                        className="copy-answer"
                        disabled={!answer}
                        onClick={() =>
                          void run(async () => {
                            await api("copy", answer);
                            setNotice("回答已复制");
                          })
                        }
                      >
                        <Copy size={14} />
                        复制回答
                      </button>
                    </div>
                    {answer && citations.length > 0 ? (
                      <CitedAnswer
                        answer={answer}
                        citations={citations}
                        onEdit={() => setCitations([])}
                      />
                    ) : answer ? (
                      <textarea
                        className="answer-content"
                        aria-label="回答内容（可编辑）"
                        value={answer}
                        onChange={(e) => setAnswer(e.target.value)}
                      />
                    ) : (
                      <div className="empty-answer">
                        <span className="empty-answer-icon" aria-hidden="true">
                          {busy ? (
                            <LoaderCircle className="spinner" size={22} />
                          ) : (
                            <MessageSquareText size={22} />
                          )}
                        </span>
                        <h3>{busy ? requestState : analysis ? "已完成本地分析" : "暂无回答"}</h3>
                        <p>
                          {busy
                            ? "内容将随生成进度显示。"
                            : analysis
                              ? "核对题干和选项后，可生成回答。"
                              : "提交问题后，回答会显示在这里。"}
                        </p>
                      </div>
                    )}
                    <div className="answer-footer">
                      <span>
                        <ShieldCheck size={13} />
                        {imageAttachment
                          ? "下次手动提问将发送已确认的附图"
                          : usesSearchFast(settings)
                            ? "搜索快答 · 仅答案"
                            : "按需引用本地资料"}
                      </span>
                      <button
                        disabled={!question.trim() || busy || paused || stopping}
                        title="重新生成会消耗当前服务的用量"
                        onClick={() => void ask(undefined, true)}
                      >
                        <RefreshCw size={13} />
                        重新生成
                      </button>
                    </div>
                  </section>
                </div>
                {settings.mode === "practice" && (
                  <PracticeSession
                    questions={practiceQuestions}
                    onSelect={(q) => {
                      changeQuestion(q.text);
                      setCitations([]);
                      setAnswer(q.answer);
                      setRequestState(q.answer ? "本次记录" : "等待本题回答");
                      void run(() => prepare(q.text));
                    }}
                    onCopy={() =>
                      void run(async () => {
                        await api("copy", practiceReport(practiceRef.current));
                        setNotice("本次记录已复制");
                      })
                    }
                    onClear={() =>
                      void run(async () => {
                        await stopAll();
                        changeQuestion("");
                        updatePractice([]);
                        setPracticeStatus("idle");
                      })
                    }
                  />
                )}
                <section className="panel context-panel">
                  <div className="context-header">
                    <div>
                      <BookOpen size={16} />
                      <h2>本地资料引用</h2>
                      <span className="tag">
                        {analysis?.evidence.length || 0} 个相关片段
                      </span>
                    </div>
                    <button
                      onClick={() => void run(prepare)}
                      disabled={!question.trim() || busy}
                    >
                      本地检索
                      <ChevronRight size={14} />
                    </button>
                  </div>
                  {analysis ? (
                    <div className="evidence-list">
                      {analysis.evidence.map((e, i) => (
                        <article key={i}>
                          <b>{e.title}</b>
                          <p>{e.excerpt}</p>
                        </article>
                      ))}
                      {analysis.warnings.map((w) => (
                        <p className="muted warning" key={w}>
                          {w}
                        </p>
                      ))}
                      <button
                        className="text-button"
                        onClick={() =>
                          void run(async () => {
                            await api("copy", analysis.prompt);
                            setNotice("请求预览已复制");
                          })
                        }
                      >
                        复制将发送的内容
                      </button>
                    </div>
                  ) : (
                    <p className="muted context-empty">
                      {snapshot.materials.length
                        ? "输入问题后进行本地检索，查看相关经历片段。"
                        : "暂无个人资料。可添加简历或项目经历供问答检索。"}
                      <button onClick={() => setPage("library")}>
                        管理资料
                        <ArrowRight size={13} />
                      </button>
                    </p>
                  )}
                </section>
                {transcripts.length > 0 && (
                  <section className="panel transcript-panel">
                    <div className="context-header">
                      <h2>转录记录</h2>
                      <button onClick={() => setTranscripts([])}>
                        清空转录
                      </button>
                    </div>
                    {transcripts.map((t, i) => (
                      <p key={i}>
                        <small>
                          {t.time} · {t.source}
                        </small>
                        {t.text}
                      </p>
                    ))}
                  </section>
                )}
              </>
            )}
            {page === "library" && (
              <>
                <div className="page-toolbar">
                  <span>{snapshot.materials.length} 份本地资料</span>
                  <div>
                    <button
                      onClick={() =>
                        void run(async () => {
                          await api("material-import");
                          await refresh();
                        })
                      }
                    >
                      <Upload size={16} />
                      导入 PDF / DOCX / TXT
                    </button>
                    <button
                      className="primary"
                      onClick={() =>
                        setEditor({ title: "", kind: "项目经历", content: "" })
                      }
                    >
                      <Plus size={16} />
                      添加资料
                    </button>
                  </div>
                </div>
                <div className="material-grid">
                  {snapshot.materials.map((m) => (
                    <article className="panel material" key={m.id}>
                      <div>
                        <FileText size={22} />
                        <span className="tag">{m.kind}</span>
                      </div>
                      <h3 title={m.title}>{m.title}</h3>
                      <p>{m.content.slice(0, 150)}</p>
                      <footer>
                        <small>
                          {m.content.length.toLocaleString()} 字 · 本地
                        </small>
                        <button onClick={() => setEditor(m)}>
                          编辑资料
                          <ChevronRight size={13} />
                        </button>
                      </footer>
                    </article>
                  ))}
                </div>
                {!snapshot.materials.length && (
                  <div className="panel empty-page">
                    <span className="empty-page-icon" aria-hidden="true">
                      <BookOpen size={26} />
                    </span>
                    <h2>暂无个人资料</h2>
                    <p>添加简历、项目经历或岗位要求，回答时可检索相关片段。</p>
                    <button
                      onClick={() =>
                        setEditor({ title: "", kind: "简历", content: "" })
                      }
                    >
                      添加第一份资料
                      <Plus size={15} />
                    </button>
                  </div>
                )}
              </>
            )}
            {page === "history" && (
              <>
                <div className="page-toolbar">
                  <span>
                    {snapshot.history.length} 条完成记录 ·{" "}
                    {settings.saveHistory ? "记录已开启" : "记录已关闭"}
                  </span>
                  <button
                    className="danger-text"
                    onClick={() => setConfirmClear(true)}
                    disabled={!snapshot.history.length}
                  >
                    <Trash2 size={15} />
                    清空历史
                  </button>
                </div>
                {snapshot.history.map((h) => (
                  <article className="panel history-item" key={h.id}>
                    <div>
                      <span className="tag">{h.type}</span>
                      <small>
                        {new Date(h.createdAt).toLocaleString("zh-CN")}
                      </small>
                    </div>
                    <h3>{h.question}</h3>
                    <p>{h.answer.slice(0, 180)}</p>
                    <button
                      onClick={() => {
                        changeQuestion(h.question);
                        setAnswer(h.answer);
                        setCitations([]);
                        setAnalysis(undefined);
                        setPage("workspace");
                      }}
                    >
                      查看与继续
                      <ArrowRight size={14} />
                    </button>
                  </article>
                ))}
                {!snapshot.history.length && (
                  <div className="panel empty-page">
                    <span className="empty-page-icon" aria-hidden="true">
                      <History size={26} />
                    </span>
                    <h2>暂无历史记录</h2>
                    <p>
                      {settings.saveHistory
                        ? "回答完成后会保存到这里。"
                        : "可在「数据与历史」中开启问答历史。"}
                    </p>
                    {!settings.saveHistory && (
                      <button onClick={() => showSettings("data")}>
                        打开历史设置
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            {page === "settings" && (
              <div className="settings-stack">
                <nav className="settings-nav" aria-label="设置分类">
                  {settingsSections.map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      aria-current={settingsSection === id ? "true" : undefined}
                      aria-controls={"settings-" + id}
                      onClick={() => setSettingsSection(id)}
                    >
                      <Icon size={15} />
                      {label}
                    </button>
                  ))}
                </nav>
                <div
                  id="settings-connection"
                  hidden={settingsSection !== "connection"}
                >
                  <ConnectionPanel
                    snapshot={snapshot}
                    refresh={refresh}
                    onError={setError}
                    patch={patch}
                  />
                </div>
                <div id="settings-appearance" hidden={settingsSection !== "appearance"}>
                  <AppearancePanel
                    settings={settings}
                    onChange={(appearance) => void run(() => patch(appearance))}
                  />
                </div>
                <div id="settings-speech" hidden={settingsSection !== "speech"}>
                  <section className="panel settings-panel">
                    <div className="section-title">
                      <Mic size={18} />
                      <h2>本地语音转录</h2>
                      <span className="tag">faster-whisper / CPU int8</span>
                    </div>
                    <p className="muted">
                      原始音频留在本机，临时 WAV
                      在转录后删除。不使用云端转录，不自动下载模型。
                    </p>
                    <label>
                      Python 解释器
                      <div className="path-row">
                        <code>
                          {settings.pythonPath ||
                            "未选择（需安装 faster-whisper）"}
                        </code>
                        <button
                          aria-label="选择 python.exe"
                          onClick={() =>
                            void run(async () => {
                              const s = await api<Settings>("choose-python");
                              setSnapshot({ ...snapshot, settings: s });
                            })
                          }
                        >
                          选择 python.exe
                        </button>
                      </div>
                    </label>
                    <label>
                      本地模型目录
                      <div className="path-row">
                        <code>
                          {settings.modelPath || "未选择（需包含 model.bin）"}
                        </code>
                        <button
                          aria-label="选择模型"
                          onClick={() =>
                            void run(async () => {
                              const s = await api<Settings>("choose-model");
                              setSnapshot({ ...snapshot, settings: s });
                            })
                          }
                        >
                          选择模型
                        </button>
                      </div>
                    </label>
                    <label>
                      麦克风设备
                      <div className="field-row">
                        <select
                          value={device}
                          onChange={(e) => setDevice(e.target.value)}
                          aria-label="麦克风设备"
                        >
                          <option value="">系统默认输入</option>
                          {devices.map((d, i) => (
                            <option value={d.deviceId} key={d.deviceId}>
                              {d.label || `输入设备 ${i + 1}`}
                            </option>
                          ))}
                        </select>
                        <button onClick={() => void run(enumerateDevices)}>
                          刷新设备
                        </button>
                        <button
                          onClick={() =>
                            void run(async () => {
                              await api("speech-start");
                              setNotice("本地转录模型已成功加载");
                              await api("speech-stop");
                            })
                          }
                        >
                          检查转录环境
                        </button>
                      </div>
                    </label>
                    <p className="muted">
                      初始化方法见项目 README：运行 native/setup-speech.ps1
                      后选择生成的 Python 与模型目录。
                    </p>
                  </section>
                </div>
                <div
                  id="settings-window"
                  className="settings-group"
                  hidden={settingsSection !== "window"}
                >
                  <section className="panel settings-panel">
                    <div className="section-title">
                      <Layers size={18} />
                      <h2>近透明悬浮</h2>
                    </div>
                    <p className="muted">
                      保留回答文字，让下方软件内容透过背景。背景不透明度可设为
                      0%–50%，默认 4%；黑白文字可切换。
                    </p>
                    <div className="button-row">
                      <button
                        className="primary"
                        onClick={() => void run(() => patch({ overlay: true }))}
                      >
                        进入近透明模式
                      </button>
                      <span className="muted">
                        Ctrl+Shift+O 切换 · Ctrl+Shift+I 鼠标穿透
                      </span>
                    </div>
                    <label>
                      悬浮背景不透明度 ·{" "}
                      {Math.round(settings.overlayBackground * 100)}%
                      <input
                        aria-label="悬浮背景不透明度"
                        type="range"
                        min="0"
                        max="0.5"
                        step="0.01"
                        value={settings.overlayBackground}
                        onChange={(e) =>
                          void run(() =>
                            patch({
                              overlayBackground: Number(e.target.value),
                            }),
                          )
                        }
                      />
                    </label>
                    <label>
                      悬浮文字配色
                      <select
                        aria-label="悬浮文字配色"
                        value={settings.overlayText}
                        onChange={(e) =>
                          void run(() =>
                            patch({
                              overlayText: e.target.value as "light" | "dark",
                            }),
                          )
                        }
                      >
                        <option value="dark">深色文字（适合浅色软件）</option>
                        <option value="light">浅色文字（适合深色软件）</option>
                      </select>
                    </label>
                    <p className="muted">
                      {snapshot.overlayShortcutsRegistered
                        ? "恢复快捷键已注册。鼠标穿透开启时，点击会交给下方软件。"
                        : "快捷键被占用，鼠标穿透已锁定，请关闭占用程序后重启。"}
                    </p>
                  </section>
                  <section className="panel settings-panel">
                    <div className="section-title">
                      <Settings2 size={18} />
                      <h2>窗口与隐私</h2>
                    </div>
                    <label className="switch-row">
                      <div>
                        <b>启动时仅在后台运行</b>
                        <p>
                          下次打开时不显示窗口。仅启动程序，不会自动开启录音、截图或
                          API 请求。
                        </p>
                      </div>
                      <input
                        aria-label="启动时仅在后台运行"
                        type="checkbox"
                        checked={settings.startInBackground}
                        onChange={(e) =>
                          void run(() =>
                            patch({ startInBackground: e.target.checked }),
                          )
                        }
                      />
                    </label>
                    <label className="switch-row">
                      <div>
                        <b>显示任务栏图标</b>
                        <p>关闭后，打开管理界面时也不显示应用的任务栏按钮。</p>
                      </div>
                      <input
                        aria-label="显示任务栏图标"
                        type="checkbox"
                        checked={settings.showTaskbarIcon}
                        onChange={(e) =>
                          void run(() =>
                            patch({ showTaskbarIcon: e.target.checked }),
                          )
                        }
                      />
                    </label>
                    <label className="switch-row">
                      <div>
                        <b>显示托盘图标</b>
                        <p>
                          关闭前必须成功注册恢复和退出快捷键。程序仍作为正常系统进程运行。
                        </p>
                      </div>
                      <input
                        aria-label="显示托盘图标"
                        type="checkbox"
                        checked={settings.showTrayIcon}
                        onChange={(e) =>
                          void run(() =>
                            patch({ showTrayIcon: e.target.checked }),
                          )
                        }
                      />
                    </label>
                    <p className="muted" role="status">
                      {snapshot.desktop.visibilityFallback ||
                        `显示/隐藏：${settings.shortcut}；退出后台程序：Ctrl+Shift+Q${snapshot.desktop.exitShortcutRegistered ? "（已注册）" : "（被占用，请保留托盘）"}。`}
                    </p>
                    <div className="button-row">
                      <button
                        onClick={() =>
                          void run(async () => {
                            await patch({
                              startInBackground: true,
                              showTaskbarIcon: false,
                              showTrayIcon: false,
                              closeToTray: true,
                            });
                            await api("window", "background");
                          })
                        }
                      >
                        启用无图标后台启动
                      </button>
                      <button type="button" title={quitHint} onClick={quitAssistant}>
                        完全退出助手
                      </button>
                    </div>
                    <label className="switch-row">
                      <div>
                        <b>从屏幕捕获中排除此窗口</b>
                        <p>
                          让支持此功能的共享或录屏程序排除本窗口。使用前检查共享预览；不保证所有软件和捕获方式有效。
                        </p>
                      </div>
                      <input
                        aria-label="从屏幕捕获中排除此窗口"
                        type="checkbox"
                        checked={settings.captureProtection}
                        disabled={!snapshot.desktop.captureProtectionSupported}
                        onChange={(e) =>
                          void run(() =>
                            patch({ captureProtection: e.target.checked }),
                          )
                        }
                      />
                    </label>
                    <p className="muted" role="status">
                      {snapshot.desktop.captureProtectionApplied
                        ? "系统已应用窗口捕获排除，请以实际共享预览为准。"
                        : "窗口捕获排除未启用，屏幕共享可能包含本窗口。"}
                    </p>
                    <label className="switch-row">
                      <div>
                        <b>关闭窗口时继续后台运行</b>
                        <p>
                          隐藏界面后，已启动的采集和问答会继续。进入要求保持前台的考试前，请完全退出助手。
                        </p>
                      </div>
                      <input
                        aria-label="关闭窗口时继续后台运行"
                        type="checkbox"
                        checked={settings.closeToTray}
                        disabled={
                          !snapshot.desktop.trayAvailable &&
                          !snapshot.shortcutRegistered
                        }
                        onChange={(e) =>
                          void run(() =>
                            patch({ closeToTray: e.target.checked }),
                          )
                        }
                      />
                    </label>
                    <div className="button-row">
                      <button
                        onClick={() =>
                          void run(() => api("window", "background"))
                        }
                      >
                        后台运行（隐藏窗口）
                      </button>
                      <span className="muted">
                        {snapshot.desktop.trayAvailable
                          ? "托盘入口可用"
                          : "托盘入口不可用，请使用恢复快捷键"}
                      </span>
                    </div>
                    <label>
                      窗口不透明度 · {Math.round(settings.opacity * 100)}%
                      <input
                        aria-label="窗口不透明度"
                        type="range"
                        min="0.35"
                        max="1"
                        step="0.05"
                        value={settings.opacity}
                        onChange={(e) =>
                          void run(() =>
                            patch({ opacity: Number(e.target.value) }),
                          )
                        }
                      />
                    </label>
                    <label>
                      显示 / 隐藏快捷键
                      <div className="field-row">
                        <input
                          aria-label="快捷键"
                          placeholder={settings.shortcut}
                          value={shortcut}
                          onChange={(e) => setShortcut(e.target.value)}
                        />
                        <button
                          onClick={() =>
                            void run(async () => {
                              await patch({
                                shortcut: shortcut || settings.shortcut,
                              });
                              setNotice("全局快捷键已注册");
                            })
                          }
                        >
                          应用快捷键
                        </button>
                      </div>
                      <small className="muted">
                        {snapshot.shortcutRegistered
                          ? "注册成功"
                          : "注册失败，请更换组合"}{" "}
                        · Electron 格式，例如 CommandOrControl+Shift+Space
                      </small>
                    </label>
                  </section>
                </div>
                <div id="settings-data" hidden={settingsSection !== "data"}>
                  <section className="panel settings-panel">
                    <div className="section-title">
                      <ShieldCheck size={18} />
                      <h2>数据与历史</h2>
                    </div>
                    <label className="switch-row">
                      <div>
                        <b>保留问答历史</b>
                        <p>仅保留成功完成的文字问答；关闭后不再保存新记录。</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings.saveHistory}
                        onChange={(e) =>
                          void run(() =>
                            patch({ saveHistory: e.target.checked }),
                          )
                        }
                      />
                    </label>
                    <div className="data-location">
                      <span>本地数据目录</span>
                      <code>{snapshot.dataPath}</code>
                      <button onClick={() => void api("open-data")}>
                        打开文件夹
                        <ArrowRight size={13} />
                      </button>
                    </div>
                    <button
                      className="danger-text"
                      onClick={() =>
                        void run(async () => {
                          if (await api<boolean>("delete-all")) {
                            await stopAll();
                            setQuestion("");
                            setAnswer("");
                            setAnalysis(undefined);
                            setTranscripts([]);
                            await refresh();
                            setNotice("本地资料、历史、设置与密钥已删除");
                          }
                        })
                      }
                    >
                      <Trash2 size={15} />
                      删除全部本地数据
                    </button>
                  </section>
                  <div className="privacy-note">
                    <ShieldCheck size={17} />
                    <p>
                      本地 OCR 使用 Windows
                      内置引擎。仅捕获你选择的屏幕或窗口；暂停与停止会释放音频设备。共享前请预览确认窗口排除是否生效，独占全屏与安全桌面受系统限制。后台运行仍是正常可见的系统进程。使用范围：面试准备、练习及明确允许
                      AI 的测评。
                    </p>
                  </div>
                </div>
              </div>
            )}
          </main>
          {notice && (
            <div className="toast" role="status">
              <Check size={16} aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}
          <footer className="task-footer" aria-label="任务状态与控制">
            <div className="status-strip">
              <span>
                <i className={audioActive ? "live" : ""} aria-hidden="true" />
                <b>音频：</b>
                {audioState}
              </span>
              <span>
                <i
                  className={screenActive && !paused ? "live" : ""}
                  aria-hidden="true"
                />
                <b>屏幕：</b>
                {paused && screenActive ? "已暂停" : screenState}
              </span>
              <span role="status">
                <i className={busy ? "live" : ""} aria-hidden="true" />
                <b>回答：</b>
                {requestState}
              </span>
            </div>
            <div className="task-actions">
              <button
                disabled={!busy}
                onClick={() =>
                  void run(async () => {
                    requestId.current = "";
                    await api("cancel");
                    setBusy(false);
                    setRequestState("已取消");
                  })
                }
              >
                取消回答
              </button>
              <button disabled={stopping} onClick={() => void run(togglePause)}>
                {paused ? <Play size={14} /> : <Pause size={14} />}{" "}
                {paused ? "恢复任务" : "暂停任务"}
              </button>
              <button className="stop" disabled={stopping} onClick={() => void run(stopAll)}>
                <Square size={13} />
                全部停止
              </button>
            </div>
          </footer>
        </div>
      </div>
      {sourceModal && (
        <Dialog
          className="sources-modal"
          label="选择捕获来源"
          onDismiss={dismissSources}
        >
          <div className="modal-heading">
            <div>
              <h2>
                {sourceModal === "audio"
                  ? "选择系统音频来源"
                  : sourceModal === "caption" ? "选择字幕来源" : "选择屏幕或窗口"}
              </h2>
              <p>
                {sourceModal === "audio"
                  ? "采集 Windows 播放的声音。在腾讯会议中选择电脑音频，并让会议扬声器与 Windows 默认播放设备一致。"
                  : sourceModal === "caption"
                  ? "Windows 实时字幕可在助手内显示。腾讯会议字幕可读取原文或框选画面。"
                  : "选择显示题目的会议窗口或屏幕。窗口抓取失败时会打开整屏预览。框选题干、全部选项和配图，避开计时器。"}
              </p>
            </div>
            <button title="关闭" onClick={dismissSources}>
              <X size={18} />
            </button>
          </div>
          {sourceModal === "caption" && (
            <div className="source-actions" role="group" aria-label="读取字幕原文">
              <button disabled={sourceSelecting} onClick={() => void run(() => chooseNativeCaption("tencent"))}>
                {nativeCaptionLabels.tencent}
              </button>
              <button disabled={sourceSelecting} onClick={() => void run(() => chooseNativeCaption("windows"))}>
                {nativeCaptionLabels.windows}
              </button>
            </div>
          )}
          {sourceSelecting && <p role="status">正在读取所选来源…</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="sources-grid">
            {sources
              .filter(
                (s) => sourceModal === "ocr" || s.id.startsWith("screen:"),
              )
              .map((s) => (
                <button
                  key={s.id}
                  disabled={sourceSelecting}
                  onClick={() => void run(() => chooseSource(s))}
                >
                  {s.thumbnail.length > 100 ? (
                    <img src={s.thumbnail} alt="捕获来源预览" />
                  ) : (
                    <span className="muted">
                      窗口预览不可用，建议改选所在屏幕
                    </span>
                  )}
                  <span>{s.name}</span>
                </button>
              ))}
          </div>
          <p className="muted">选择前请确认画面中没有无关敏感信息。</p>
        </Dialog>
      )}
      {questionImage ? (
        <CropModal
          key="file"
          frame={questionImage}
          analyzeDisabled={paused || stopping || screenBusy || busy}
          generateDisabled={!modelReady}
          onClose={() => setQuestionImage(undefined)}
          onAnalyze={(value) => applyQuestionImage(value, false)}
          onGenerateAnswer={(value) => applyQuestionImage(value, true)}
        />
      ) : frame && source && !sourceModal && (
        <CropModal
          key={source.id}
          frame={frame}
          crop={crop}
          requiresSelection={frame.requiresSelection}
          captions={captionMode?.kind === "region"}
          analyzeDisabled={paused || stopping || screenBusy}
          onClose={dismissCaptureFrame}
          onApply={captionMode ? undefined : applyCaptureSelection}
          onAnalyze={(value) => applyCaptureSelection(value, frame)}
        />
      )}
      {editor && (
        <Dialog
          className="editor-modal"
          label="编辑个人资料"
          onDismiss={() => setEditor(undefined)}
        >
          <div className="modal-heading">
            <h2>{editor.id ? "编辑资料" : "添加个人资料"}</h2>
            <button title="关闭" onClick={() => setEditor(undefined)}>
              <X size={18} />
            </button>
          </div>
          <label>
            资料标题
            <input
              aria-label="资料标题"
              value={editor.title || ""}
              onChange={(e) =>
                setEditor({ ...editor, title: e.target.value })
              }
            />
          </label>
          <label>
            资料类别
            <select
              value={editor.kind || "技术笔记"}
              onChange={(e) => setEditor({ ...editor, kind: e.target.value })}
            >
              {[
                "简历",
                "项目经历",
                "岗位 JD",
                "技术笔记",
                "准备答案",
                "简历 / 导入资料",
              ].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            内容
            <textarea
              aria-label="资料内容"
              placeholder="写下真实职责、技术方案、成果与可核对的事实…"
              value={editor.content || ""}
              onChange={(e) =>
                setEditor({
                  ...editor,
                  content: e.target.value,
                  profile: refreshProfile(e.target.value, editor.profile),
                })
              }
            />
          </label>
          <ProfileEditor
            content={editor.content || ""}
            profile={editor.profile}
            onChange={(profile) => setEditor({ ...editor, profile })}
          />
          <footer>
            {editor.id && (
              <button
                className="danger-text"
                onClick={() =>
                  void run(async () => {
                    await api("material-delete", editor.id);
                    setEditor(undefined);
                    await refresh();
                  })
                }
              >
                <Trash2 size={15} />
                删除资料
              </button>
            )}
            <button className="primary" onClick={() => void run(saveEditor)}>
              保存到本机
              <Check size={15} />
            </button>
          </footer>
        </Dialog>
      )}
      {confirmClear && (
        <Dialog
          className="small-modal"
          label="确认清空历史"
          onDismiss={() => setConfirmClear(false)}
        >
          <h2>清空所有问答历史？</h2>
          <p>本地缓存也会清除。资料库不受影响。</p>
          <div className="button-row">
            <button onClick={() => setConfirmClear(false)}>取消</button>
            <button
              className="danger-text"
              onClick={() =>
                void run(async () => {
                  await api("history-clear");
                  setConfirmClear(false);
                  await refresh();
                  setNotice("历史与问答缓存已清空");
                })
              }
            >
              确认清空
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
function CropModal({
  frame,
  crop,
  requiresSelection = false,
  captions = false,
  analyzeDisabled,
  generateDisabled,
  onApply,
  onAnalyze,
  onGenerateAnswer,
  onClose,
}: {
  frame: Capture;
  crop?: Crop;
  requiresSelection?: boolean;
  captions?: boolean;
  analyzeDisabled: boolean;
  generateDisabled?: boolean;
  onApply?: (crop?: Crop) => void;
  onAnalyze: (crop?: Crop) => void;
  onGenerateAnswer?: (crop?: Crop) => void;
  onClose: () => void;
}) {
  const [rect, setRect] = useState<Crop | undefined>(crop);
  const mustSelect = requiresSelection || captions;
  const selectionTooSmall = !!rect && (rect.width < 5 || rect.height < 5);
  const start = useRef<{ x: number; y: number } | undefined>(undefined);
  const surface = useRef<HTMLDivElement>(null);
  const point = (e: React.PointerEvent) => {
    const b = surface.current!.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(frame.width, ((e.clientX - b.left) / b.width) * frame.width),
      ),
      y: Math.max(
        0,
        Math.min(frame.height, ((e.clientY - b.top) / b.height) * frame.height),
      ),
    };
  };
  return (
    <Dialog className="crop-modal" label={captions ? "设置字幕区域" : "设置题目区域"} onDismiss={onClose}>
      <div className="modal-heading">
        <div>
          <h2>{captions ? "框选会议字幕" : "框选题目区域"}</h2>
          <p>{captions
            ? "框住字幕文字出现的位置，避开会议工具栏。收录期间保持字幕位置不变。"
            : requiresSelection
            ? "窗口抓取失败，已切换到整屏预览。请拖动框选题目。"
            : onGenerateAnswer
            ? generateDisabled
              ? "框住题干和选项。连接模型后可直接生成回答。"
              : "框住题干和选项。生成回答时会向当前模型发送识别出的文字。"
            : "拖动框住题干、选项和配图，再点「识别并分析」。"}</p>
        </div>
        <button title="关闭" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div
        ref={surface}
        className="crop-surface"
        style={{ width: `${55 * frame.width / frame.height}vh` }}
        onPointerDown={(e) => {
          start.current = point(e);
          surface.current!.setPointerCapture(e.pointerId);
          setRect(undefined);
        }}
        onPointerMove={(e) => {
          if (!start.current) return;
          const p = point(e),
            s = start.current;
          setRect({
            x: Math.min(s.x, p.x),
            y: Math.min(s.y, p.y),
            width: Math.abs(s.x - p.x),
            height: Math.abs(s.y - p.y),
          });
        }}
        onPointerUp={() => {
          start.current = undefined;
        }}
      >
        <img src={frame.image} alt={captions ? "字幕所在屏幕的预览" : "题目截图"} draggable={false} />
        {rect && (
          <div
            className="crop-rect"
            style={{
              left: `${(rect.x / frame.width) * 100}%`,
              top: `${(rect.y / frame.height) * 100}%`,
              width: `${(rect.width / frame.width) * 100}%`,
              height: `${(rect.height / frame.height) * 100}%`,
            }}
          />
        )}
      </div>
      <footer>
        <span className="muted">
          {rect
            ? `${Math.round(rect.width)} × ${Math.round(rect.height)} 像素`
            : mustSelect ? "等待框选" : "尚未框选 · 将识别完整画面"}
        </span>
        <div className="button-row">
          {onApply && (
            <>
              {!mustSelect && <button onClick={() => onApply()}>使用完整画面</button>}
              <button disabled={!rect || selectionTooSmall} onClick={() => onApply(rect)}>
                使用选区
                <Check size={15} />
              </button>
            </>
          )}
          <button
            className={!onGenerateAnswer || generateDisabled ? "primary" : undefined}
            disabled={analyzeDisabled || selectionTooSmall || (mustSelect && !rect)}
            onClick={() => onAnalyze(rect)}
          >
            <ScanLine size={15} aria-hidden="true" />
            {captions ? "开始收录字幕" : "识别并分析"}
          </button>
          {onGenerateAnswer && (
            <button
              className="primary"
              disabled={analyzeDisabled || generateDisabled || selectionTooSmall}
              onClick={() => onGenerateAnswer(rect)}
            >
              <Sparkles size={15} aria-hidden="true" />
              识别并生成回答
            </button>
          )}
        </div>
      </footer>
    </Dialog>
  );
}
