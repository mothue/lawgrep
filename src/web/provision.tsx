// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The page of an article, a chapter or a law
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type AbsentLaw, STATUSES } from "../law/absent.ts";
import { issuersOf } from "../law/form.ts";
import { BASE } from "../law/vocab.ts";
import type { Mark } from "../law/layout.ts";
import type { InlineRef, Part, Provision, TocEntry } from "./engine.ts";
import { dateOf, label, labelInArticle, lawIdOf } from "../law/label.ts";
import { Button, ButtonLink, CloseButton } from "./motion.tsx";
import { change, useSettings } from "./settings.ts";
import { markdownOf, sectionsOf } from "./markdown.ts";
import { atEGov } from "../law/remote.ts";
import { References } from "./references.tsx";
import { ancestorsOf, bare, isInAbridgedSuppl, neighboursOf, tocLabel } from "./statute.ts";
import { Toc } from "./toc.tsx";
import { Blocks, hasReading, RichText, ShowingContext } from "./layout.tsx";
import { type Back, hrefOf } from "./address.ts";
import { Check, CopyButton, FormBadge, HAS_TEXT, isPlainClick, IriLink, Issuers, LINE, LINK, Loading, MUTED, reader, ROW, useAnswer, useProgress, useSite } from "./ui.tsx";

const REASONS: Record<string, string> = {
  same: "「同法」「同条」「同項」などは未解析",
  unknownLaw: "参照先の法令を特定できず",
  otherVersion: "改正前などの別の版の条文。現行法令に該当する条文なし",
  amendingLaw: "改正法自身の条文",
  ambiguous: "参照先の候補が複数",
  notFound: "参照先の条文が収録データになし",
};

const METADATA: Record<string, string> = {
  lawNum: "法令番号",
  issuers: "制定機関",
  id: "法令ID",
  promulgated: "公布日",
  enforced: "施行日（この版）",
  lastAmend: "最終改正",
  abbrev: "略称",
  former: "旧法令名",
  category: "分類",
  abridged: "収録範囲",
};

/** Laws with more entries than this start with their chapters closed */
const OPEN_ENTRIES = 200;

export function ProvisionPage(props: { iri: string; onShown(): void }) {
  const absent = useSite().manifest.absent?.[lawIdOf(props.iri) ?? ""];
  return absent ? <AbsentPage key={props.iri} {...props} law={absent} /> : <HeldPage {...props} />;
}

/** A law that is not in force: what became of it, or when it will be */
function AbsentPage({ iri, law, onShown }: { iri: string; law: AbsentLaw; onShown(): void }) {
  const { manifest } = useSite();
  useLayoutEffect(onShown, []);
  const { status, date, by, remains } = law;
  const facts: [string, ReactNode][] = [
    ["状態", <span className="font-semibold">{STATUSES[status]}</span>],
    [status === "UnEnforced" ? "施行予定日" : "廃止日", date && dateOf(date)],
    ["廃止した法令", by && <>{manifest.laws[by.id] ? <IriLink iri={`${BASE}law/${by.id}`} className={LINK}>{by.title || by.num}</IriLink> : by.title || by.num}{by.title && <span className={`block ${MUTED}`}>{by.num}</span>}</>],
    ["廃止後の効力", remains && "あり"],
    ["法令番号", law.num],
    ["制定機関", issuersOf(law.num).length > 0 && <Issuers num={law.num} />],
    ["法令ID", lawIdOf(iri)],
    ["公布日", law.promulgated && dateOf(law.promulgated)],
    ["略称", law.abbrevs?.join("、")],
  ];
  return (
    <div className="animate-enter mx-auto max-w-3xl space-y-6 py-8">
      <div className="space-y-2">
        <FormBadge law={lawIdOf(iri) ?? ""} />
        <h1 className="text-2xl font-semibold text-balance">{law.title}</h1>
        <p className={MUTED}>現行法令ではないため、本文は未収録</p>
        <SourceLinks iri={`${BASE}law/${lawIdOf(iri)}`} />
      </div>
      <dl id="fate" className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-sm">
        {facts.map(([name, value]) => value && <div key={name} className="contents"><dt className={MUTED}>{name}</dt><dd className="wrap-anywhere">{value}</dd></div>)}
      </dl>
    </div>
  );
}

