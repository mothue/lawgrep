// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: 2026 Lorenzo Cabra

// From the "Search" block of Bencho (https://bencho.dev/blocks/seek), MIT, see LICENSE: the lens.
import { useEffect, useRef, useState } from "react";

const TYPING_MS = 340;

/** True for a moment after each burst of typing */
export function useTyping() {
  const [isTyping, setTyping] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onType = () => {
    setTyping(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setTyping(false), TYPING_MS);
  };
  return { isTyping, onType };
}

/** Gets a little heavier while the reader types */
export const Lens = ({ isTyping }: { isTyping: boolean }) => (
  <svg viewBox="0 0 18 18" aria-hidden strokeLinecap="round"
    className={`size-5 fill-none stroke-current transition-[stroke-width] duration-[220ms] ${isTyping ? "stroke-[1.8]" : "stroke-[1.5]"}`}>
    <circle cx="7.6" cy="7.6" r="5.4" />
    <path d="M11.6 11.6 15.4 15.4" />
  </svg>
);
