"use client";

import clsx from "clsx";
import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";
export const THEME_STORAGE_KEY = "ajaia-theme";

/**
 * Runs in <head> before first paint (see layout.tsx): saved choice, else the OS preference.
 * Keeping it tiny and dependency-free avoids a flash of the wrong theme.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

const readTheme = (): Theme => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");

export function setTheme(theme: Theme) {
  const root = document.documentElement;
  // Briefly animate colors so the switch feels smooth rather than a hard cut.
  root.classList.add("theme-transition");
  root.setAttribute("data-theme", theme);
  window.setTimeout(() => root.classList.remove("theme-transition"), 350);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // private mode / storage disabled: the choice just won't persist
  }
}

/** Sun/moon button. The <html data-theme> attribute is the single source of truth. */
export function ThemeToggle({ className }: { className?: string }) {
  // Server render (and hydration) see `null`, so markup matches; then the real theme shows.
  const theme = useSyncExternalStore(subscribe, readTheme, () => null);
  const next: Theme = theme === "light" ? "dark" : "light";

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={clsx(
        "focus-ring grid size-9 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-overlay/5 hover:text-fg",
        className,
      )}
    >
      {theme === null ? (
        <span className="size-4.5" aria-hidden />
      ) : theme === "light" ? (
        <Moon className="size-4.5" />
      ) : (
        <Sun className="size-4.5" />
      )}
    </button>
  );
}
