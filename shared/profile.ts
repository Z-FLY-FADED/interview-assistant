export const profileLabels = {
  education: "教育背景",
  work: "工作经历",
  projects: "项目经历",
  skills: "技术栈",
  responsibilities: "个人职责",
  challenges: "项目难点",
  solutions: "技术方案",
  achievements: "项目成果",
  target: "求职目标",
} as const;
export type ProfileKey = keyof typeof profileLabels;
export interface ProfileField {
  value: string;
  sourceLines: number[];
  origin: "extracted" | "manual";
  reviewed: boolean;
}
export interface Profile {
  version: 1;
  fields: Record<ProfileKey, ProfileField>;
}
const headings: Record<ProfileKey, RegExp> = {
  education: /^(教育背景|教育经历|学历|education)$/i,
  work: /^(工作经历|工作经验|实习经历|employment|work experience)$/i,
  projects: /^(项目经历|项目经验|科研经历|projects?|project experience)$/i,
  skills: /^(技术栈|专业技能|技术技能|技能|skills?|technical skills)$/i,
  responsibilities: /^(个人职责|主要职责|岗位职责|职责|responsibilities)$/i,
  challenges: /^(项目难点|技术难点|难点|挑战|challenges?)$/i,
  solutions: /^(技术方案|解决方案|方案|solutions?)$/i,
  achievements: /^(项目成果|成果|业绩|achievements?|results?)$/i,
  target: /^(求职目标|求职意向|目标岗位|职业目标|objective|career objective)$/i,
};
const hints: Record<ProfileKey, RegExp> = {
  education: /大学|学院|本科|硕士|博士|学士|bachelor|master|university/i,
  work: /任职|就职|工作经历|实习|employment|internship/i,
  projects: /项目|课题|project/i,
  skills:
    /MATLAB|Simulink|Python|React|TypeScript|Java\b|C\+\+|SolidWorks|SQL|Linux|技术栈|熟悉|掌握/i,
  responsibilities: /负责|承担|主导|职责|responsible|led\b/i,
  challenges: /难点|挑战|瓶颈|challenge|bottleneck/i,
  solutions: /采用|使用|设计|实现|方案|solution|implemented/i,
  achievements:
    /成果|获奖|发表|专利|提升|降低|提高|缩短|achieved|reduced|improved/i,
  target: /求职|应聘|意向|目标岗位|seeking|objective/i,
};
export function extractProfile(content: string): Profile {
  const keys = Object.keys(profileLabels) as ProfileKey[];
  const fields = keys.reduce(
    (all, key) => {
      all[key] = {
        value: "",
        sourceLines: [],
        origin: "extracted",
        reviewed: false,
      };
      return all;
    },
    {} as Profile["fields"],
  );
  const chunks = Object.fromEntries(
    keys.map((key) => [key, [] as { text: string; line: number }[]]),
  ) as Record<ProfileKey, { text: string; line: number }[]>;
  let active: ProfileKey | undefined;
  content
    .split(/\r?\n/)
    .slice(0, 8000)
    .forEach((original, index) => {
      const text = original.trim();
      if (!text) return;
      const cleaned = text.replace(/^[#\s【\[]+|[】\]]+$/g, "");
      const colon = cleaned.search(/[:：]/);
      const name = (colon < 0 ? cleaned : cleaned.slice(0, colon)).trim();
      const heading = keys.find((key) => headings[key].test(name));
      if (heading) {
        active = heading;
        const rest = colon < 0 ? "" : cleaned.slice(colon + 1).trim();
        if (rest) chunks[heading].push({ text: rest, line: index + 1 });
        return;
      }
      if (
        /^[A-Za-z\u4e00-\u9fff\s]{2,24}[:：]$/.test(text) ||
        /^(个人简介|自我评价|联系方式|证书|荣誉|语言能力|其他)$/.test(cleaned)
      )
        active = undefined;
      if (active) chunks[active].push({ text, line: index + 1 });
      for (const key of keys)
        if (key !== active && hints[key].test(text))
          chunks[key].push({ text, line: index + 1 });
    });
  for (const key of keys) {
    const selected = [
      ...new Map(chunks[key].map((chunk) => [chunk.text, chunk])).values(),
    ].slice(0, 16);
    fields[key] = {
      value: selected
        .map((c) => c.text)
        .join("\n")
        .slice(0, 6000),
      sourceLines: selected.map((c) => c.line),
      origin: "extracted",
      reviewed: false,
    };
  }
  return { version: 1, fields };
}
export function validateProfile(input: unknown): Profile {
  const p = input as Profile;
  if (!p || p.version !== 1 || !p.fields) throw new Error("资料字段格式无效");
  const keys = Object.keys(profileLabels) as ProfileKey[];
  const result = extractProfile("");
  for (const key of keys) {
    const field = p.fields[key];
    if (
      !field ||
      typeof field.value !== "string" ||
      field.value.length > 6000 ||
      !Array.isArray(field.sourceLines) ||
      field.sourceLines.some((line) => !Number.isInteger(line) || line < 1) ||
      !["manual", "extracted"].includes(field.origin) ||
      typeof field.reviewed !== "boolean"
    )
      throw new Error("资料字段内容无效或过长");
    result.fields[key] = {
      value: field.value,
      sourceLines: field.sourceLines.slice(0, 100),
      origin: field.origin,
      reviewed: field.reviewed,
    };
  }
  return result;
}
export function refreshProfile(content: string, previous?: Profile): Profile {
  const next = extractProfile(content);
  if (previous)
    for (const key of Object.keys(profileLabels) as ProfileKey[])
      if (previous.fields[key]?.origin === "manual")
        next.fields[key] = { ...previous.fields[key], sourceLines: [] };
  return next;
}
