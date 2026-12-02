// Appearance: "light" | "dark" | "system". "system" leaves the prefers-color-scheme tokens in charge.
const KEY = "capitalock_theme";
const BAR_COLOR = { light: "#F2F2F7", dark: "#000000" };

export function getTheme() {
  try {
    return localStorage.getItem(KEY) || "system";
  } catch {
    return "system";
  }
}

export function applyTheme(theme) {
  const root = document.documentElement;
  const bars = document.querySelectorAll('meta[name="theme-color"]');
  if (theme === "system") {
    root.removeAttribute("data-theme");
    bars[0]?.setAttribute("content", BAR_COLOR.light);
    bars[1]?.setAttribute("content", BAR_COLOR.dark);
  } else {
    root.setAttribute("data-theme", theme);
    bars.forEach((m) => m.setAttribute("content", BAR_COLOR[theme]));
  }
}

export function setTheme(theme) {
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // storage unavailable: still apply for this session
  }
  applyTheme(theme);
}
