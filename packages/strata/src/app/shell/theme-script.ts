export type ThemeMode = "light" | "dark" | "system";
export const THEME_KEY = "strata-theme";
const KEY = THEME_KEY;

/**
 * Runs before first paint to apply the stored theme and avoid a flash of the
 * wrong mode. Kept tiny and dependency-free because it is inlined.
 */
export function themeInitScript(defaultMode: ThemeMode) {
  return `(function(){try{var m=localStorage.getItem("${KEY}")||"${defaultMode}";var d=m==="dark"||(m==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);document.documentElement.dataset.theme=m}catch(e){}})()`;
}

