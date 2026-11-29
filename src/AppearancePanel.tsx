import { Monitor, Moon, Palette, Sun } from "lucide-react";
import { accents, themes } from "../shared/appearance";
import type { Settings } from "../shared/types";

type Appearance = Pick<Settings, "theme" | "accent">;

const themeOptions = {
  dark: { label: "深色", icon: Moon },
  light: { label: "浅色", icon: Sun },
  system: { label: "跟随系统", icon: Monitor },
};

const accentLabels = {
  mint: "薄荷青",
  blue: "雾蓝",
  amber: "琥珀",
  coral: "珊瑚",
};

export function AppearancePanel({
  settings,
  onChange,
}: {
  settings: Appearance;
  onChange: (patch: Partial<Appearance>) => void;
}) {
  return (
    <section className="panel settings-panel appearance-panel" aria-labelledby="appearance-title">
      <div className="section-title">
        <Palette size={18} aria-hidden="true" />
        <h2 id="appearance-title">主题与颜色</h2>
      </div>
      <fieldset className="appearance-options">
        <legend>主题</legend>
        <div className="appearance-choices">
          {themes.map((theme) => {
            const { label, icon: Icon } = themeOptions[theme];
            return (
              <button
                key={theme}
                type="button"
                aria-pressed={settings.theme === theme}
                onClick={() => onChange({ theme })}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </fieldset>
      <fieldset className="appearance-options">
        <legend>强调色</legend>
        <div className="appearance-choices accent-choices">
          {accents.map((accent) => (
            <button
              key={accent}
              type="button"
              aria-pressed={settings.accent === accent}
              onClick={() => onChange({ accent })}
            >
              <span className="accent-swatch" data-color={accent} aria-hidden="true" />
              {accentLabels[accent]}
            </button>
          ))}
        </div>
      </fieldset>
    </section>
  );
}
