// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The search box, with suggestions while the reader types
import { type ReactNode, type RefObject, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Hit } from "../law/search/doc.ts";
import { isRegex, parseQuery, toggleRegex } from "../law/search/query.ts";
import { BASE } from "../law/vocab.ts";
import type { View } from "./address.ts";
import type { Preview } from "./engine.ts";
import { Lens, useTyping } from "./bencho/seek.tsx";
import { label } from "../law/label.ts";
import { PROMPT, Hint } from "./hint.tsx";
import { formerNameFor, isLawId, type LawNames, locate, nameOfLaw, rankLaws, splitScope, withScope } from "../law/locate.ts";
import { STATUSES } from "../law/absent.ts";
import { type Filter, lawsWithin } from "../law/search/filter.ts";
import { FilterFields } from "./filter.tsx";
import { Button, Collapse } from "./motion.tsx";
import type { Manifest } from "../law/manifest.ts";
import { bare } from "./statute.ts";
import { FormBadge, MUTED, reader } from "./ui.tsx";

const canParse = (words: string, law?: string) => {
  try {
    return Boolean(parseQuery(words, law));
  } catch {
    return false;
  }
};

const LAWS = 4;
const HITS = 4;
/** Long enough to skip the letters of a word being typed */
const DELAY_MS = 120;
/** A finger that moves farther than this does not mean to choose */
const TAP_DISTANCE = 10;

interface Suggestion {
  view: View;
  text: string;
  note?: string;
  kind: string;
  /** The law that it opens */
  law?: string;
}

