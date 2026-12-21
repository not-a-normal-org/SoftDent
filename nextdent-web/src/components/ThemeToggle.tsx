"use client";

import { useEffect, useSyncExternalStore } from "react";

type Theme = "system" | "light" | "dark";

let transitionTimer: ReturnType<typeof setTimeout> | undefined;

function applyTheme(t: Theme) {
  const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const el = document.documentElement;
  // briefly enable color transitions so the switch animates smoothly
  el.classList.add("theme-transition");
  clearTimeout(transitionTimer);
  transitionTimer = setTimeout(() => el.classList.remove("theme-transition"), 320);
  el.classList.toggle("dark", dark);
}

const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
const ICON: Record<Theme, string> = { system: "🌓", light: "☀️", dark: "🌙" };

// The choice lives in localStorage; this tells every toggle on the page when it changes.
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const readTheme = () => (localStorage.getItem("theme") as Theme) || "system";
const serverTheme = (): Theme => "system";

export default function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, serverTheme);

  // when following the system, react to OS theme changes live
  useEffect(() => {
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => applyTheme("system");
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [theme]);

  function set(t: Theme) {
    localStorage.setItem("theme", t);
    applyTheme(t);
    listeners.forEach((cb) => cb());
  }

  return (
    <button
      onClick={() => set(NEXT[theme])}
      title={`Theme: ${theme} — click for ${NEXT[theme]}`}
      aria-label={`Theme: ${theme}. Switch to ${NEXT[theme]}`}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-base text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
    >
      <span suppressHydrationWarning>{ICON[theme]}</span>
    </button>
  );
}
