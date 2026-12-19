export type Theme = "light" | "dark";

const STORAGE_KEY = "rw-theme";
const META_COLORS: Record<Theme, string> = {
  light: "#ffffff",
  dark: "#121316",
};

export function currentTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "light"
    ? "light"
    : "dark";
}

export function applyTheme(theme: Theme, animate = true): void {
  const root = document.documentElement;
  if (animate) {
    root.classList.add("theme-transition");
    window.setTimeout(() => root.classList.remove("theme-transition"), 350);
  }
  root.setAttribute("data-theme", theme);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", META_COLORS[theme]);
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* zapis preferencji jest tylko wygodą */
  }
}
