// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import type { Answers, Message, Request } from "./protocol.ts";

export class Cancelled extends Error {}

/** Talks to one worker, and replaces it when a query has to be stopped */
export class Client {
  /** What the worker is loading, or was the last time it loaded something */
  progress = "";
  private listeners = new Set<() => void>();
  private worker?: Worker;
  private waiting = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  private nextId = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  ask<T extends Request["type"]>(req: Request & { type: T }): Promise<Answers[T]> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.worker ??= this.spawn();
      this.worker.postMessage({ ...req, id });
    });
  }

  /** Oxigraph cannot be interrupted, so stop the whole worker. The new one reloads the data. */
  cancel() {
    this.worker?.terminate();
    this.worker = this.spawn();
    this.fail(new Cancelled());
  }

  private fail(error: Error) {
    const all = [...this.waiting.values()];
    this.waiting.clear();
    for (const w of all) w.reject(error);
  }

  private spawn() {
    const worker = new Worker(new URL("worker.js", document.baseURI), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.type === "progress") {
        this.progress = data.text;
        for (const l of this.listeners) l();
        return;
      }
      const w = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if (data.type === "answer") w?.resolve(data.value as never);
      else w?.reject(new Error(data.message));
    };
    worker.onerror = (e) => this.fail(new Error(e.message || "検索エンジンの起動に失敗"));
    return worker;
  }
}