function HeldPage({ iri, onShown }: { iri: string; onShown(): void }) {
  const { manifest, nameOf } = useSite();
  const lawId = lawIdOf(iri) ?? "";
  const { value: p, error, isLoading } = useAnswer({ type: "provision", iri });
  const { value: toc = [], isLoading: isTocLoading } = useAnswer({ type: "toc", lawId });
  const progress = useProgress(reader);
  // Once per provision, when its text is on the screen
  useLayoutEffect(() => {
    if (!isLoading) onShown();
  }, [iri, isLoading]);

  if (!p) {
    return (
      <div className="mx-auto max-w-2xl space-y-3 py-10">
        <h1 className="text-xl font-semibold">{nameOf(iri)}</h1>
        {isLoading ? <p className={MUTED} role="status"><Loading>{progress}</Loading></p> : (
          <>
            <p className={MUTED}>{error ?? (manifest.laws[lawId] ? "該当する条文なし" : "本文は未収録")}</p>
            <SourceLinks iri={iri} />
          </>
        )}
      </div>
    );
  }
  // The table of contents of the law before this one must not stand beside the text
  const entries = isTocLoading ? [] : toc;
  return (
    <div aria-busy={isLoading} className="transition-opacity aria-busy:opacity-50 aria-busy:delay-200">
      {p.isOutline ? <Outline p={p} toc={entries} /> : <Article p={p} toc={entries} />}
    </div>
  );
}

function HistoryLink({ law }: { law: string }) {
  const { open } = useSite();
  const view = { show: law, history: "all" };
  return (
    <ButtonLink href={hrefOf(view)} onClick={(e) => {
      if (!isPlainClick(e)) return;
      e.preventDefault();
      open(view);
    }}>改正履歴</ButtonLink>
  );
}

function SourceLinks({ iri, children }: { iri: string; children?: ReactNode }) {
  return (
    <p className="flex flex-wrap gap-2 text-sm">
      <ButtonLink href={`https://laws.e-gov.go.jp/law/${lawIdOf(iri)}`} target="_blank" rel="noreferrer">e-Govで開く</ButtonLink>
      <HistoryLink law={`${BASE}law/${lawIdOf(iri)}`} />
      {/* The address the page is open at, wherever it is served from */}
      <CopyButton text={() => new URL(hrefOf({ show: iri }), document.baseURI).href}>URLをコピー</CopyButton>
      {children}
    </p>
  );
}

/** Stays at the bottom of the window until the end of the page, as one can land in the middle of an article */
function BackButton() {
  const back: Back | undefined = history.state?.back;
  if (!back) return null;
  return (
    <div className="pointer-events-none sticky bottom-4 z-10 mt-6 flex justify-center">
      <Button id="back" className="pointer-events-auto max-w-full min-w-0 shrink! rounded-full text-sm shadow-lg" onClick={() => history.go(-back.steps)}>
        <span className="block truncate">← {back.name}に戻る</span>
      </Button>
    </div>
  );
}

function Breadcrumbs({ iri, toc }: { iri: string; toc: TocEntry[] }) {
  const law = `${BASE}law/${lawIdOf(iri)}`;
  return (
    <nav aria-label="この条文の位置" className="text-sm">
      <ol className="flex flex-wrap items-baseline gap-x-2">
        <li><FormBadge law={lawIdOf(iri) ?? ""} className="mr-2" /><IriLink iri={law} /></li>
        {ancestorsOf(toc, iri).map((e) => (
          <li key={e.iri}><span aria-hidden className={`mr-2 ${MUTED}`}>›</span><IriLink iri={e.iri}>{tocLabel(e)}</IriLink></li>
        ))}
      </ol>
    </nav>
  );
}

