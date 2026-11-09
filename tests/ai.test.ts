import { describe, it, expect, vi } from "vitest";
import { ApiError, RequestQueue, streamResponse, redact, isConfigurationError } from "../electron/ai";
import { GPT_SEARCH_MODEL, OPENAI_API_URL } from "../shared/connection";
const response = (events: unknown[], chunk = 7) => {
  const bytes = new TextEncoder().encode(
    events.map((e) => "data: " + JSON.stringify(e) + "\r\n\r\n").join(""),
  );
  let i = 0;
  return new Response(
    new ReadableStream({
      pull(c) {
        if (i >= bytes.length) {
          c.close();
          return;
        }
        c.enqueue(bytes.slice(i, i + chunk));
        i += chunk;
      },
    }),
  );
};
const options = {
  key: "sk-test-secret",
  model: "text-test",
  prompt: "为什么",
  signal: new AbortController().signal,
  onDelta: vi.fn(),
};
describe("API 流与请求队列（模拟接口，不消耗真实额度）", () => {
  it("GPT 搜索快答要求搜索，使用低推理参数并保留安全的来源引用", async () => {
    const answer = "🧪这是结果。";
    const onCitations = vi.fn();
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe(`${OPENAI_API_URL}/responses`);
      const body = JSON.parse(String(init?.body));
      expect(body).toMatchObject({
        stream: true, store: false, reasoning: { effort: "low" }, text: { verbosity: "low" },
        tool_choice: "required", tools: [{ type: "web_search", search_context_size: "low" }],
        input: [{ role: "user", content: "为什么" }],
      });
      return response([
        { type: "response.output_text.delta", delta: answer },
        { type: "response.completed", response: { output: [
          { type: "web_search_call", status: "completed" },
          { type: "message", content: [{ type: "output_text", text: answer, annotations: [
            { type: "url_citation", url: "https://developers.openai.com/api/docs/", title: "OpenAI Docs", end_index: 6 },
            { type: "url_citation", url: "file:///private.txt", end_index: 6 },
          ] }] },
        ] } },
      ], 1);
    });
    expect(await streamResponse({ ...options, model: GPT_SEARCH_MODEL, gptSearchFast: true, fetcher, onCitations,
      context: [{ role: "user", content: "历史上下文" }] })).toBe(answer);
    expect(onCitations).toHaveBeenCalledWith([{ url: "https://developers.openai.com/api/docs/", title: "OpenAI Docs", end: answer.length }]);
  });
  it("禁止向其他服务发送 GPT 搜索配置，也拒绝只有答案而无搜索记录的响应", async () => {
    const fetcher = vi.fn(async () => response([
      { type: "response.output_text.delta", delta: "模拟答案" },
      { type: "response.completed", response: { output: [] } },
    ]));
    const settings = { ...options, model: GPT_SEARCH_MODEL, gptSearchFast: true, fetcher };
    await expect(streamResponse({ ...settings, baseUrl: "https://other.example/v1" })).rejects.toThrow("OpenAI 官方");
    expect(fetcher).not.toHaveBeenCalled();
    await expect(streamResponse(settings)).rejects.toThrow("未返回已完成的网页搜索记录");
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("处理任意分块与 UTF8；请求明确关闭存储并启用流式", async () => {
    const fetcher = vi.fn(async (_url: unknown, init: any) => {
      const body = JSON.parse(init.body);
      expect(body.store).toBe(false);
      expect(body.stream).toBe(true);
      expect(body.input[0].content).toBe("为什么");
      return response([
        { type: "response.output_text.delta", delta: "你好，世界" },
        { type: "response.completed" },
      ]);
    });
    expect(await streamResponse({ ...options, fetcher })).toBe("你好，世界");
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("缺终结事件不算成功", async () => {
    await expect(
      streamResponse({
        ...options,
        fetcher: async () =>
          response([{ type: "response.output_text.delta", delta: "部分" }]),
      }),
    ).rejects.toThrow("未收到 response.completed");
  });
  it("流中额度错误直接终止，不重试", async () => {
    const fetcher = vi.fn(async () =>
      response([
        {
          type: "response.failed",
          response: {
            error: { code: "insufficient_quota", message: "额度不足" },
          },
        },
      ]),
    );
    await expect(streamResponse({ ...options, fetcher })).rejects.toThrow(
      "insufficient_quota",
    );
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("HTTP 错误保留状态、错误码和请求 ID，隐藏 key", async () => {
    try {
      await streamResponse({
        ...options,
        fetcher: async () =>
          new Response(
            JSON.stringify({
              error: {
                code: "invalid_api_key",
                message: "invalid sk-test-secret",
              },
            }),
            { status: 401, headers: { "x-request-id": "req-123" } },
          ),
      });
      throw new Error("expected");
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).status).toBe(401);
      expect((e as Error).message).toContain("req-123");
      expect((e as Error).message).not.toContain("sk-test-secret");
    }
  });
  it("串行排队、阻止重复、取消等待任务", async () => {
    const queue = new RequestQueue();
    let finish!: (value: string) => void;
    const calls: string[] = [];
    const first = queue.enqueue("a", async () => {
      calls.push("a");
      return new Promise<string>((r) => {
        finish = r;
      });
    });
    await Promise.resolve();
    await Promise.resolve();
    const duplicate = queue.enqueue("a", async () => ""),
      second = queue.enqueue("b", async () => {
        calls.push("b");
        return "b";
      });
    await expect(duplicate).rejects.toThrow("相同问题");
    queue.cancel();
    finish("done");
    await first;
    await expect(second).rejects.toThrow("取消");
    expect(calls).toEqual(["a"]);
  });
  it("隐藏其他形态的 API key", () =>
    expect(redact("bad sk-proj-abcd_123")).not.toContain("sk-proj"));
  it("模型列表可读但实际服务不匹配时给操作提示，数值错误码也能停用自动请求", async () => {
    const fetcher=vi.fn(async()=>new Response(JSON.stringify({error:{code:401006,message:"service does not match"}}),{status:400}));
    try { await streamResponse({...options,fetcher}); throw new Error("expected error"); }
    catch(error) { expect(isConfigurationError(error)).toBe(true); expect((error as Error).message).toContain("列表可读取不代表"); }
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("兼容自定义服务的 Chat Completions SSE，不强行发送 Responses 参数", async () => {
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("https://gateway.example/v1/chat/completions");
      expect(init?.redirect).toBe("error");
      const body = JSON.parse(String(init?.body));
      expect(body.messages[0].role).toBe("system");
      expect(body.input).toBeUndefined();
      return response([
        { choices: [{ delta: { content: "兼容回答" }, finish_reason: null }] },
        { choices: [{ delta: {}, finish_reason: "stop" }] },
      ]);
    });
    expect(
      await streamResponse({
        ...options,
        baseUrl: "https://gateway.example/v1",
        protocol: "chat",
        fetcher,
      }),
    ).toBe("兼容回答");
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
