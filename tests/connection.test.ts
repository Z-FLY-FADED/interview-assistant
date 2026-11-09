import { describe, it, expect } from "vitest";
import {
  normalizeBaseUrl,
  readModels,
  resolveProtocol,
  selectTextModel,
} from "../shared/connection";
describe("兼容模型连接", () => {
  it("接受服务商路径，去除完整端点，保留本机服务", () => {
    expect(
      normalizeBaseUrl("https://example.com/api/v1/chat/completions"),
    ).toBe("https://example.com/api/v1");
    expect(normalizeBaseUrl("https://api.openai.com")).toBe(
      "https://api.openai.com/v1",
    );
    expect(normalizeBaseUrl("https://api.deepseek.com")).toBe(
      "https://api.deepseek.com",
    );
    expect(normalizeBaseUrl("http://127.0.0.1:1234/v1")).toBe(
      "http://127.0.0.1:1234/v1",
    );
  });
  it("拒绝不安全或混入凭证的地址", () => {
    for (const bad of [
      "file:///C:/test",
      "https://u:p@example.com/v1",
      "http://external.com/v1",
      "https://example.com/v1?key=abc",
    ])
      expect(() => normalizeBaseUrl(bad)).toThrow();
  });
  it("识别模型格式与协议，不自动切换计费服务", () => {
    expect(
      readModels({ data: [{ id: "embed-1" }, { id: "chat-text" }] }),
    ).toEqual(["embed-1", "chat-text"]);
    expect(selectTextModel(["embed-1", "chat-text"])).toBe("chat-text");
    expect(resolveProtocol("https://other.example/v1", "auto")).toBe("chat");
    expect(resolveProtocol("https://api.openai.com/v1", "auto")).toBe(
      "responses",
    );
    expect(resolveProtocol("https://other.example/v1", "responses")).toBe(
      "responses",
    );
  });
  it("排除明确下线的模型，容忍空行和没有状态的兼容服务", () => {
    expect(readModels({data:[null,{id:"offline",status:"offline"},{id:"online",status:"online"},{id:"custom"}]})).toEqual(["online","custom"]);
  });
});
