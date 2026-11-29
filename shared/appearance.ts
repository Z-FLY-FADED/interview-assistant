export const themes = ["dark", "light", "system"] as const;
export const accents = ["mint", "blue", "amber", "coral"] as const;

export type Theme = (typeof themes)[number];
export type Accent = (typeof accents)[number];

export function isTheme(value: unknown): value is Theme {
  return themes.some((theme) => theme === value);
}

export function isAccent(value: unknown): value is Accent {
  return accents.some((accent) => accent === value);
}
