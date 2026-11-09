import { describe, it, expect } from "vitest";
import { validateImageAttachment } from "../electron/image";
import { streamResponse } from "../electron/ai";
const image =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVkAAAAAASUVORK5CYII=";
describe("图片输入权限和协议", () => {
  it("默认拒绝；同时需要模型开关和本次附图同意", () => {
    expect(validateImageAttachment({}, false)).toBeUndefined();
    expect(() =>
      validateImageAttachment({ image, imageConsent: true }, false),
    ).toThrow("未启用");
    expect(() => validateImageAttachment({ image }, true)).toThrow("确认");
    expect(validateImageAttachment({ image, imageConsent: true }, true)).toBe(
      image,
    );
    expect(() =>
      validateImageAttachment(
        { image: "https://example.com/p.png", imageConsent: true },
        true,
      ),
    ).toThrow("PNG");
  });
  for (const protocol of ["chat", "responses"] as const)
    it(`${protocol} 按对应图片格式发送，不保存图片`, async () => {
      let captured: any;
      const fetcher = async (_url: string, init?: RequestInit) => {
        captured = JSON.parse(String(init?.body));
        return new Response(
          protocol === "chat"
            ? 'data: {"choices":[{"delta":{"content":"视觉QA"},"finish_reason":"stop"}]}\n\n'
            : 'data: {"type":"response.output_text.delta","delta":"视觉QA"}\n\ndata: {"type":"response.completed"}\n\n',
        );
      };
      await streamResponse({
        key: "qa",
        model: "qa-vision",
        prompt: "测试",
        image,
        protocol,
        onDelta: () => {},
        signal: new AbortController().signal,
        fetcher,
      });
      const parts =
        protocol === "chat"
          ? captured.messages.at(-1).content
          : captured.input.at(-1).content;
      expect(parts[1].type).toBe(
        protocol === "chat" ? "image_url" : "input_image",
      );
      expect(
        protocol === "chat" ? parts[1].image_url.url : parts[1].image_url,
      ).toBe(image);
      if (protocol === "responses") expect(captured.store).toBe(false);
    });
});