/** Number, dates and so on of the law that something belongs to */
function LawFacts({ p, hasName, isNarrow }: { p: Provision; hasName?: boolean; isNarrow?: boolean }) {
  const { manifest } = useSite();
  const id = lawIdOf(p.iri)!;
  const former = manifest.laws[id]?.former;
  const facts: Record<string, ReactNode> = {
    ...p.law,
    issuers: p.law.lawNum && issuersOf(p.law.lawNum).length > 0 && <Issuers num={p.law.lawNum} />,
    id,
    ...(p.law.promulgated && { promulgated: dateOf(p.law.promulgated) }),
    ...(p.law.enforced && { enforced: dateOf(p.law.enforced) }),
    lastAmend: p.law.lastAmendLawNum && <LastAmendment law={p.law} />,
    former: former && <ul>{former.map((name) => <li key={name}>{name}</li>)}</ul>,
    abridged: p.law.abridged && "本則の一部のみ（抄）",
  };
  return (
    <section className="text-sm">
      {hasName && <h2 className="mb-2 text-base font-semibold"><IriLink iri={`${BASE}law/${facts.id}`} className="hover:underline underline-offset-4">{facts.title}</IriLink></h2>}
      <dl className={isNarrow ? "space-y-2" : "grid grid-cols-[auto_1fr] gap-x-5 gap-y-1"}>
        {Object.entries(METADATA).map(([k, title]) => facts[k] && (
          <div key={k} className={isNarrow ? "" : "contents"}><dt className={MUTED}>{title}</dt><dd className="wrap-anywhere">{facts[k]}</dd></div>
        ))}
      </dl>
    </section>
  );
}

/** Where a text comes from, for its copies */
const sourceOf = ({ iri, law }: Provision) => ({
  from: { name: [law.title, law.lawNum && `（${law.lawNum}）`, law.enforced && `${dateOf(law.enforced)}施行の版`].filter(Boolean).join(""), url: new URL(hrefOf({ show: iri }), document.baseURI).href },
  figureUrl: (name: string) => atEGov(`figures/${law.revisionId ?? ""}/${name}`) ?? "",
});

function LastAmendment({ law }: { law: Provision["law"] }) {
  const { manifest } = useSite();
  const { lastAmendLawId: id, lastAmendLawNum: num, lastAmendLawTitle: title, lastAmendPromulgated: day } = law;
  return (
    <>
      {id && manifest.laws[id] ? <IriLink iri={`${BASE}law/${id}`} className={LINK}>{num}</IriLink> : num}
      {day && <span className="block">{dateOf(day)}公布</span>}
      {title && <span className={`block ${MUTED}`}>{title}</span>}
    </>
  );
}

const Abridged = ({ iri, toc }: { iri: string; toc: TocEntry[] }) => isInAbridgedSuppl(toc, iri) && <p id="abridged" className={`text-sm ${MUTED}`}>抄（この附則は一部のみ収録）</p>;

/** Whether all of an element is hidden behind the header of the page */
function useIsGone(element: RefObject<HTMLElement | null>, key: string) {
  const [isGone, setGone] = useState(false);
  useEffect(() => {
    // The header is 3.5rem high
    const observer = new IntersectionObserver(([entry]) => setGone(!entry!.isIntersecting && entry!.boundingClientRect.top < 0), { rootMargin: "-56px 0px 0px" });
    observer.observe(element.current!);
    return () => observer.disconnect();
  }, [key]);
  return isGone;
}

