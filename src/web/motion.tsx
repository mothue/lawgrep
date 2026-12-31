// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Pieces that move. Durations are in milliseconds; everything but short fades stops when the reader asks for less motion.
import { type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { MUTED } from "./ui.tsx";

const OUT_QUINT = "linear(0, 0.0845 1.75%, 0.1632 3.5%, 0.2384 5.3%, 0.3099 7.15%, 0.3777 9.05%, 0.44 10.95%, 0.5001 12.95%, 0.555 14.95%, 0.6061 17%, 0.6535 19.1%, 0.6971 21.25%, 0.738 23.5%, 0.7751 25.8%, 0.8085 28.15%, 0.839 30.6%, 0.8665 33.15%, 0.908 37.95%, 0.9406 43.15%, 0.965 48.85%, 0.9822 55.3%, 0.9921 62%, 0.9976 70.1%, 1)";
const OUT_ELASTIC =
  "linear(0, 0.0394 0.5%, 0.0874 1%, 0.1488 1.55%, 0.2177 2.1%, 0.2857 2.6%, 0.3722 3.2%, 0.7147 5.45%, 0.8605 6.45%, 0.9357 7%, 1 7.5%, 1.06 8%, 1.1153 8.5%, 1.1703 9.05%, 1.2189 9.6%, 1.2608 10.15%, 1.2959 10.7%, 1.3242 11.25%, 1.3459 11.8%, 1.3611 12.35%, 1.3705 12.95%, 1.3726 13.7%, 1.364 14.5%, 1.3456 15.3%, 1.3151 16.2%, 1.2835 16.95%, 1.2425 17.8%, 1.0903 20.65%, 1.0322 21.8%, 0.9808 22.95%, 0.9415 24%, 0.9129 24.95%, 0.8915 25.9%, 0.8771 26.85%, 0.8694 27.85%, 0.8697 29.2%, 0.8822 30.7%, 0.9064 32.35%, 0.9808 36.35%, 1.0124 38.35%, 1.0355 40.5%, 1.0459 42.7%, 1.0461 44.15%, 1.0416 45.7%, 0.9961 53.25%, 0.9877 55.4%, 0.9839 57.55%, 0.9853 60.7%, 1.0012 68.15%, 1.0056 72.2%, 0.9981 86.8%, 1.0005)";

const isStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Scales from what is on the screen now, so that letting go half way does not jump */
function scaleTo(el: HTMLElement, to: number, duration: number, easing: string) {
  if (isStill()) return;
  const from = getComputedStyle(el).scale;
  for (const a of el.getAnimations()) if (a.id === "scale") a.cancel();
  el.style.scale = String(to);
  el.animate({ scale: [from === "none" ? "1" : from, String(to)] }, { id: "scale", duration, easing });
}

const PILL = "block rounded-full px-4 py-1.5 transition-colors duration-300 ease-out-quint";
const LOOK = {
  plain: "border border-neutral-300 bg-white group-enabled:group-hover:border-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:group-enabled:group-hover:border-neutral-400",
  done: "border border-green-600 bg-green-50 text-green-800 dark:border-green-500 dark:bg-green-950 dark:text-green-300",
  failed: "border border-red-600 bg-red-50 text-red-800 dark:border-red-500 dark:bg-red-950 dark:text-red-300",
  primary: "border border-transparent bg-black font-medium text-white shadow-lg shadow-black/20 group-enabled:group-hover:bg-neutral-800 dark:bg-white dark:text-black dark:shadow-white/25 dark:group-enabled:group-hover:bg-neutral-200",
};

/** Sinks slowly while held and springs back. Only the inside moves, so the edge stays under the pointer. */
export function Button({ look = "plain", className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof LOOK }) {
  const inside = useRef<HTMLSpanElement>(null);
  const press = () => {
    scaleTo(inside.current!, 0.9, 4000, OUT_QUINT);
    const release = () => {
      removeEventListener("pointerup", release);
      removeEventListener("pointercancel", release);
      if (inside.current) scaleTo(inside.current, 1, 1000, OUT_ELASTIC);
    };
    addEventListener("pointerup", release);
    addEventListener("pointercancel", release);
  };
  return (
    <button type="button" {...rest} className={`group shrink-0 cursor-pointer rounded-full disabled:cursor-default disabled:opacity-50 ${className}`} onPointerDown={press}>
      <span ref={inside} className={`${PILL} ${LOOK[look]}`}>{children}</span>
    </button>
  );
}

export const CloseButton = ({ onClick }: { onClick(): void }) => (
  <button type="button" aria-label="閉じる" title="閉じる" onClick={onClick}
    className={`-mr-2 shrink-0 cursor-pointer rounded-full p-2 transition-colors duration-300 ease-out-quint hover:bg-neutral-100 hover:text-black dark:hover:bg-neutral-800 dark:hover:text-white ${MUTED}`}>
    <svg viewBox="0 0 24 24" aria-hidden className="size-5 fill-none stroke-current stroke-2" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg>
  </button>
);

/** A link that looks like the plain button */
export const ButtonLink = ({ children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
  <a {...rest} className="group rounded-full"><span className={`${PILL} border border-neutral-300 bg-white group-hover:border-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:group-hover:border-neutral-400`}>{children}</span></a>
);

/** Opens and closes in place. What is inside exists only while it can be seen. */
export function Collapse({ isOpen, children }: { isOpen: boolean; children: ReactNode }) {
  const [isMounted, setMounted] = useState(isOpen);
  if (isOpen && !isMounted) setMounted(true);
  return (
    <div
      inert={!isOpen}
      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out-quint motion-reduce:transition-opacity ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0"}`}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && !isOpen) setMounted(false);
      }}
    >
      <div className="min-h-0 overflow-hidden">{isMounted && children}</div>
    </div>
  );
}

export const Chevron = ({ isOpen, className = "" }: { isOpen: boolean; className?: string }) => (
  <svg viewBox="0 0 16 16" aria-hidden className={`h-4 w-6 shrink-0 fill-none stroke-current stroke-2 transition-[rotate] duration-300 ease-out-quint motion-reduce:transition-none ${MUTED} ${isOpen ? "rotate-90" : ""} ${className}`}>
    <path d="m6 4 4 4-4 4" />
  </svg>
);

/** Changes the page, moving what has a view-transition-name from its old place to its new one */
export function morph(change: () => void) {
  if (!document.startViewTransition || isStill()) return change();
  const t = document.startViewTransition(() => flushSync(change));
  // A second change cuts the first one short; the page itself is right either way
  for (const p of [t.ready, t.finished]) p.catch(() => {});
}
