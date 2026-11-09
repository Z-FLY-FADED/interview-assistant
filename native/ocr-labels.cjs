"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// shared/ocr.ts
var ocr_exports = {};
__export(ocr_exports, {
  missingOptionLabels: () => missingOptionLabels,
  needsOptionRecovery: () => needsOptionRecovery,
  normalizeOCRText: () => normalizeOCRText,
  optionLabels: () => optionLabels,
  recoverOptionText: () => recoverOptionText,
  repairAmbiguousOptionLabels: () => repairAmbiguousOptionLabels
});
module.exports = __toCommonJS(ocr_exports);
function normalizeOCRText(text) {
  return text.normalize("NFKC").replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/g, "$1");
}
function optionLabels(text) {
  return [...new Set([...text.matchAll(/^[ \t]*([A-H])[.、．)）:： \t]+[^\n]+/gm)].map((match) => match[1]))];
}
function missingOptionLabels(text) {
  const labels = optionLabels(text);
  if (!labels.length) return [];
  const last = Math.max(...labels.map((label) => label.charCodeAt(0) - 65));
  return Array.from({ length: last + 1 }, (_, index) => String.fromCharCode(65 + index)).filter((label) => !labels.includes(label));
}
function recoverOptionText(primary, secondary) {
  const before = optionLabels(primary), after = optionLabels(secondary);
  return before.every((label) => after.includes(label)) && (before.length > 0 && missingOptionLabels(secondary).length < missingOptionLabels(primary).length || after.length > before.length && /单\s*选|多\s*选|选择题/.test(primary) && after.includes("A") && after.length >= 2 && !missingOptionLabels(secondary).length) ? secondary : primary;
}
function needsOptionRecovery(text) {
  return missingOptionLabels(text).length > 0 || /单\s*选|多\s*选|选择题/.test(text) && optionLabels(text).length < 2;
}
function repairAmbiguousOptionLabels(text, primary, english) {
  if (!/单\s*选|多\s*选|选择题/.test(text)) return text;
  return text.split("\n").map((line) => {
    const ambiguous = line.match(/^\s*[人八入]\s*[.、．]\s*([-+]?\d+(?:\.\d+)?)\s*$/);
    if (!ambiguous) return line;
    const original = primary.find((p) => p.text.trim() === line.trim());
    if (!original) return line;
    const a = original.bbox;
    const confirmed = english.some((candidate) => {
      const parsed = candidate.text.trim().match(/^A\s*[.、．]\s*([-+]?\d+(?:\.\d+)?)\s*$/);
      if (!parsed || parsed[1] !== ambiguous[1]) return false;
      const b = candidate.bbox, tolerance = Math.max(4, Math.min(a.y1 - a.y0, b.y1 - b.y0) * 0.6);
      return Math.abs(a.x0 - b.x0) <= tolerance && Math.abs((a.y0 + a.y1 - b.y0 - b.y1) / 2) <= tolerance;
    });
    return confirmed ? line.replace(/^\s*[人八入]\s*[.、．]\s*/, "A. ") : line;
  }).join("\n");
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  missingOptionLabels,
  needsOptionRecovery,
  normalizeOCRText,
  optionLabels,
  recoverOptionText,
  repairAmbiguousOptionLabels
});
