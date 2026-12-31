// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Light or dark. The page follows the device until the reader chooses the other one; choosing
// what the device has anyway means following it again, so no third setting is needed.
import { useSyncExternalStore } from "react";
import { morph } from "./motion.tsx";
import { MUTED } from "./ui.tsx";

type Theme = "light" | "dark";
/** index.html reads this too, before the first paint */
const KEY = "lawgrep:theme";

const device = matchMedia("(prefers-color-scheme: dark)");
const deviceTheme = (): Theme => (device.matches ? "dark" : "light");
const root = document.documentElement;
const current = () => root.dataset.theme as Theme;

/** The bar of the system above an installed app */
const bar = document.head.appendChild(Object.assign(document.createElement("meta"), { name: "theme-color" }));
const paintBar = () => void (bar.content = current() === "dark" ? "#171717" : "#ffffff");
paintBar();

const listeners = new Set<() => void>();
function apply() {
  const chosen = localStorage.getItem(KEY);
  root.dataset.theme = chosen === "light" || chosen === "dark" ? chosen : deviceTheme();
  paintBar();
  for (const listener of listeners) listener();
}
device.addEventListener("change", apply);
// Chosen in another tab
addEventListener("storage", apply);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function choose(theme: Theme) {
  if (theme === deviceTheme()) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme);
  morph(apply);
}

export function ThemeButton({ className = "" }: { className?: string }) {
  const other = useSyncExternalStore(subscribe, current) === "dark" ? "light" : "dark";
  const name = `${other === "dark" ? "ダーク" : "ライト"}モードに切り替える`;
  return (
    <button type="button" id="theme" aria-label={name} title={name} onClick={() => choose(other)}
      className={`shrink-0 cursor-pointer rounded-full p-2 transition-colors duration-300 ease-out-quint hover:bg-neutral-100 hover:text-black dark:hover:bg-neutral-800 dark:hover:text-white ${MUTED} ${className}`}>
      <svg viewBox="0 0 24 24" aria-hidden className="size-5 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
        {other === "dark"
          ? <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
          : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4" /></>}
      </svg>
    </button>
  );
}
