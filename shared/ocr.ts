export function normalizeOCRText(text: string) {
  return text.normalize('NFKC').replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/g, '$1');
}
export function optionLabels(text: string): string[] {
  return [...new Set([...text.matchAll(/^[ \t]*([A-H])[.、．)）:： \t]+[^\n]+/gm)].map(match => match[1]))];
}
export function missingOptionLabels(text: string): string[] {
  const labels = optionLabels(text);
  if (!labels.length) return [];
  const last = Math.max(...labels.map(label => label.charCodeAt(0) - 65));
  return Array.from({ length: last + 1 }, (_, index) => String.fromCharCode(65 + index))
    .filter(label => !labels.includes(label));
}
export function recoverOptionText(primary: string, secondary: string): string {
  const before = optionLabels(primary), after = optionLabels(secondary);
  return before.every(label => after.includes(label)) &&
    ((before.length > 0 && missingOptionLabels(secondary).length < missingOptionLabels(primary).length) ||
      (after.length > before.length && /单\s*选|多\s*选|选择题/.test(primary) && after.includes('A') && after.length >= 2 && !missingOptionLabels(secondary).length))
    ? secondary : primary;
}
export function needsOptionRecovery(text: string) {
  return missingOptionLabels(text).length > 0 ||
    (/单\s*选|多\s*选|选择题/.test(text) && optionLabels(text).length < 2);
}
export interface OCRLine {
  text: string;
  bbox: {x0:number;y0:number;x1:number;y1:number};
}
export function repairAmbiguousOptionLabels(text: string, primary: OCRLine[], english: OCRLine[]) {
  if (!/单\s*选|多\s*选|选择题/.test(text)) return text;
  return text.split('\n').map(line => {
    const ambiguous=line.match(/^\s*[人八入]\s*[.、．]\s*([-+]?\d+(?:\.\d+)?)\s*$/);
    if(!ambiguous)return line;
    const original=primary.find(p=>p.text.trim()===line.trim());
    if(!original)return line;
    const a=original.bbox;
    const confirmed=english.some(candidate=>{
      const parsed=candidate.text.trim().match(/^A\s*[.、．]\s*([-+]?\d+(?:\.\d+)?)\s*$/);
      if(!parsed||parsed[1]!==ambiguous[1])return false;
      const b=candidate.bbox,tolerance=Math.max(4,Math.min(a.y1-a.y0,b.y1-b.y0)*0.6);
      return Math.abs(a.x0-b.x0)<=tolerance&&Math.abs((a.y0+a.y1-b.y0-b.y1)/2)<=tolerance;
    });
    return confirmed?line.replace(/^\s*[人八入]\s*[.、．]\s*/,'A. '):line;
  }).join('\n');
}
