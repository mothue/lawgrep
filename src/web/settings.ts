// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// What the reader likes, kept in this browser
import { useSyncExternalStore } from "react";
import { isOrder, type Order } from "../law/search/order.ts";

export const SIZES = { small: 0.9, normal: 1, large: 1.2, huge: 1.4 };
export type Size = keyof typeof SIZES;

export interface Settings {
  /** Of the text of the law */
  size: Size;
  /** Text in brackets is lighter */
  dim: boolean;
  /** Readings above the characters */
  ruby: boolean;
  /** Of results whose address names no order; undefined for the best first */
  order?: Order;
  /** A light runs over what a search found */
  light: boolean;
  /** The law of the day on the first page */
  daily: boolean;
  /** A law promulgated on this day of an earlier year, there as well */
  anniversary: boolean;
}

/** Other sites can share this storage, as it belongs to all of mothue.github.io. index.html brings older names over. */
const PREFIX = "lawgrep:";

export function settingsIn(get: (name: string) => string | null): Settings {
  const [size, order] = [get("size"), get("order")];
  return {
    size: size && Object.hasOwn(SIZES, size) ? (size as Size) : "normal",
    dim: get("dim") !== "off",
    ruby: get("ruby") !== "off",
    order: isOrder(order) ? order : undefined,
    light: get("light") !== "off",
    daily: get("daily") === "on",
    anniversary: get("anniversary") === "on",
  };
}

const read = () => settingsIn((name) => localStorage.getItem(PREFIX + name));
let current: Settings | undefined;
const listeners = new Set<() => void>();

/** Reads them again, and tells the page */
export function refresh() {
  current = read();
  document.documentElement.style.setProperty("--statute-scale", String(SIZES[current.size]));
  for (const listener of listeners) listener();
}

export function change(next: Partial<Settings>) {
  for (const [name, value] of Object.entries(next)) {
    if (value === undefined) localStorage.removeItem(PREFIX + name);
    else localStorage.setItem(PREFIX + name, typeof value === "boolean" ? (value ? "on" : "off") : value);
  }
  refresh();
}

export const settings = () => (current ??= read());
export const useSettings = () => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}, settings);
