import {
  profileLabels,
  extractProfile,
  type Profile,
  type ProfileKey,
} from "../shared/profile";
export function ProfileEditor({
  content,
  profile,
  onChange,
}: {
  content: string;
  profile?: Profile;
  onChange: (profile: Profile) => void;
}) {
  const current = profile || extractProfile(content);
  return (
    <details className="profile-editor" open>
      <summary>结构化个人资料 · 原文自动提取，逐项核对后使用</summary>
      <p className="muted">
        空字段表示原文未识别到信息，不补写经历或数字。字段修改独立保留，导入原文不会被覆盖。
      </p>
      <div className="profile-grid">
        {(Object.keys(profileLabels) as ProfileKey[]).map((key) => {
          const field = current.fields[key];
          return (
            <div className="profile-field" key={key}>
              <label htmlFor={"profile-" + key}>
                {profileLabels[key]}{" "}
                <small>
                  {field.origin === "manual"
                    ? "人工填写"
                    : field.sourceLines.length
                      ? `原文行 ${field.sourceLines.join("、")}`
                      : "未识别"}
                </small>
              </label>
              <textarea
                id={"profile-" + key}
                aria-label={profileLabels[key] + "字段"}
                value={field.value}
                placeholder="待补充（不推测）"
                onChange={(e) =>
                  onChange({
                    ...current,
                    fields: {
                      ...current.fields,
                      [key]: {
                        value: e.target.value,
                        sourceLines: [],
                        origin: "manual",
                        reviewed: true,
                      },
                    },
                  })
                }
              />
              <label className="review-profile">
                <input
                  type="checkbox"
                  checked={field.reviewed}
                  onChange={(e) =>
                    onChange({
                      ...current,
                      fields: {
                        ...current.fields,
                        [key]: { ...field, reviewed: e.target.checked },
                      },
                    })
                  }
                />
                已核对
              </label>
            </div>
          );
        })}
      </div>
      <button type="button" onClick={() => onChange(extractProfile(content))}>
        按当前原文重新提取（替换字段草稿）
      </button>
    </details>
  );
}
