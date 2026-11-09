import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
function recorder() {
  const messages: any[] = [];
  let Recorder: any;
  vm.runInNewContext(readFileSync("public/pcm-worklet.js", "utf8"), {
    sampleRate: 1000,
    Float32Array,
    AudioWorkletProcessor: class {
      port = { postMessage: (message: any) => messages.push(message) };
    },
    registerProcessor: (_name: string, constructor: any) => {
      Recorder = constructor;
    },
  });
  return { instance: new Recorder(), messages };
}
describe("本地音频分段与临时快照", () => {
  it("每约2秒产生临时快照，停顿后同一分句确认一次", () => {
    const { instance, messages } = recorder();
    for (let i = 0; i < 21; i++)
      instance.process([[new Float32Array(100).fill(0.03)]]);
    for (let i = 0; i < 10; i++) instance.process([[new Float32Array(100)]]);
    const segments = messages.filter((m) => m.pcm);
    expect(segments.some((m) => m.final === false)).toBe(true);
    expect(segments.filter((m) => m.final)).toHaveLength(1);
    expect(new Set(segments.map((m) => m.utteranceId)).size).toBe(1);
    expect(segments.at(-1).revision).toBeGreaterThan(segments[0].revision);
  });
  it("静音不会触发转录，最长8秒分段避免无界缓冲", () => {
    const { instance, messages } = recorder();
    for (let i = 0; i < 90; i++) instance.process([[new Float32Array(100)]]);
    expect(messages.filter((m) => m.pcm)).toHaveLength(0);
    for (let i = 0; i < 81; i++)
      instance.process([[new Float32Array(100).fill(0.03)]]);
    expect(messages.filter((m) => m.final)).toHaveLength(1);
  });
});
