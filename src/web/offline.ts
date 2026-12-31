// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// What makes the published site an app on a phone: its name and icon, and which files it keeps

/** Path below the site → its hash, as `integrity` wants it */
export type AppFiles = Record<string, string>;

/** A law takes two files, its text and who cites it. The typeface takes up to 126. */
export const KEPT_FILES = 500;
/** Files that are kept once they were read */
export const isKept = (path: string) => /^(?:data\/(?:laws|cited)|files)\/[^/]+$/.test(path);

export const ICON_SIZES = [180, 192, 512];

export const appManifest = (description: string) => ({
  name: "lawgrep",
  short_name: "lawgrep",
  description,
  lang: "ja",
  id: "./",
  start_url: "./",
  scope: "./",
  display: "standalone",
  background_color: "#ffffff",
  theme_color: "#ffffff",
  // The letter stays clear of the edges, so systems may cut the icon to any shape
  icons: ICON_SIZES.filter((size) => size !== 180).flatMap((size) =>
    ["any", "maskable"].map((purpose) => ({ src: `icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose }))),
});

/** Short, as 100,000 pages carry it */
export const withApp = (html: string) =>
  html.replace("</head>", () => '<link rel="manifest" href="app.webmanifest"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="icon-180.png"></head>');

/** Only the published site has the file. On a computer of one's own, it would stay at a port that other projects use too. */
export function register() {
  if (process.env.REMOTE !== "e-gov" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register(new URL("sw.js", document.baseURI)).catch((e) => console.warn("Offline use is not available:", e));
}
