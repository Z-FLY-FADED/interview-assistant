import { describe, expect, it } from "vitest";
import { mergeCaption, normalizeCaption } from "../shared/captions";

describe("meeting captions", () => {
  it("updates a close transcription correction without adding a second line", () => {
    const first = "请介绍一下你的项目经验，以及你负责的具体工作";
    const corrected = "请介绍一下你的项目经历，以及你负责的具体工作";
    expect(mergeCaption({ text: first, frame: first }, corrected, true)).toEqual({
      text: corrected,
      frame: corrected,
      update: true,
    });
    expect(mergeCaption({ text: first, frame: first }, corrected, false)?.update).toBe(false);
  });

  it("preserves the beginning of a rolling caption through a later correction", () => {
    const first = "请介绍一下你的项目经历，尤其是在现场测试时";
    const second = "尤其是在现场测试时，你遇到的最大问题是什么";
    const third = "尤其是在现场调试时，你遇到的最大问题是什么？";
    const rolling = mergeCaption({ text: first, frame: first }, second, true);
    expect(rolling).toEqual({ text: `请介绍一下你的项目经历，${second}`, frame: second, update: true });
    expect(mergeCaption(rolling, third, true)?.text).toBe(`请介绍一下你的项目经历，${third}`);
    expect(mergeCaption(rolling, first, true)).toBeUndefined();
  });

  it("can add the final question mark and ignores an unchanged subtitle", () => {
    const first = "你的项目经历";
    const withPunctuation = "你的项目经历?";
    expect(mergeCaption({ text: first, frame: first }, first, true)).toBeUndefined();
    expect(mergeCaption({ text: first, frame: first }, withPunctuation, true)).toEqual({
      text: withPunctuation, frame: withPunctuation, update: true,
    });
  });

  it("keeps similar questions with different numbers separate", () => {
    const first = "项目里用了12台设备，平均功耗是多少？";
    const second = "项目里用了13台设备，平均功耗是多少？";
    expect(mergeCaption({ text: first, frame: first }, second, true)?.update).toBe(false);
  });

  it("applies the OCR glyph fix only to images", () => {
    expect(normalizeCaption("亻 尔 在 项目 中 做 了 什么 ？", true)).toBe("你在项目中做了什么?");
    expect(normalizeCaption("亻尔 在 项目 中", false)).toBe("亻尔在项目中");
  });
});
