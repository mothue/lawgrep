// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// What every part of the page shares: the worker, names of laws, links and small pieces
import { type AnchorHTMLAttributes, createContext, type MouseEvent, type ReactNode, use, useEffect, useState, useSyncExternalStore } from "react";
import type { Snippet } from "../law/search/doc.ts";
import { hrefOf, type View } from "./address.ts";
import { Cancelled, Client } from "./client.ts";
import { label } from "../law/label.ts";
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
export function IriLink({ iri, children, className = LINK, hasPreview = true, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & {
  iri: string;
  /** Show the text of an article while the pointer is on its link */
  hasPreview?: boolean;
}) {
  const { nameOf } = useSite();
  return (
    <ViewLink data-targets={hasPreview && HAS_TEXT.test(iri) ? iri : undefined} {...rest} view={{ show: iri }} className={className}>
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

export function CopyButton({ text, children }: { text: () => string; children: ReactNode }) {
  const [state, setState] = useState<string>();
  const copy = async () => {
    setState(await navigator.clipboard.writeText(text()).then(() => "コピー済み", () => "コピーに失敗"));
    setTimeout(() => setState(undefined), 1500);
  };
  return <Button onClick={copy}>{state ?? children}</Button>;
}

/** A checkbox, or with `name` one of several radio buttons, and its words */
export const Check = ({ id, name, isOn, onChange, title, children }: { id?: string; name?: string; isOn: boolean; onChange(isOn: boolean): void; title?: string; children: ReactNode }) => (
  <label title={title} className="flex cursor-pointer items-baseline gap-1.5">
    <input id={id} type={name ? "radio" : "checkbox"} name={name} checked={isOn} onChange={(e) => onChange(e.target.checked)} className="size-4 cursor-pointer self-center accent-neutral-900 dark:accent-neutral-100" />
    {children}
  </label>
);
