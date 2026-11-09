import { useEffect, useRef, useState } from "react";
import { ArrowRight, KeyRound, Trash2 } from "lucide-react";
import { OPENAI_API_URL } from "../shared/connection";
import type { Settings, Snapshot } from "../shared/types";
export function ConnectionPanel({
  snapshot,
  refresh,
  onError,
  patch,
}: {
  snapshot: Snapshot;
  refresh: () => Promise<Snapshot>;
  onError: (text: string) => void;
  patch: (settings: Partial<Settings>) => Promise<void>;
}) {
  const [url, setUrl] = useState(snapshot.settings.apiBaseUrl);
  const [key, setKey] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [connecting, setConnecting] = useState(false);
  const [message, setMessage] = useState("");
  const [probing, setProbing] = useState(false);
  const [probeMessage, setProbeMessage] = useState("");
  const identity = `${snapshot.settings.apiBaseUrl}|${snapshot.settings.model}|${snapshot.settings.apiProtocol}`;
  const identityRef = useRef(identity);
  identityRef.current = identity;
  useEffect(() => setProbeMessage(""), [identity]);
  const api = <T,>(name: string, data?: unknown) =>
    window.copilot.call<T>(name, data);
  useEffect(
    () => setUrl(snapshot.settings.apiBaseUrl),
    [snapshot.settings.apiBaseUrl],
  );
  async function connect() {
    setConnecting(true);
    setMessage("");
    onError("");
    try {
      const result = await api<{
        models: string[];
        model: string;
        warning: string;
      }>("connection-save", { baseUrl: url, key });
      setKey("");
      setModels(result.models);
      setMessage(
        result.warning ||
          `已连接模型列表，读取到 ${result.models.length} 个模型标识，当前选择 ${result.model}。尚未验证真实问答；列表可读取不代表账号已开通该模型。`,
      );
      await refresh();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setConnecting(false);
    }
  }
  async function connectGpt() {
    setConnecting(true);
    setMessage("");
    setProbeMessage("");
    onError("");
    try {
      const result = await api<{ model: string; elapsedMs: number }>(
        "connection-gpt-fast",
        { key },
      );
      setKey("");
      setModels([result.model]);
      await refresh();
      setMessage(
        `GPT 搜索快答已启用。模型 ${result.model}，固定问题搜索验证用时 ${(result.elapsedMs / 1000).toFixed(1)} 秒。`,
      );
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setConnecting(false);
    }
  }
  async function switchBackend(codex: boolean) {
    setConnecting(true);
    setMessage("");
    onError("");
    try {
      await api(codex ? "connection-codex" : "connection-use-api");
      await refresh();
      setMessage(codex ? "本机 Codex 登录快答已启用" : "已切换到 API 问答");
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setConnecting(false);
    }
  }
  async function probe(visual = false) {
    const expected = identityRef.current;
    setProbing(true);
    setProbeMessage(
      visual ? "正在使用内置测试图验证看图能力…" : "正在进行一次真实文本调用…",
    );
    onError("");
    try {
      const result = await api<{
        model: string;
        answer: string;
        elapsedMs: number;
        firstTokenMs?: number;
        verified: boolean;
      }>(visual ? "connection-vision-test" : "connection-test");
      if (identityRef.current === expected)
        setProbeMessage(
          `${visual ? (result.verified ? "图片输入验证通过，已启用图片输入" : "图片调用完成但图形校验未通过，图片输入保持关闭") : "当前文本模型调用完成"}：${result.model}；首字 ${((result.firstTokenMs ?? result.elapsedMs) / 1000).toFixed(2)} 秒，总计 ${(result.elapsedMs / 1000).toFixed(2)} 秒；答复：${result.answer.slice(0, 150)}。${visual ? "" : "文字成功不证明图片输入可用。"}`,
        );
    } catch (e) {
      if (identityRef.current === expected)
        setProbeMessage(`当前模型调用失败：${(e as Error).message}`);
    } finally {
      setProbing(false);
      await refresh();
    }
  }
  return (
    <section className="panel settings-panel">
      <div className="section-title">
        <KeyRound size={18} />
        <h2>模型连接</h2>
        <span className="tag amber-text">按服务商规则计费</span>
      </div>
      <div className="connection-field connection-codex">
        <h3>
          本机 Codex
          {snapshot.settings.answerBackend === "codex" ? " · 当前服务" : ""}
        </h3>
        <p className="muted">
          运行 <code>codex login</code> 后连接本机账号，使用该账号的 Codex
          用量进行网页搜索和问答。
        </p>
        <div className="button-row">
          <button
            disabled={connecting || probing}
            onClick={() => void switchBackend(true)}
          >
            连接本机 Codex
          </button>
          {snapshot.settings.answerBackend === "codex" && (
            <button
              disabled={connecting || probing}
              onClick={() => void switchBackend(false)}
            >
              使用 API 问答
            </button>
          )}
          <button onClick={() => void api("open-link", "codex")}>
            Codex 登录指南
          </button>
        </div>
      </div>
      <div className="connection-api-heading">
        <h3>API 问答</h3>
        <p className="muted">
          填写服务地址和对应密钥，再读取可用模型。支持 OpenAI 兼容接口。
        </p>
      </div>
      <div className="connection-field">
        <label htmlFor="api-url">API URL</label>
        <input
          id="api-url"
          aria-label="API URL"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://你的服务地址/v1"
        />
        <small className="muted">
          可填写兼容服务地址或完整 chat/completions / responses
          地址，本机服务支持 HTTP。
        </small>
      </div>
      <div className="connection-field">
        <label htmlFor="api-secret">
          API Key · {snapshot.auth.hasKey ? "连接密钥已加密保存" : "尚未配置"}
        </label>
        <div className="field-row">
          <input
            id="api-secret"
            type="password"
            autoComplete="off"
            aria-label="API Key"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="填写该 URL 对应的密钥；本机免密服务可留空"
          />
          <button
            className="primary"
            disabled={connecting || probing || !url.trim()}
            onClick={() => void connect()}
          >
            {connecting ? "正在自动识别…" : "保存并连接"}
          </button>
          <button
            title="删除本地连接密钥"
            disabled={!snapshot.auth.hasKey || connecting}
            onClick={() =>
              void api("key-delete")
                .then(() => {
                  setMessage("本地密钥已删除");
                  return refresh();
                })
                .catch((e) => onError(e.message))
            }
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>
      <div className="connection-field connection-search">
        <h3>
          GPT 搜索快答
          {snapshot.settings.gptSearchFast &&
          snapshot.settings.answerBackend !== "codex"
            ? " · 已启用"
            : ""}
        </h3>
        <p className="muted">
          使用上方的 OpenAI
          官方密钥验证网页搜索。通过后启用自动回答和仅答案模式。验证和搜索会消耗
          API 用量。
        </p>
        <div className="button-row">
          <button
            disabled={
              connecting ||
              probing ||
              (!key.trim() &&
                !(
                  snapshot.settings.apiBaseUrl === OPENAI_API_URL &&
                  snapshot.auth.hasKey
                ))
            }
            onClick={() => void connectGpt()}
          >
            {connecting ? "正在连接…" : "连接并验证 GPT 搜索快答"}
          </button>
          {snapshot.settings.gptSearchFast && (
            <button
              disabled={connecting || probing}
              onClick={() =>
                void patch({ gptSearchFast: false })
                  .then(() => setMessage(""))
                  .catch((error) => onError(error.message))
              }
            >
              关闭 GPT 搜索快答
            </button>
          )}
          <button onClick={() => void api("open-link", "keys")}>
            OpenAI API Key 管理
          </button>
        </div>
      </div>
      <div className="connection-field">
        <label htmlFor="api-model">模型</label>
        <div className="field-row">
          <input
            id="api-model"
            list="api-model-list"
            aria-label="文本模型"
            disabled={probing || connecting}
            value={snapshot.settings.model}
            onChange={(e) =>
              void patch({ model: e.target.value }).catch((e) =>
                onError(e.message),
              )
            }
            placeholder="自动识别，或手动填写模型 ID"
          />
          <datalist id="api-model-list">
            {models.map((model) => (
              <option key={model} value={model} />
            ))}
          </datalist>
          <button
            disabled={!snapshot.auth.hasKey || connecting}
            onClick={() =>
              void api<string[]>("models")
                .then((m) => {
                  setModels(m);
                  setMessage(`识别到 ${m.length} 个模型`);
                })
                .catch((e) => onError(e.message))
            }
          >
            刷新模型列表
          </button>
        </div>
      </div>
      {new URL(snapshot.settings.apiBaseUrl).hostname.endsWith(
        "tencentmaas.com",
      ) && (
        <div className="button-row">
          {[
            ["DeepSeek V4.1 Flash 1017", "deepseek-v4.1-flash-1017"],
            ["DeepSeek V4 Pro 0813", "deepseek-v4-pro-0813"],
            ["GLM-5.3 FlashX", "glm-5.3-flashx"],
          ].map(([name, id]) => (
            <button
              key={id}
              disabled={probing || connecting}
              onClick={() =>
                void patch({ model: id }).catch((e) => onError(e.message))
              }
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="button-row">
        <button
          disabled={
            probing ||
            connecting ||
            !snapshot.auth.hasKey ||
            !snapshot.settings.model ||
            !snapshot.settings.cloudEnabled
          }
          onClick={() => void probe()}
        >
          {probing ? "正在验证模型…" : "测试当前模型（少量用量）"}
        </button>
        <button
          disabled={
            probing ||
            connecting ||
            !snapshot.auth.hasKey ||
            !snapshot.settings.model ||
            !snapshot.settings.cloudEnabled
          }
          onClick={() => void probe(true)}
        >
          测试看图能力（图像用量）
        </button>
      </div>
      <p className="muted">
        文字测试只发固定短句；看图测试只发内置图形图，不发送你的屏幕、资料或历史。失败后不自动换模型、不自动重试。
      </p>
      {probeMessage && (
        <p className="connection-message" role="status">
          {probeMessage}
        </p>
      )}
      <div className="connection-field">
        <label htmlFor="api-protocol">接口协议</label>
        <select
          id="api-protocol"
          aria-label="接口协议"
          disabled={connecting || probing}
          value={snapshot.settings.apiProtocol}
          onChange={(e) =>
            void patch({
              apiProtocol: e.target.value as Settings["apiProtocol"],
            }).catch((e) => onError(e.message))
          }
        >
          <option value="auto">
            自动：OpenAI 官方使用 Responses，其余兼容服务使用 Chat Completions
          </option>
          <option value="chat">OpenAI 兼容 Chat Completions</option>
          <option value="responses">Responses</option>
        </select>
      </div>
      {message && (
        <p className="connection-message" role="status">
          {message}
        </p>
      )}
      <h3 className="connection-preferences">问答选项</h3>
      <label className="switch-row">
        <div>
          <b>确认当前模型支持图片输入</b>
          <p>
            默认关闭。可用上方看图测试验证。开启后，在工作台逐次附图或开启本轮自动附图；图像用量按服务商计费。更换模型或服务后自动关闭。
          </p>
        </div>
        <input
          aria-label="确认模型支持图片输入"
          type="checkbox"
          checked={snapshot.settings.visionEnabled}
          disabled={!snapshot.settings.model}
          onChange={(e) =>
            void patch({ visionEnabled: e.target.checked }).catch((e) =>
              onError(e.message),
            )
          }
        />
      </label>
      <label className="switch-row">
        <div>
          <b>允许 API 问答请求</b>
          <p>
            {snapshot.settings.gptSearchFast
              ? "GPT 搜索快答仅发送当前问题与已确认的附图。"
              : "成功识别模型后启用。向所选服务发送问题、相关资料片段和短期上下文。"}
          </p>
        </div>
        <input
          type="checkbox"
          checked={snapshot.settings.cloudEnabled}
          disabled={!snapshot.auth.hasKey}
          onChange={(e) =>
            void patch({ cloudEnabled: e.target.checked }).catch((e) =>
              onError(e.message),
            )
          }
        />
      </label>
      <label className="switch-row">
        <div>
          <b>识别到完整问题时自动回答</b>
          <p>只在你开启语音或连续 OCR 后生效，可能产生持续用量。</p>
        </div>
        <input
          type="checkbox"
          checked={snapshot.settings.autoDetect}
          onChange={(e) =>
            void patch({ autoDetect: e.target.checked }).catch((e) =>
              onError(e.message),
            )
          }
        />
      </label>
      <div className="button-row">
        <button onClick={() => void api("open-link", "docs")}>
          接口协议说明
          <ArrowRight size={13} />
        </button>
        <button onClick={() => void api("open-link", "usage")}>
          OpenAI 官方用量页
          <ArrowRight size={13} />
        </button>
      </div>
    </section>
  );
}
