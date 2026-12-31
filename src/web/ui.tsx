// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// What every part of the page shares: the worker, names of laws, links and small pieces
import { type AnchorHTMLAttributes, createContext, type MouseEvent, type ReactNode, use, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Snippet } from "../law/search/doc.ts";
import { hrefOf, type View } from "./address.ts";
import { Cancelled, Client } from "./client.ts";
import { label } from "../law/label.ts";
import { formOf, issuersOf, type Rank } from "../law/form.ts";
import { nameOfLaw } from "../law/locate.ts";
import { Button } from "./motion.tsx";
import type { Manifest } from "../law/manifest.ts";
import type { Answers, Request } from "./protocol.ts";

/** Texts and keyword search */
export const reader = new Client();
/** SPARQL. It needs the links of every law, which take seconds to load; reading must not wait for that. */
export const graph = new Client();
/** Regular expressions. A slow one can be stopped without stopping the rest. */
export const scanner = new Client();
const clientFor = (type: Request["type"]) => (type === "query" ? graph : reader);

export const useProgress = (client: Client) => useSyncExternalStore(client.subscribe, () => client.progress);

export const messageOf = (e: unknown) => (e instanceof Cancelled ? "中止" : (e as Error).message);

interface Answer<T> {
  key: string;
  value?: T;
  error?: string;
}
/** Asks the worker. While a new answer is on its way, the previous one stays with `isLoading` set. */
export function useAnswer<T extends Request["type"]>(req: Request & { type: T }) {
  const key = JSON.stringify(req);
  const [answer, setAnswer] = useState<Answer<Answers[T]>>({ key: "" });
  useEffect(() => {
    let isCurrent = true;
    clientFor(req.type).ask<T>(JSON.parse(key)).then(
      (value) => isCurrent && setAnswer({ key, value }),
      (e) => isCurrent && setAnswer({ key, error: messageOf(e) }),
    );
    return () => void (isCurrent = false);
  }, [key]);
  return { value: answer.value, error: answer.error, isLoading: answer.key !== key };
}

interface Site {
  manifest: Manifest;
  /** `isReference` offers a way back from there */
  open(view: View, isReference?: boolean): void;
}
/** Empty until the list of laws has arrived */
export const SiteContext = createContext<Site | undefined>(undefined);
export function useSite() {
  const site = use(SiteContext)!;
  const lawName = (id: string) => nameOfLaw(site.manifest, id);
  return {
    ...site,
    lawName,
    namesOf: (id: string) => site.manifest.laws[id]?.names ?? [lawName(id) ?? []].flat(),
    nameOf: (iri: string) => label(iri, lawName),
  };
}

