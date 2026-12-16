"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "../../ui/cn";

import { THEME_KEY as KEY, type ThemeMode } from "./theme-script";
export type { ThemeMode };

function apply(mode: ThemeMode) {
  const dark = mode === "dark" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  // Suppress transitions for the frame in which the theme flips, so every
  // surface changes at once instead of animating at different speeds.
  root.classList.add("[&_*]:!transition-none");
  root.classList.toggle("dark", dark);
  root.dataset.theme = mode;
  window.dispatchEvent(new CustomEvent("strata:theme", { detail: { dark } }));
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("[&_*]:!transition-none")));
}

export function useIsDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const update = () => setDark(document.documentElement.classList.contains("dark"));
    update();
    window.addEventListener("strata:theme", update);
    return () => window.removeEventListener("strata:theme", update);
  }, []);
  return dark;
}

const modes: { mode: ThemeMode; label: string; Icon: typeof Sun }[] = [
  { mode: "light", label: "Light theme", Icon: Sun },
  { mode: "system", label: "System theme", Icon: Monitor },
  { mode: "dark", label: "Dark theme", Icon: Moon },
];

export function ThemeSwitch({ defaultMode }: { defaultMode: ThemeMode }) {
  const [mode, setMode] = useState<ThemeMode | null>(null);
  useEffect(() => {
    setMode((localStorage.getItem(KEY) as ThemeMode | null) ?? defaultMode);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if ((localStorage.getItem(KEY) ?? defaultMode) === "system") apply("system");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [defaultMode]);

  return (
    <div role="radiogroup" aria-label="Color theme" className="flex h-7 items-center rounded-md border border-line p-0.5">
      {modes.map(({ mode: m, label, Icon }) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          aria-label={label}
          title={label}
          onClick={() => {
            localStorage.setItem(KEY, m);
            setMode(m);
            apply(m);
          }}
          className={cn(
            "inline-flex size-6 items-center justify-center rounded-sm text-subtle transition-colors hover:text-fg",
            mode === m && "bg-active text-fg",
          )}
        >
          <Icon size={13} strokeWidth={1.75} />
        </button>
      ))}
    </div>
  );
}
