// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Shows the text of an article while the pointer or keyboard focus is on a link to it
import { type FocusEvent, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Preview } from "./engine.ts";
import { STATUSES } from "../law/absent.ts";
import { lawIdOf } from "../law/label.ts";
import { IriLink, LINE, reader, useSite } from "./ui.tsx";

/** In running text the reader aims at a link; in a list the pointer often just passes over it */
const DELAY_MS = 150;
const LIST_DELAY_MS = 300;
const GAP = 8;
/** Time to get from the link to the box */
const LEAVE_MS = 300;

const WARNINGS: Record<string, string> = {
  suppl: "附則制定時の条番号。現行の条文とは異なる可能性あり",
  otherVersion: "参照先は改正前などの別の版。表示は現行法令の同じ番号の条文で、内容が異なる可能性あり",
};

interface Shown {
  link: HTMLElement;
  targets: string[];
  dated?: string;
  found?: Preview;
}

/** Links inside with `data-targets` get a preview: beside a list with `data-preview-side`, else below the link */
export function PreviewArea({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown>();
  const box = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLElement>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** After a click the page changes under a pointer that rests; what comes to lie there was not pointed at */
  const isResting = useRef(false);

  const isOpen = () => box.current !== null && "open" in box.current.dataset;
  const isInside = (e: { target: EventTarget | null }) => e.target instanceof Node && Boolean(box.current?.contains(e.target));

  // The text stays while the box fades out
  const hide = () => {
    clearTimeout(timer.current);
    clearTimeout(leaving.current);
    current.current = undefined;
    delete box.current?.dataset.open;
  };
  const leave = () => {
    // Nothing is on the screen yet, and nothing should come up now
    if (!isOpen()) return hide();
    clearTimeout(timer.current);
    clearTimeout(leaving.current);
    leaving.current = setTimeout(hide, LEAVE_MS);
  };
  const stay = () => {
    clearTimeout(leaving.current);
    // Drop the links that were passed on the way to the box
    clearTimeout(timer.current);
    current.current = shown?.link;
  };
  const start = (link: HTMLElement) => {
    clearTimeout(leaving.current);
    if (link === current.current && isOpen()) return;
    clearTimeout(timer.current);
    current.current = link;
    timer.current = setTimeout(async () => {
      const targets = link.dataset.targets!.split(" ");
      const found = await reader.ask({ type: "preview", iri: targets[0]! }).catch(() => undefined);
      if (current.current === link && link.isConnected) setShown({ link, targets, dated: link.dataset.dated, found });
    }, link.closest("[data-preview-side]") ? LIST_DELAY_MS : DELAY_MS);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    const onScroll = (e: Event) => !isInside(e) && hide();
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });
    document.addEventListener("keydown", onKey);
    return () => {
      hide();
      document.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!shown || !el) return;
    if (!("open" in el.dataset)) {
      // Opening it again puts it above a dialog that has opened since
      if (el.matches(":popover-open")) el.hidePopover();
      el.showPopover();
    }
    // A link can wrap over two lines; stay next to its first one
    const at = shown.link.getClientRects()[0] ?? shown.link.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = el;
    const list = shown.link.closest<HTMLElement>("[data-preview-side]");
    const edge = list?.getBoundingClientRect();
    let [x, y] = [at.left, at.bottom + GAP];
    if (edge && list!.dataset.previewSide === "right" && edge.right + GAP + w < innerWidth) [x, y] = [edge.right + GAP, at.top];
    else if (edge && list!.dataset.previewSide === "left" && edge.left - GAP - w > 0) [x, y] = [edge.left - GAP - w, at.top];
    else if (y + h > innerHeight && at.top - GAP - h > 0) y = at.top - GAP - h;
    el.style.left = `${Math.max(GAP, Math.min(x, innerWidth - w - GAP))}px`;
    el.style.top = `${Math.max(GAP, Math.min(y, innerHeight - h - GAP))}px`;
    // Measuring above also made the browser note the closed state, so this fades in
    el.dataset.open = "";
  }, [shown]);

  const linkOf = (e: PointerEvent | FocusEvent) => (e.target as Element).closest<HTMLElement>("a[data-targets]");
  const point = (e: PointerEvent) => {
    if (e.pointerType === "touch") return; // a tap opens the provision
    if (isInside(e)) return stay();
    const link = linkOf(e);
    if (link) start(link);
    else leave();
  };
  return (
    <div
      onPointerOver={(e) => !isResting.current && point(e)}
      onPointerMove={(e) => {
        if (!isResting.current) return;
        isResting.current = false;
        point(e);
      }}
      onPointerLeave={leave}
      onFocus={(e) => {
        const link = linkOf(e);
        if (link?.matches(":focus-visible")) start(link);
      }}
      onBlur={(e) => linkOf(e) && hide()}
      // Text in the box can be selected; its link leads away
      onClick={(e) => {
        if (isInside(e) && !(e.target as Element).closest("a")) return;
        isResting.current = true;
        hide();
      }}
    >
      {children}
      <div ref={box} popover="manual" data-references role="status" id="preview"
        className="pointer-events-none inset-auto m-0 w-max max-w-[min(28rem,calc(100vw-1rem))] overflow-visible bg-transparent p-0 text-inherit opacity-0 transition-opacity duration-300 ease-out-quint data-open:pointer-events-auto data-open:opacity-100">
        {shown && <PreviewText shown={shown} />}
      </div>
    </div>
  );
}

function PreviewText({ shown: { targets, found, dated } }: { shown: Shown }) {
  const { nameOf, manifest } = useSite();
  const id = lawIdOf(targets[0]!) ?? "";
  const absent = manifest.absent?.[id];
  return (
    <div className="max-h-[min(24rem,calc(100dvh-1rem))] overflow-y-auto overscroll-contain rounded-2xl border border-neutral-200 bg-white px-5 py-4 text-sm shadow-xl dark:border-neutral-600 dark:bg-neutral-800">
      <strong><IriLink iri={targets[0]!} hasPreview={false} className="underline-offset-4 hover:underline">{nameOf(targets[0]!)}</IriLink>{targets.length > 1 && ` ほか${targets.length - 1}か所`}</strong> {found?.title}
      <p className="mt-1 whitespace-pre-line">{found?.text ?? (manifest.laws[id] ? "現行法令に該当する条文なし" : absent ? `${STATUSES[absent.status]}の法令（本文は未収録）` : "本文は未収録")}</p>
      {dated && <p className={`mt-3 border-t pt-3 font-semibold ${LINE}`}>注意：{WARNINGS[dated]}</p>}
    </div>
  );
}