/** Lets the browser handle clicks that open a new tab */
export const isPlainClick = (e: MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

export const LINK = "underline decoration-neutral-300 underline-offset-4 transition-colors hover:decoration-current dark:decoration-neutral-600 dark:hover:decoration-current";
export const MUTED = "text-neutral-500 dark:text-neutral-400";
export const LINE = "border-neutral-200 dark:border-neutral-700";
export const SELECT = "cursor-pointer rounded-full border border-neutral-300 bg-white px-3 py-1.5 transition-colors hover:border-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:hover:border-neutral-400";
/** The higher the law, the stronger the badge */
const BADGE: Record<Rank, string> = {
  act: "border-transparent bg-neutral-900 text-white dark:bg-neutral-100 dark:text-black",
  order: "border-transparent bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-neutral-100",
  rule: "border-neutral-300 text-neutral-600 dark:border-neutral-600 dark:text-neutral-300",
};
/** Whether a law is an act, a cabinet order and so on. All are as wide, so that names below each other line up. */
export function FormBadge({ law, className = "" }: { law: string; className?: string }) {
  const { manifest } = useSite();
  const form = formOf((manifest.laws[law] ?? manifest.absent?.[law])?.num ?? "");
  return form && <span data-form={form.rank} className={`inline-block w-13 shrink-0 rounded-full border py-0.5 text-center text-xs leading-none font-medium whitespace-nowrap ${BADGE[form.rank]} ${className}`}>{form.name}</span>;
}
/** Who issued an order or a rule, each with a link to all that they issued */
export function Issuers({ num }: { num: string }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {issuersOf(num).map((issuer) => (
        <li key={issuer}><ViewLink view={{ filter: { kinds: ["ministerial", "rule"], issuers: [issuer] } }} title={`${issuer}の府省令・規則の一覧`}
          className="inline-block rounded-full border border-neutral-300 px-2.5 py-0.5 text-xs transition-colors hover:border-neutral-900 hover:bg-neutral-100 dark:border-neutral-600 dark:hover:border-neutral-400 dark:hover:bg-neutral-800">{issuer}</ViewLink></li>
      ))}
    </ul>
  );
}
/** A link to anything the page can show */
export function ViewLink({ view, className = LINK, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { view: View }) {
  const { open } = useSite();
  return (
    <a {...rest} href={hrefOf(view)} className={className} onClick={(e) => {
      if (!isPlainClick(e)) return;
      e.preventDefault();
      open(view, Boolean(e.currentTarget.closest("[data-references]")));
    }}>{children}</a>
  );
}
/** A line of a list that lights up under the pointer */
export const ROW = "rounded-xl transition-colors duration-300 ease-out-quint hover:bg-neutral-100 dark:hover:bg-neutral-800";
/** Short enough to preview: not a whole law or chapter */
export const HAS_TEXT = /\/(?:art|para)\//;
export function IriLink({ iri, found, children, className = LINK, hasPreview = true, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & {
  iri: string;
  /** What a search found there */
  found?: Snippet;
  /** Show the text of an article while the pointer is on its link */
  hasPreview?: boolean;
}) {
  const { nameOf } = useSite();
  return (
    <ViewLink data-targets={hasPreview && HAS_TEXT.test(iri) ? iri : undefined} {...rest} view={{ show: iri, found }} className={className}>
      {children ?? nameOf(iri)}
    </ViewLink>
  );
}

/** What is being waited for, beside a turning ring */
export function Loading({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" />
      <span>{children}</span>
    </span>
  );
}

export function SnippetText({ snippet: s, children }: { snippet: Snippet; children?: ReactNode }) {
  return (
    <p className="wrap-anywhere">
      {children}
      {s.before}
      <mark className="rounded-sm bg-black px-0.5 text-white dark:bg-white dark:text-black">{s.match}</mark>
      {s.after}
    </p>
  );
}

const COPY = { done: { name: "コピー済み", sign: "m3 8.5 3.5 3.5L13 4.5" }, failed: { name: "コピーに失敗", sign: "m4 4 8 8M12 4l-8 8" } };
/** Safari allows this only right after the click, so a text that is still being made goes in as a promise */
const write = async (text: string | Promise<string>) => (typeof text === "string"
  ? navigator.clipboard.writeText(text)
  : navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]));
/** The words roll up to make room for what came of it, and back down. All of them hold the width, so nothing beside the button moves. */
export function CopyButton({ text, children }: { text: () => string | Promise<string>; children: ReactNode }) {
  const [state, setState] = useState<"idle" | keyof typeof COPY>("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const copy = async () => {
    const next = await write(text()).then(() => "done" as const, () => "failed" as const);
    setState(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 1500);
  };
  const outcome = (key: keyof typeof COPY) => words(key, (
    <span className="flex items-center gap-1">
      {/* Drawn once the words have come up. The sign says it without the colour. */}
      <svg viewBox="0 0 16 16" aria-hidden className={`-ml-1 size-4 shrink-0 fill-none stroke-current stroke-2 transition-[stroke-dashoffset] duration-300 ease-out-quint [stroke-dasharray:1] ${key === state ? "delay-150" : "[stroke-dashoffset:1]"}`} strokeLinecap="round" strokeLinejoin="round"><path pathLength={1} d={COPY[key].sign} /></svg>
      {COPY[key].name}
    </span>
  ));
  const words = (key: typeof state, content: ReactNode) => (
    <span key={key} aria-hidden={key !== state} className={`[grid-area:1/1] transition-[translate,opacity] duration-500 ease-out-quint motion-reduce:translate-none ${key === state ? "" : `opacity-0 ${key === "idle" ? "-translate-y-full" : "translate-y-full"}`}`}>{content}</span>
  );
  return (
    <Button look={state === "idle" ? "plain" : state} onClick={copy}>
      <span className="-my-1.5 grid justify-items-center overflow-hidden py-1.5">{words("idle", children)}{outcome("done")}{outcome("failed")}</span>
    </Button>
  );
}

/** A checkbox, or with `name` one of several radio buttons, and its words */
export const Check = ({ id, name, isOn, onChange, title, children }: { id?: string; name?: string; isOn: boolean; onChange(isOn: boolean): void; title?: string; children: ReactNode }) => (
  <label title={title} className="flex cursor-pointer items-baseline gap-1.5">
    <input id={id} type={name ? "radio" : "checkbox"} name={name} checked={isOn} onChange={(e) => onChange(e.target.checked)} className="size-4 cursor-pointer self-center accent-neutral-900 dark:accent-neutral-100" />
    {children}
  </label>
);
