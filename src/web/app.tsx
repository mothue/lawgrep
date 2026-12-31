// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The page as a whole: its address, the search box and what is shown
// The typeface of the statutes. It comes in small files, and the browser takes only those it needs.
import "@fontsource-variable/noto-sans-jp/index.css";
import "@fontsource-variable/noto-sans/index.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BASE } from "../law/vocab.ts";
import { AboutPage, EGOV, LICENSE } from "./about.tsx";
import { type Back, backAfter, hrefOf, isFirstPage, type View, viewInUrl, viewOf } from "./address.ts";
import { dateOf, label, lawIdOf } from "../law/label.ts";
import type { Snippet } from "../law/search/doc.ts";
import { lawNamesOf, locate, nameOfLaw } from "../law/locate.ts";
import { showFound } from "./found.ts";
import { HistoryPage } from "./history.tsx";
import { type Filter, isEmpty } from "../law/search/filter.ts";
import type { Manifest } from "../law/manifest.ts";
import { ProvisionPage } from "./provision.tsx";
import { citedByQuery, SAMPLES } from "./samples.ts";
import { SearchPage } from "./search.tsx";
import { Sparql, useSparql } from "./sparql.tsx";
import { Button, Collapse, morph } from "./motion.tsx";
import { register } from "./offline.ts";
import { PreviewArea } from "./preview.tsx";
import { SettingsButton } from "./preferences.tsx";
import { refresh, settings, useSettings } from "./settings.ts";
import { SearchForm } from "./searchbox.tsx";
import { ThemeButton } from "./theme.tsx";
import { IriLink, isPlainClick, LINE, LINK, Loading, MUTED, reader, SiteContext, useProgress } from "./ui.tsx";

// What is shown and the query live in the URL, so a link reproduces the screen
const readUrl = () => viewOf(location.href);
// Links of the first version, #show=law/…, turn into the address that can be shared
if (location.hash.startsWith("#show=")) history.replaceState(history.state, "", hrefOf(readUrl()));
/** `from` names the page when a reference in it was followed */
function writeUrl(view: View & { q?: string }, from?: string) {
  if (hrefOf(view) === hrefOf(readUrl())) return;
  // Remember where the reader was, for the way back
  const back: Back | undefined = from ? { name: from, steps: 1 } : backAfter(readUrl(), view, history.state?.back);
  history.replaceState({ ...history.state, y: scrollY }, "");
  history.pushState({ back }, "", hrefOf(view));
}
// Texts arrive after the page has changed, so the browser cannot do this by itself
history.scrollRestoration = "manual";

/** Hidden for now, as it is seldom used */
const SHOWS_SPARQL_BUTTON: boolean = false;

// Before anything is drawn, and again when they change in another tab
refresh();
addEventListener("storage", refresh);

