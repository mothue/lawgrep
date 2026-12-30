// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// What one could type, changing while the search box of the first page is empty and without the focus. All of it but the first finds something.
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { type RefObject, useEffect, useRef, useState } from "react";
import { dateOf } from "../law/label.ts";
import type { Manifest } from "../law/manifest.ts";
import { MUTED, reader } from "./ui.tsx";

export const PROMPT = "ここに入力して検索";
const EVERY_MS = 3000;
const OUT_QUINT = [0.22, 1, 0.36, 1] as const;

/** One law at a time: its ID, number, date and title, then words from one of its articles */
async function hintsOfAnyLaw({ laws }: Manifest): Promise<string[]> {
  const sample = await reader.ask({ type: "sample" }).catch(() => undefined);
  const law = sample && laws[sample.lawId];
  if (!law) return [];
  return [sample.lawId, law.num, law.promulgated && dateOf(law.promulgated), law.names[0]!, sample.text].filter(Boolean);
}

/**
 * `shown` has what a search with nothing typed looks for. Nothing as long as only the prompt is there.
 * With the focus in the box there is only the prompt; after that it goes on from where it was.
 */
export function Hint({ manifest, shown, isFocused, isHidden }: { manifest?: Manifest; shown: RefObject<string>; isFocused: boolean; /** While something is typed. It stays, to go on later. */ isHidden: boolean }) {
  const [last, setLast] = useState(PROMPT);
  const text = isFocused ? PROMPT : last;
  // A text that comes back while it still leaves is a new one: it would turn round and come from above
  const [turn, setTurn] = useState({ text, count: 0 });
  if (turn.text !== text) setTurn({ text, count: turn.count + 1 });
  const isStill = useReducedMotion();
  useEffect(() => {
    shown.current = text === PROMPT ? "" : text;
    return () => void (shown.current = "");
  }, [text]);
  const waiting = useRef<string[]>([]);
  useEffect(() => {
    if (!manifest || isStill || isFocused || isHidden) return;
    let isCurrent = true;
    let isAsking = false;
    const refill = async () => {
      if (isAsking) return;
      isAsking = true;
      const more = await hintsOfAnyLaw(manifest);
      isAsking = false;
      if (isCurrent) waiting.current.push(...more);
    };
    if (waiting.current.length < 2) void refill();
    const timer = setInterval(() => {
      if (document.hidden) return;
      const next = waiting.current.shift();
      if (next) setLast(next);
      if (waiting.current.length < 2) void refill();
    }, EVERY_MS);
    return () => {
      isCurrent = false;
      clearInterval(timer);
    };
  }, [manifest, isStill, isFocused, isHidden]);
  return (
    <span aria-hidden id="hint" className={`pointer-events-none absolute inset-0 overflow-hidden ${isHidden ? "invisible" : ""} ${MUTED}`}>
      <AnimatePresence initial={false}>
        <motion.span key={turn.count} className="absolute inset-0 truncate"
          initial={{ y: "80%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-80%", opacity: 0 }} transition={{ duration: 0.5, ease: OUT_QUINT }}>
          {turn.text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