/** A law or a chapter: what is in it */
function Outline({ p, toc }: { p: Provision; toc: TocEntry[] }) {
  const { nameOf } = useSite();
  const isLaw = p.type === "Law";
  /** All of the law or the chapter, with everything in it */
  const markdown = async () => {
    const title = p.properties.title ?? nameOf(p.iri);
    return markdownOf({ sections: sectionsOf(isLaw ? title : `${p.law.title} ${title}`, await reader.ask({ type: "whole", iri: p.iri }), toc), ...sourceOf(p) });
  };
  const top = useRef<HTMLDivElement>(null);
  const isTopGone = useIsGone(top, p.iri);
  return (
    <div className="grid gap-x-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,48rem)_minmax(0,1fr)]">
    <div key={p.iri} className="animate-enter mx-auto w-full max-w-3xl min-w-0 space-y-6 py-8 xl:col-start-2">
      <div ref={top} className="space-y-6">
      <div className="space-y-2">
        {isLaw ? <FormBadge law={lawIdOf(p.iri) ?? ""} /> : <Breadcrumbs iri={p.iri} toc={toc} />}
        <h1 className="text-2xl font-semibold text-balance">{p.properties.title ?? label(p.iri, () => "")}</h1>
        <Abridged iri={p.iri} toc={toc} />
        <SourceLinks iri={p.iri}><CopyButton text={markdown}>Markdownをコピー</CopyButton></SourceLinks>
      </div>
      {isLaw && <LawFacts p={p} />}
      </div>
      <section>
        <h2 className="mb-2 font-semibold">目次</h2>
        <Toc key={p.iri} entries={toc} root={isLaw ? undefined : p.iri} isAllOpen={!isLaw || toc.length <= OPEN_ENTRIES} />
      </section>
      {isLaw && <LawReferences key={p.iri} iri={p.iri} />}
      <BackButton />
    </div>
    {/* Stands in for the top of the page once that has scrolled away */}
    <aside aria-label="法令情報" className={`transition-[opacity,visibility] duration-300 ease-out-quint xl:block ${SIDE} ${isTopGone ? "" : "invisible opacity-0"}`}>
      <LawFacts p={p} hasName isNarrow />
      <div className="mt-5"><SourceLinks iri={p.iri} /></div>
    </aside>
    </div>
  );
}

/** Places that name the law as a whole */
function LawReferences({ iri }: { iri: string }) {
  const { value, error, isLoading } = useAnswer({ type: "incoming", iri });
  return (
    <div className="space-y-2">
      <References iri={iri} outgoing={[]} incoming={isLoading ? undefined : value} error={isLoading ? undefined : error} />
      <p className={`text-sm ${MUTED}`}>法令番号付きで法令名だけを挙げた箇所が対象。条を指定した参照は各条に表示</p>
    </div>
  );
}

const SIDE = "sticky top-14 hidden self-start max-h-[calc(100dvh-3.5rem)] overflow-y-auto py-8";