function App() {
  const { order: usualOrder } = useSettings();
  const [manifest, setManifest] = useState<Manifest>();
  const [failure, setFailure] = useState("");
  const [view, setView] = useState<View>(readUrl);
  const [typed, setTyped] = useState(view.words ?? "");
  /** What is chosen on the first page, before the search */
  const [draft, setDraft] = useState<Filter>({});
  const [notice, setNotice] = useState("");
  const [isWaiting, setWaiting] = useState(false);
  const [isSparqlOpen, setSparqlOpen] = useState(false);
  const progress = useProgress(reader);
  const sparql = useSparql((q) => writeUrl({ ...view, q }));
  const input = useRef<HTMLInputElement>(null);
  const hint = useRef("");
  /** Where to scroll once the next page is there: back to a place, or to the part that was asked for */
  const place = useRef<number>(undefined);
  /** What to point at on the next page, and what stops that when the page changes */
  const found = useRef<Snippet>(undefined);
  const pointing = useRef<AbortController>(undefined);

  const lawName = (id: string) => manifest && nameOfLaw(manifest, id);
  const lawNames = useMemo(() => (manifest ? lawNamesOf(manifest) : []), [manifest]);
  const isHome = isFirstPage(view);
  const filter = !isHome ? view.filter : isEmpty(draft) ? undefined : draft;
  // A link with a query still opens the editor, and then the button is there to close it
  const hasSparqlButton = SHOWS_SPARQL_BUTTON || isSparqlOpen;

  const point = (snippet: Snippet) => {
    pointing.current?.abort();
    pointing.current = new AbortController();
    void showFound(snippet, pointing.current.signal, settings().light);
  };
  const show = (next: View) => {
    pointing.current?.abort();
    found.current = next.found;
    const change = () => {
      setView(next);
      setDraft({});
      setNotice("");
      if (next.words) setTyped(next.words);
      else if (!next.show) setTyped("");
      // Stay out of the way of the text, unless there are results to come back to
      if (!sparql.table) setSparqlOpen(false);
    };
    if (isHome === isFirstPage(next)) change();
    else morph(change);
  };
  const open = (next: View, isReference = false) => {
    writeUrl(next, isReference && view.show ? label(view.show, lawName) : undefined);
    place.current = undefined;
    show(next);
    // The page is there already, and will not say so again
    if (next.found && next.show === view.show && !view.history) point(next.found);
  };
  const onShown = () => {
    scrollTo(0, place.current ?? 0);
    if (place.current !== undefined) return;
    if (found.current) return point(found.current);
    const part = document.querySelector("[data-focus]");
    if (part && part.getBoundingClientRect().top > innerHeight * 0.6) part.scrollIntoView();
  };

  useEffect(() => {
    reader.ask({ type: "ready" }).then((m) => {
      setManifest(m);
      const { q } = readUrl();
      if (!q) return;
      sparql.setOwn(q);
      setSparqlOpen(true);
      void sparql.run(q);
    }, (e: Error) => setFailure(e.message));
  }, []);
  useEffect(() => {
    const onPop = () => {
      const { q, ...next } = readUrl();
      if (q) sparql.setOwn(q);
      place.current = history.state?.y ?? 0;
      show(next);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  });
  useEffect(() => {
    if (isHome) scrollTo(0, 0);
    const name = view.show ? `${label(view.show, lawName)}${view.history ? "の改正履歴" : ""}` : view.about ? "このページについて" : view.words ?? (view.filter && "詳細検索");
    document.title = name ? `${name} - lawgrep` : "lawgrep";
  }, [view, manifest]);

  // The first page opens without the focus in the box, to show the hints. Typing starts there all the same.
  useEffect(() => {
    if (!isHome) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target as Element).closest?.("input, textarea, [contenteditable]")) input.current?.focus();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [isHome]);

  const find = () => {
    const text = typed.trim() || (filter ? "" : hint.current);
    if (!text && !filter) return;
    setTyped(text);
    // People type before the data has arrived; go there as soon as it has
    if (!manifest) return setWaiting(true);
    setWaiting(false);
    if (!text) return open({ filter });
    const pasted = viewInUrl(text);
    if (pasted) return open(pasted);
    const target = locate(text, lawNames, view.show ? lawIdOf(view.show) : undefined);
    // Who narrows the search wants a list, unless it is one article that was named
    if (target === "words" || (filter && typeof target === "object" && !/\/(?:art|para|suppl)\//.test(target.iri))) open({ words: text, filter });
    else if (target !== "unknown") open({ show: target.iri });
    else setNotice(`「${text}」に該当する法令なし`);
  };
  useEffect(() => {
    if (manifest && isWaiting) find();
  }, [manifest]);

  const form = (
    <SearchForm input={input} hint={hint} typed={typed} setTyped={setTyped} filter={filter} onFilter={setDraft} manifest={manifest} lawNames={lawNames} isHome={isHome}
      currentLaw={view.show ? lawIdOf(view.show) : undefined} onFind={find} onOpen={open}
      isSparqlOpen={isSparqlOpen} onSparql={hasSparqlButton ? () => setSparqlOpen(!isSparqlOpen) : undefined} />
  );
  const logo = (
    <a href="#" className="inline-block shrink-0" style={{ viewTransitionName: "logo" }} onClick={(e) => {
      if (!isPlainClick(e)) return;
      e.preventDefault();
      open({});
    }}>lawgrep</a>
  );
  const editor = manifest && (
    <Sparql sparql={sparql} suggestion={view.show ? citedByQuery(view.show) : SAMPLES[0]!.query.trimEnd()}
      linkTo={(q) => new URL(hrefOf({ ...view, q }), document.baseURI).href} />
  );

  const page = (
    <div className="flex min-h-dvh flex-col">
      {isHome && (
        <>
          <div aria-hidden className="fixed inset-0 -z-10 bg-[radial-gradient(circle,currentColor_1px,transparent_1px)] mask-[radial-gradient(ellipse_60%_100%_at_top,transparent_60%,black)] bg-size-[1.5rem_1.5rem] text-neutral-300 dark:text-neutral-700" />
          <div className="absolute top-2.5 right-2 flex sm:right-4"><ThemeButton /><SettingsButton manifest={manifest} /></div>
        </>
      )}
      {!isHome && (
        <header className={`sticky top-0 z-20 border-b bg-white dark:bg-neutral-900 ${LINE}`}>
          <div className="mx-auto flex h-14 max-w-screen-2xl items-center gap-3 px-4 sm:gap-6"><span className="font-semibold">{logo}</span>{form}<div className="ml-auto flex max-sm:-mx-2"><ThemeButton /><SettingsButton manifest={manifest} /></div></div>
        </header>
      )}
      <main className="mx-auto w-full max-w-screen-2xl flex-1 px-4">
        {isHome && (
          <div className={`flex flex-col items-center gap-6 transition-[padding] duration-500 ease-out-quint motion-reduce:transition-none ${isSparqlOpen ? "pt-[6vh]" : "pt-[24vh]"}`}>
            {/* As wide as the page, and a tall line: a selection that starts outside of the line begins at its wrong end */}
            <h1 className="-my-[0.5em] w-full text-center text-4xl leading-[2] font-semibold tracking-tight sm:text-5xl">{logo}</h1>
            {form}
            <p id="scope" className={`text-sm ${MUTED}`}>{manifest && scopeOf(manifest)}</p>
            {manifest && manifest.preload.length > 0 && (
              <p className={`flex flex-wrap justify-center gap-x-3 text-sm ${MUTED}`}>収録：{manifest.preload.map((id) => <IriLink key={id} iri={`${BASE}law/${id}`} />)}</p>
            )}
          </div>
        )}
        <p role="status" className={failure || notice ? "py-3 text-center font-semibold" : `text-center ${MUTED}`}>{failure || notice || (!manifest && <Loading>{progress}</Loading>)}</p>
        {manifest && view.show && view.history && <HistoryPage iri={view.show} revision={view.history === "all" ? undefined : view.history} onShown={onShown} />}
        {manifest && view.show && !view.history && <ProvisionPage iri={view.show} onShown={onShown} />}
        {view.about && <AboutPage manifest={manifest} onShown={onShown} />}
        {manifest && !view.show && !view.about && !isHome && <SearchPage key={`${hrefOf(view)} ${view.order ? "" : usualOrder}`} usual={usualOrder} words={view.words ?? ""} filter={view.filter} order={view.order} lawNames={lawNames} onShown={onShown} />}
        {isHome ? <Collapse isOpen={isSparqlOpen}><div className="py-8">{editor}</div></Collapse> : hasSparqlButton && (
          <section className={`border-t py-4 ${LINE}`}>
            <Button id="sparql-toggle" aria-expanded={isSparqlOpen} onClick={() => setSparqlOpen(!isSparqlOpen)}>
              {view.show ? "参照元をSPARQLで検索" : "SPARQLで検索"}
            </Button>
            <Collapse isOpen={isSparqlOpen}><div className="pt-4">{editor}</div></Collapse>
          </section>
        )}
      </main>
      <footer className={`mx-auto w-full max-w-screen-2xl px-4 py-6 text-center text-xs leading-relaxed ${MUTED}`}>
        {process.env.VERSION} Ref: {EGOV}（{LICENSE}） <a className={LINK} href={hrefOf({ about: true })} onClick={(e) => {
          if (!isPlainClick(e)) return;
          e.preventDefault();
          open({ about: true });
        }}>このページについて</a>
      </footer>
    </div>
  );
  return <SiteContext value={manifest && { manifest, open }}><PreviewArea>{page}</PreviewArea></SiteContext>;
}

const scopeOf = (m: Manifest) =>
  `${Object.keys(m.laws).length.toLocaleString()}法令・${dateOf(m.fetchedAt)}取得`;

createRoot(document.getElementById("app")!).render(<App />);
register();