export function SearchBox({ detail, input, hint, typed, setTyped, filter, manifest, lawNames, currentLaw, isHome, onFind, onOpen }: {
  input: RefObject<HTMLInputElement | null>;
  hint: RefObject<string>;
  typed: string;
  setTyped(text: string): void;
  filter?: Filter;
  /** The button for more conditions, where there is room for them */
  detail?: ReactNode;
  manifest?: Manifest;
  lawNames: LawNames[];
  currentLaw?: string;
  isHome: boolean;
  onFind(): void;
  onOpen(view: View): void;
}) {
  const [isOpen, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [isFocused, setFocused] = useState(false);
  const touch = useRef<{ clientX: number; clientY: number }>(undefined);
  const { isTyping, onType } = useTyping();
  const found = useSuggestions(useDeferredValue(typed), isOpen, lawNames, manifest, currentLaw, filter);
  const isShown = isOpen && found.length > 0;
  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const choose = (s: Suggestion) => {
    close();
    input.current?.blur();
    onOpen(s.view);
  };
  const { words } = splitScope(typed, lawNames);
  const regex = isRegex(words);
  return (
    // In front of the buttons below, which the open list covers
    <div className={`relative z-10 min-w-0 ${isHome ? "w-full" : "flex-1"}`} style={{ viewTransitionName: "search" }} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && close()}>
      <div className={`mx-auto flex items-center overflow-hidden rounded-full border border-neutral-300 bg-white transition-[border-color,box-shadow] duration-300 ease-out-quint focus-within:border-neutral-900 focus-within:ring-3 focus-within:ring-black/10 dark:border-neutral-600 dark:bg-neutral-800 dark:focus-within:border-neutral-400 dark:focus-within:ring-white/15 ${isHome ? "h-12 pr-2" : "h-10 pr-1.5"}`}>
        <button type="submit" aria-label="検索" title="検索"
          // The focus stays where it is, and with it the hint that this searches for
          onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
          className={`grid h-full shrink-0 cursor-pointer place-items-center rounded-full transition-colors duration-300 hover:text-black dark:hover:text-white ${isHome ? "w-11.5" : "w-10"} ${MUTED}`}>
          <Lens isTyping={isTyping} />
        </button>
        <div className="relative min-w-0 flex-1">
        {isHome && <Hint manifest={manifest} shown={hint} isFocused={isFocused} isHidden={Boolean(typed)} />}
        <input
          ref={input} id="place" value={typed} enterKeyHint="search" autoComplete="off" spellCheck={false} data-1p-ignore
          placeholder={isHome ? undefined : PROMPT} aria-label="条文番号またはキーワード"
          role="combobox" aria-expanded={isShown} aria-controls="suggestions" aria-autocomplete="list" aria-activedescendant={isShown && active >= 0 ? `suggestion-${active}` : undefined}
          className={`relative block w-full bg-transparent outline-none ${isHome ? "text-base" : ""} ${regex ? "font-mono" : ""}`}
          onChange={(e) => {
            onType();
            setTyped(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          // Not on focus: that also comes back with the window, when nobody asked for the list
          onClick={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape" && isShown) {
              e.preventDefault();
              close();
            } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && found.length + Number(!isOpen)) {
              e.preventDefault();
              setOpen(true);
              // One place before the first is the text itself
              const places = found.length + 1;
              setActive(((active + 1 + (e.key === "ArrowDown" ? 1 : -1) + places) % places) - 1);
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (isShown && found[active]) return choose(found[active]);
              close();
              onFind();
            }
          }}
        />
        </div>
        <button type="button" id="regex" aria-pressed={regex} aria-label="正規表現で検索" title="正規表現で検索（/ で囲む）"
          className={`shrink-0 cursor-pointer rounded-full px-3 py-1 font-mono text-sm transition-colors duration-300 ease-out-quint ${regex ? "bg-black text-white dark:bg-white dark:text-black" : `hover:text-black dark:hover:text-white ${MUTED}`}`}
          onClick={() => {
            const next = typed.slice(0, typed.length - words.length) + toggleRegex(words);
            setTyped(next);
            input.current?.focus();
            // Between the slashes, ready to go on typing
            if (!regex) setTimeout(() => input.current?.setSelectionRange(next.length - 1, next.length - 1));
          }}>.*</button>
        {detail}
      </div>
      <ul id="suggestions" role="listbox" aria-label="候補"
        className={`z-30 ${isHome ? "absolute inset-x-0 top-full mt-1" : "absolute inset-x-0 top-full mt-1 max-sm:fixed max-sm:inset-x-4 max-sm:top-13"} overflow-hidden rounded-3xl border border-neutral-200 bg-white p-1.5 text-left text-sm shadow-xl transition-[opacity,translate,visibility] duration-[280ms] ease-out-quint motion-reduce:translate-none dark:border-neutral-600 dark:bg-neutral-800 ${isShown ? "" : "pointer-events-none invisible -translate-y-1 opacity-0"}`}>
        {found.map((s, i) => (
          <li key={s.kind + s.text} id={`suggestion-${i}`} role="option" aria-selected={i === active}
            className={`flex cursor-pointer items-baseline gap-3 rounded-full px-4 py-2 transition-colors duration-100 ${i === active ? "bg-neutral-200 dark:bg-neutral-600" : ""}`}
            onPointerMove={(e) => e.pointerType !== "touch" && i !== active && setActive(i)}
            onPointerDown={(e) => e.pointerType !== "touch" && e.preventDefault()}
            // Safari on a phone takes the focus from the box before it sends a click, and the list is gone by then
            onTouchStart={(e) => void (touch.current = e.touches[0])}
            onTouchEnd={(e) => {
              const [from, to] = [touch.current, e.changedTouches[0]];
              if (!from || !to || Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) > TAP_DISTANCE) return;
              e.preventDefault();
              choose(s);
            }}
            onClick={() => choose(s)}>
            {s.law ? <FormBadge law={s.law} /> : <span className={`w-13 shrink-0 text-center text-xs ${MUTED}`}>{s.kind}</span>}
            <span className="min-w-0 truncate"><span className="font-medium">{s.text}</span>{s.note && <span className={`ml-2 ${MUTED}`}>{s.note}</span>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function useSuggestions(typed: string, isOpen: boolean, lawNames: LawNames[], manifest?: Manifest, currentLaw?: string, filter?: Filter): Suggestion[] {
  const text = typed.trim();
  const filterKey = JSON.stringify(filter);
  const within = useMemo(() => manifest && lawsWithin(filter, manifest.laws), [filterKey, manifest]);
  const scope = splitScope(text, lawNames);
  const regex = isRegex(scope.words);
  const lawName = (id: string) => manifest && nameOfLaw(manifest, id);
  const place = useMemo(() => {
    const at = manifest && text ? locate(text, lawNames, currentLaw) : "words";
    return typeof at === "object" && /\/(?:art|para|suppl)\//.test(at.iri) ? at.iri : undefined;
  }, [text, manifest]);
  const laws = useMemo(() => (text && !regex && !scope.law && !place ? rankLaws(text, lawNames).filter((id) => !within || within.has(id)).slice(0, LAWS) : []), [text, place, lawNames, within]);

  // What the worker has to look up: the article that was named, or articles with the words
  const [answer, setAnswer] = useState<{ text: string; preview?: Preview; hits?: Hit[] }>({ text: "" });
  const canSearch = !place && !regex && canParse(scope.words, scope.law);
  useEffect(() => {
    if (!isOpen || !manifest || (!place && !canSearch)) return;
    let isCurrent = true;
    const timer = setTimeout(async () => {
      const next = place
        ? { text, preview: await reader.ask({ type: "preview", iri: place }).catch(() => undefined) }
        : { text, hits: (await reader.ask({ type: "search", words: text, filter, from: 0 }).catch(() => undefined))?.hits };
      if (isCurrent) setAnswer(next);
    }, DELAY_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [text, filterKey, isOpen, manifest]);

  if (!text || !manifest) return [];
  const formerNote = (id: string) => {
    const former = manifest.laws[id] && formerNameFor(text, manifest.laws[id]);
    return former && `旧法令名：${former}`;
  };
  const statusOf = (id: string) => manifest.absent?.[id] && STATUSES[manifest.absent[id].status];
  const out: Suggestion[] = [];
  // Until the answer for these letters is there, the ones for the letters before stand in
  if (place && answer.preview?.iri === place) out.push({ view: { show: place }, text: label(place, lawName), note: bare(answer.preview.title) || answer.preview.text, kind: "条文" });
  for (const id of laws) out.push({ view: { show: `${BASE}law/${id}` }, text: lawName(id) ?? id, note: statusOf(id) ?? (isLawId(text) ? id : formerNote(id) ?? (/年/.test(text) ? manifest.laws[id]?.num : undefined)), kind: "法令", law: id });
  if (canSearch && answer.hits) {
    for (const h of answer.hits.slice(0, HITS)) {
      out.push({ view: { show: h.article, found: h.snippet }, text: label(h.article, lawName), note: `${bare(h.caption)} ${h.snippet.before}${h.snippet.match}${h.snippet.after}`.trim(), kind: "条文" });
    }
  }
  if (canSearch || regex) {
    const quoted = regex ? scope.words : `「${scope.words}」`;
    const law = scope.law ?? currentLaw;
    const name = law && (lawName(law) ?? law);
    if (law) out.push({ view: { words: withScope(law, name!, scope.words, lawNames), filter }, text: `${name}の中で${quoted}を含む条文`, kind: "検索" });
    if (!scope.law) out.push({ view: { words: text, filter }, text: `${quoted}を含む条文`, kind: "検索" });
  }
  return out;
}

export function SearchForm({ isHome, onSparql, isSparqlOpen, onFilter, ...box }: Parameters<typeof SearchBox>[0] & { onSparql?(): void; isSparqlOpen: boolean; onFilter(filter: Filter): void }) {
  const [isDetailed, setDetailed] = useState(false);
  return (
    <form role="search" className={isHome ? "flex w-full max-w-xl flex-wrap justify-center gap-x-3 gap-y-5" : "flex min-w-0 flex-1 items-center gap-2 sm:max-w-xl"}
      onSubmit={(e) => {
        e.preventDefault();
        box.onFind();
      }}>
      <SearchBox isHome={isHome} {...box} detail={isHome && (
        <button type="button" id="detail-toggle" aria-expanded={isDetailed} aria-label="詳細検索" title="詳細検索"
          className={`shrink-0 cursor-pointer rounded-full px-2.5 py-1.5 transition-colors duration-300 ease-out-quint ${isDetailed ? "bg-black text-white dark:bg-white dark:text-black" : `hover:text-black dark:hover:text-white ${MUTED}`}`}
          onClick={() => {
            // What is out of sight must not narrow the search
            if (isDetailed) onFilter({});
            setDetailed(!isDetailed);
          }}>
          <svg viewBox="0 0 16 16" aria-hidden className="size-4 fill-none stroke-current stroke-[1.5]"><path d="M1.5 5h6m4 0h3m-13 6h3m4 0h6" strokeLinecap="round" /><circle cx="9.5" cy="5" r="2" /><circle cx="6.5" cy="11" r="2" /></svg>
        </button>
      )} />
      {isHome && <div className="-mt-5 basis-full"><Collapse isOpen={isDetailed}><div className="px-4 pt-5"><FilterFields filter={box.filter ?? {}} manifest={box.manifest} onChange={onFilter} /></div></Collapse></div>}
      {isHome && onSparql && <Button aria-expanded={isSparqlOpen} onClick={onSparql}>SPARQLで検索</Button>}
    </form>
  );
}