function Article({ p, toc }: { p: Provision; toc: TocEntry[] }) {
  const { nameOf } = useSite();
  const { value, error, isLoading } = useAnswer({ type: "incoming", iri: p.iri });
  const incoming = isLoading ? undefined : value;
  const [sheet, setSheet] = useState<"toc" | "refs">();
  useEffect(() => setSheet(undefined), [p.iri]);
  const { dim: isDim, ruby: hasReadings } = useSettings();
  const canHaveReadings = useMemo(() => p.body.some((c) => hasReading([c.marks, c.captionMarks, c.layout])), [p]);

  const root = p.body.find((c) => c.iri === p.root);
  const name = label(p.root, () => "").trim();
  const below = labelInArticle(p.iri);
  const { previous, next } = neighboursOf(toc, p.root);
  const hasFirstNumber = p.body.some((c) => /\/para\/2$/.test(c.iri));
  const isFocus = (c: Part) => p.iri !== p.root && (c.iri === p.iri || c.iri.startsWith(`${p.iri}/`));
  const from = p.body.findIndex(isFocus);
  const to = p.body.findLastIndex(isFocus) + 1;
  const [before, focus, after] = from < 0 ? [p.body, [], []] : [p.body.slice(0, from), p.body.slice(from, to), p.body.slice(to)];
  /** Of the part that was asked for, or of all of the article */
  const markdown = () => {
    const place = focus.length || p.type !== "Appendix" || !root?.title ? nameOf(p.iri) : `${nameOf(`${BASE}law/${lawIdOf(p.iri)}`)} ${root.title}`;
    return markdownOf({
      sections: [{ heading: place + (focus.length ? "" : (root?.caption ?? "")), level: 1, parts: focus.length ? focus : p.body, root: p.root, hasFirstNumber, isAppendix: p.type === "Appendix" }],
      ...sourceOf(p),
    });
  };
  const partText = (c: Part) => <PartText key={c.iri} part={c} p={p} hasFirstNumber={hasFirstNumber} />;
  const contents = <Toc entries={toc} current={p.root} />;
  const references = (
    <div className="space-y-8">
      <LawFacts p={p} hasName />
      <References iri={p.iri} outgoing={p.outgoing} incoming={incoming} error={isLoading ? undefined : error} />
    </div>
  );

  return (
    <ShowingContext value={{ revision: p.law.revisionId ?? "", isDim, hasReadings }}>
      <div className={`sticky top-14 z-10 -mx-4 flex items-center gap-2 border-b bg-white px-4 py-2 text-sm xl:hidden dark:bg-neutral-900 ${LINE}`}>
        <span className="mr-auto truncate font-medium">{nameOf(p.root)}</span>
        <Button onClick={() => setSheet("toc")}>目次</Button>
        <Button className="lg:hidden" onClick={() => setSheet("refs")}>参照{incoming && ` ${(incoming.length + p.outgoing.length).toLocaleString()}`}</Button>
      </div>
      <div className="grid gap-x-10 lg:min-h-dvh lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[16rem_minmax(0,1fr)_20rem]">
        <nav aria-label="目次" data-scroll className={`text-sm xl:block ${SIDE}`}>{contents}</nav>
        <article key={p.root} className="animate-enter mx-auto w-full max-w-2xl min-w-0 py-8">
          <Breadcrumbs iri={p.root} toc={toc} />
          <h1 className="mt-3 mb-2 text-2xl leading-snug font-semibold text-balance">
            {(p.type === "Appendix" && root?.title) || name || nameOf(p.root)}
            {root?.caption && <span className="ml-4"><Heading caption={root.caption} marks={root.captionMarks} /></span>}
          </h1>
          <div className="mb-2 empty:hidden"><Abridged iri={p.root} toc={toc} /></div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SourceLinks iri={p.iri}><CopyButton text={markdown}>Markdownをコピー</CopyButton></SourceLinks>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              <Check id="dim" isOn={isDim} onChange={(dim) => change({ dim })}>かっこ書きを薄く</Check>
              {canHaveReadings && <Check id="ruby" isOn={hasReadings} onChange={(ruby) => change({ ruby })}>ふりがな</Check>}
            </div>
          </div>
          {below && <p className={`mt-4 text-sm ${MUTED}`}><span className="mr-3">表示・参照の範囲：{below}</span><IriLink iri={p.root} hasPreview={false}>条全体を表示</IriLink></p>}
            <div data-statute className="mt-6 space-y-3 font-statute text-[calc(1.0625rem*var(--statute-scale,1))] leading-loose">
              {before.map(partText)}
              {/* One area, from the first line of what was asked for to its last */}
              {focus.length > 0 && <div key={p.iri} className="animate-flash -mx-3 space-y-3 rounded-2xl bg-neutral-100 px-3 py-2 dark:bg-neutral-800">{focus.map(partText)}</div>}
              {after.map(partText)}
            </div>
          <nav aria-label="前後の条" className={`mt-10 grid grid-cols-2 gap-4 border-t pt-4 text-sm ${LINE}`}>
            <div>{previous && <Neighbour entry={previous}>← 前の条</Neighbour>}</div>
            <div className="text-right">{next && <Neighbour entry={next}>次の条 →</Neighbour>}</div>
          </nav>
          <BackButton />
        </article>
        <aside aria-label="法令情報と参照" className={`lg:block ${SIDE}`}>{references}</aside>
      </div>
      {sheet && <Sheet key={sheet} title={sheet === "toc" ? "目次" : "参照"} onClose={() => setSheet(undefined)}>{sheet === "toc" ? contents : references}</Sheet>}
    </ShowingContext>
  );
}

const Neighbour = ({ entry, children }: { entry: TocEntry; children: ReactNode }) => (
  <IriLink iri={entry.iri} className={`block px-4 py-3 ${ROW}`}>
    <span className={`block ${MUTED}`}>{children}</span>
    <span className="font-medium">{tocLabel(entry)}　{bare(entry.caption)}</span>
  </IriLink>
);

