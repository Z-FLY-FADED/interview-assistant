import type { Settings } from "./types";

export type Protocol = "auto" | "responses" | "chat";
export const OPENAI_API_URL = "https://api.openai.com/v1";
export const GPT_SEARCH_MODEL = "gpt-5.4-mini";

export const canAsk = (settings: Settings) => settings.answerBackend === "codex" || settings.cloudEnabled;
export const canAttachImage = (settings: Settings) => settings.answerBackend === "codex" || settings.visionEnabled;
export const usesSearchFast = (settings: Settings) => settings.answerBackend === "codex" || settings.gptSearchFast;

export function citationUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 4096) return undefined;
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password)
      return url.href;
  } catch { /* invalid URL */ }
  return undefined;
}
export function normalizeBaseUrl(input: string) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error("请输入完整 API URL，例如 https://api.example.com/v1");
  }
  if (url.username || url.password || url.search || url.hash)
    throw new Error("API URL 不应包含账号、密码、查询参数或片段");
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
  )
    throw new Error(
      "远程 API 请使用 HTTPS；本机 localhost / 127.0.0.1 可使用 HTTP",
    );
  url.pathname =
    url.pathname
      .replace(/\/(chat\/completions|responses|models)\/?$/, "")
      .replace(/\/+$/, "") || (url.hostname === "api.openai.com" ? "/v1" : "");
  return url.toString().replace(/\/$/, "");
}
export function resolveProtocol(
  base: string,
  configured: Protocol,
): "responses" | "chat" {
  return configured === "auto"
    ? new URL(base).hostname === "api.openai.com"
      ? "responses"
      : "chat"
    : configured;
}
export function readModels(json: unknown): string[] {
  const data = json as { data?: unknown[]; models?: unknown[] };
  const rows = data.data || data.models;
  if (!Array.isArray(rows))
    throw new Error("服务未返回兼容的模型列表；可手动填写模型 ID");
  return [
    ...new Set(
      rows
        .filter(row => typeof row !== "object" || row === null ||
          !["offline", "disabled", "unavailable", "retired", "deprecated"].includes(String((row as {status?:string}).status || "").toLowerCase()))
        .map((row) =>
          typeof row === "string"
            ? row
            : row && (row as { id?: string; slug?: string; name?: string }).id ||
              row && (
              (row as { slug?: string }).slug ||
              (row as { name?: string }).name),
        )
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  ];
}
export function selectTextModel(models: string[], previous = "") {
  if (models.includes(previous)) return previous;
  return (
    models.find(
      (id) =>
        !/(embedding|embed-|rerank|whisper|transcri|tts|dall-e|image|audio|realtime|video|sora)/i.test(
          id,
        ),
    ) || ""
  );
}
