import type { Profile } from "./profile";
import type { Accent, Theme } from "./appearance";
export type Mode = "interview" | "practice";
export type Page = "workspace" | "library" | "history" | "settings";
export type AnswerStyle =
  "仅答案" | "短答" | "标准" | "详细" | "技术解释" | "口语回答" | "答案加解析";
export interface Settings {
  theme: Theme;
  accent: Accent;
  mode: Mode;
  opacity: number;
  alwaysOnTop: boolean;
  compact: boolean;
  shortcut: string;
  saveHistory: boolean;
  answerStyle: AnswerStyle;
  pythonPath: string;
  modelPath: string;
  autoDetect: boolean;
  cloudEnabled: boolean;
  answerBackend: "api" | "codex";
  gptSearchFast: boolean;
  model: string;
  overlay: boolean;
  overlayBackground: number;
  overlayText: "light" | "dark";
  clickThrough: boolean;
  apiBaseUrl: string;
  apiProtocol: "auto" | "responses" | "chat";
  visionEnabled: boolean;
  captureProtection: boolean;
  closeToTray: boolean;
  startInBackground: boolean;
  showTaskbarIcon: boolean;
  showTrayIcon: boolean;
}
export interface Material {
  id: string;
  title: string;
  kind: string;
  content: string;
  updatedAt: string;
  profile?: Profile;
}
export interface HistoryItem {
  id: string;
  question: string;
  prompt: string;
  answer: string;
  mode: Mode;
  createdAt: string;
  type: string;
}
export interface Evidence {
  id: string;
  title: string;
  excerpt: string;
  score: number;
}
export interface Analysis {
  question: string;
  type: string;
  options: string[];
  warnings: string[];
  evidence: Evidence[];
  prompt: string;
  duplicate: boolean;
}
export interface Citation {
  url: string;
  title: string;
  end: number;
}
export interface Source {
  id: string;
  name: string;
  thumbnail: string;
  displayId: string;
}
export interface Capture {
  image: string;
  width: number;
  height: number;
}
export interface ScreenCaptureFallback {
  fallback: { source: Source; frame: Capture };
}
export type CaptureResult<T> = T | ScreenCaptureFallback;
export type NativeCaptionApp = "tencent" | "windows";
export type NativeCaptionRead =
  | { status: "ready"; windowHandle: string; text: string }
  | { status: "window-missing" | "multiple-windows" | "text-unavailable" | "cannot-hide" };
export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Snapshot {
  settings: Settings;
  materials: Material[];
  history: HistoryItem[];
  dataPath: string;
  version: string;
  shortcutRegistered: boolean;
  overlayShortcutsRegistered: boolean;
  auth: { hasKey: boolean; encrypted: boolean };
  desktop: {
    trayAvailable: boolean;
    captureProtectionSupported: boolean;
    captureProtectionApplied: boolean;
    visible: boolean;
    exitShortcutRegistered: boolean;
    visibilityFallback: string;
    windowWasShown: boolean;
  };
}
export interface StreamEvent {
  id: string;
  type: "delta" | "queued" | "started" | "searching";
  text?: string;
}
export interface SpeechRequest {
  audio: string;
  utteranceId: string;
  revision: number;
  final: boolean;
}
export interface SpeechResult {
  text: string;
  utteranceId: string;
  revision: number;
  final: boolean;
  skipped?: boolean;
}
export interface Result<T> {
  ok: boolean;
  value?: T;
  error?: string;
}
export interface DesktopAPI {
  call<T>(method: string, data?: unknown): Promise<T>;
  onControl(callback: (command: string) => void): () => void;
  onStream(callback: (event: StreamEvent) => void): () => void;
}
declare global {
  interface Window {
    copilot: DesktopAPI;
  }
}