/** Comes up from the bottom edge: the way is long, the fade takes half as long */
function Sheet({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isClosing, setClosing] = useState(false);
  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    if (!isClosing) return;
    const timer = setTimeout(onClose, 300);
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
      className={`mt-auto mb-0 h-[80dvh] w-full max-w-none rounded-t-3xl bg-white text-neutral-900 transition-[translate,opacity] [transition-duration:600ms,300ms] ease-out-quint backdrop:bg-black/50 backdrop:transition-opacity backdrop:duration-300 motion-reduce:transition-opacity sm:mx-auto sm:max-w-xl dark:border-t dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 starting:translate-y-full starting:opacity-0 starting:backdrop:opacity-0 ${isClosing ? "translate-y-full opacity-0 backdrop:opacity-0" : ""}`}>
      <div className="flex h-full flex-col">
        <div className={`flex items-center justify-between border-b px-4 py-2 ${LINE}`}>
          <h2 className="font-semibold">{title}</h2>
          <CloseButton onClick={close} />
        </div>
        <div data-scroll className="flex-1 overflow-y-auto overscroll-contain p-4 text-sm">{children}</div>
      </div>
    </dialog>
  );
}

function PartText({ part: c, p, hasFirstNumber }: { part: Part; p: Provision; hasFirstNumber: boolean }) {
  const isRoot = c.iri === p.root;
  // The heading of the page already has the number and caption of the article
  const title = isRoot ? undefined : c.title;
  const caption = isRoot ? undefined : c.caption;
  // Laws leave the first paragraph without a number; show one, apart from the text, once there is a second
  const isFirst = !title && hasFirstNumber && /\/para\/1$/.test(c.iri);
  // The text of an appendix is all of it again, without its shape
  const text = p.type === "Appendix" && c.layout ? undefined : c.text;
  if (!title && !caption && !text && !c.marks && !c.layout) return null;
  return (
    <div
      data-part={c.iri}
      data-focus={c.iri === p.iri && !isRoot ? "" : undefined}
      className="scroll-mt-32"
    >
      <div style={{ marginLeft: `${Math.max(0, c.depth - 1) * 1.5}em` }}>
        {caption && <p className="font-semibold"><RichText text={caption} marks={c.captionMarks} /></p>}
        {(title || text || c.marks) && (
          <div className="flex gap-3">
            {title && <IriLink iri={c.iri} hasPreview={false} className="min-w-[1.5em] shrink-0 font-semibold underline-offset-4 hover:underline">{title}</IriLink>}
            {isFirst && <IriLink iri={c.iri} hasPreview={false} aria-label="第1項" className={`min-w-[1.5em] shrink-0 select-none ${MUTED}`}>１</IriLink>}
            <div className="min-w-0 wrap-anywhere">
              <RichText text={text ?? ""} refs={c.refs} marks={c.marks} linkOf={(ref, words) => <Reference r={ref} text={words} />} />
            </div>
          </div>
        )}
        {/* Below the text, not below its number */}
        {c.layout && <div className={title || isFirst ? "pl-[calc(1.5em+0.75rem)]" : ""}><Blocks blocks={c.layout} /></div>}
      </div>
    </div>
  );
}

/** A caption without its brackets */
function Heading({ caption, marks = [] }: { caption: string; marks?: Mark[] }) {
  const text = bare(caption);
  const cut = caption.indexOf(text);
  return <RichText text={text} marks={marks.map((m) => ({ ...m, at: m.at - cut }))} />;
}

function Reference({ r, text }: { r: InlineRef; text: ReactNode }) {
  if (r.targets.length) {
    return (
      <IriLink iri={r.targets[0]!} data-references data-targets={HAS_TEXT.test(r.targets[0]!) ? r.targets.join(" ") : undefined} data-dated={r.dated}
        className={`font-medium text-black underline decoration-neutral-400 underline-offset-4 transition-colors hover:decoration-current dark:text-white dark:decoration-neutral-500 dark:hover:decoration-current ${r.dated ? "decoration-dashed" : ""}`}>
        {text}
      </IriLink>
    );
  }
  // Words that a law replaces are not references
  if (r.unresolved === "quoted") return text;
  return <span title={`未解決：${REASONS[r.unresolved ?? ""] ?? r.unresolved}`} className="cursor-help underline decoration-neutral-400 decoration-dotted dark:decoration-neutral-600 underline-offset-4">{text}</span>;
}
