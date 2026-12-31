// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The button for the settings, and the window it opens
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Manifest } from "../law/manifest.ts";
import { canSort, type Order, ORDERS } from "../law/search/order.ts";
import { CloseButton } from "./motion.tsx";
import { change, type Size, SIZES, useSettings } from "./settings.ts";
import { Check, MUTED, SELECT } from "./ui.tsx";

const SIZE_NAMES: Record<Size, string> = { small: "小", normal: "標準", large: "大", huge: "特大" };
const CLOSE_MS = 300;

export function SettingsButton({ manifest, className = "" }: { manifest?: Manifest; className?: string }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <button type="button" id="settings" aria-label="設定" title="設定" aria-haspopup="dialog" onClick={() => setOpen(true)}
        className={`shrink-0 cursor-pointer rounded-full p-2 transition-colors duration-300 ease-out-quint hover:bg-neutral-100 hover:text-black dark:hover:bg-neutral-800 dark:hover:text-white ${MUTED} ${className}`}>
        <svg viewBox="0 0 24 24" aria-hidden className="size-5 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M10.3 3h3.4l.5 2.6 1.9 1.1 2.5-.9 1.7 3-2 1.7v2.2l2 1.7-1.7 3-2.5-.9-1.9 1.1-.5 2.6h-3.4l-.5-2.6-1.9-1.1-2.5.9-1.7-3 2-1.7v-2.2l-2-1.7 1.7-3 2.5.9 1.9-1.1Z" transform="translate(0 .4)" />
        </svg>
      </button>
      {isOpen && <Window title="設定" onClose={() => setOpen(false)}><Fields manifest={manifest} /></Window>}
    </>
  );
}

function Fields({ manifest }: { manifest?: Manifest }) {
  const { size, dim, ruby, order, light, daily, anniversary } = useSettings();
  return (
    <div className="space-y-5 text-sm">
      <Row title="本文の文字の大きさ">
        {(Object.keys(SIZES) as Size[]).map((s) => <Check key={s} name="size" isOn={s === size} onChange={() => change({ size: s })}><span style={{ fontSize: `${SIZES[s]}rem` }}>{SIZE_NAMES[s]}</span></Check>)}
      </Row>
      <Row title="本文の表示">
        <Check isOn={dim} onChange={(isOn) => change({ dim: isOn })}>かっこ書きを薄く</Check>
        <Check isOn={ruby} onChange={(isOn) => change({ ruby: isOn })}>ふりがな</Check>
      </Row>
      <Row title="検索結果のいつもの並び順">
        <select id="usual-order" aria-label="検索結果のいつもの並び順" className={SELECT} value={order ?? ""} onChange={(e) => change({ order: (e.target.value || undefined) as Order | undefined })}>
          <option value="">おすすめ順</option>
          {Object.entries(ORDERS).filter(([key]) => !manifest || canSort(key as Order, manifest.laws)).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </Row>
      <Row title="検索から開いた条文">
        <Check isOn={light} onChange={(isOn) => change({ light: isOn })}>一致した場所を光らせる</Check>
      </Row>
      <Row title="トップページ">
        <Check id="show-daily" isOn={daily} onChange={(isOn) => change({ daily: isOn })}>今日の法律</Check>
        <Check id="show-anniversary" isOn={anniversary} onChange={(isOn) => change({ anniversary: isOn })}>今日と同じ月日に公布された法令</Check>
      </Row>
    </div>
  );
}

const Row = ({ title, children }: { title: string; children: ReactNode }) => (
  <div role="group" aria-label={title} className="space-y-2">
    <p aria-hidden className="font-medium">{title}</p>
    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">{children}</div>
  </div>
);

/** Springs up in the middle of the page, and goes without a bounce */
function Window({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isClosing, setClosing] = useState(false);
  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    if (!isClosing) return;
    // Closing the element gives the focus back to the button
    const timer = setTimeout(() => dialog.current?.close(), CLOSE_MS);
    return () => clearTimeout(timer);
  }, [isClosing]);
  const close = () => setClosing(true);
  return (
    <dialog ref={dialog} aria-label={title} onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === e.currentTarget && close()}
      className={`m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl bg-white text-left text-neutral-900 shadow-2xl transition-[scale,opacity] backdrop:bg-black/50 backdrop:transition-opacity backdrop:duration-300 motion-reduce:scale-100 dark:border dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 starting:scale-70 starting:opacity-0 starting:backdrop:opacity-0 ${isClosing ? "scale-70 opacity-0 duration-300 ease-out backdrop:opacity-0" : "[transition-duration:750ms,500ms] [transition-timing-function:var(--ease-out-elastic-half),var(--ease-out-quint)]"}`}>
      <div className="space-y-5 p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <CloseButton onClick={close} />
        </div>
        {children}
      </div>
    </dialog>
  );
}
