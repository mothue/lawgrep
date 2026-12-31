// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { type ReactNode, useEffect } from "react";
import { dateOf } from "../law/label.ts";
import type { Manifest } from "../law/manifest.ts";
import { LINK } from "./ui.tsx";

export const EGOV = <a className={LINK} href="https://laws.e-gov.go.jp/">e-Gov法令検索</a>;
export const LICENSE = <a className={LINK} href="https://www.digital.go.jp/resources/open_data/public_data_license_v1.0">公共データ利用規約 第1.0版</a>;

export function AboutPage({ manifest, onShown }: { manifest?: Manifest; onShown(): void }) {
  useEffect(onShown, []);
  return (
    <div className="animate-enter mx-auto max-w-3xl space-y-8 py-8 leading-relaxed">
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold">このページについて</h1>
        <p>日本の法令を検索・閲覧するためのソフトウェア。国や府省とは無関係</p>
      </div>
      <Section title="出典と加工">
        <p>出典：{EGOV}（デジタル庁）、{LICENSE}{manifest && `（${dateOf(manifest.fetchedAt)}取得）`}</p>
        <p>法令データは、e-Gov法令検索のデータをlawgrepが加工して作成（検索用の変換、参照先へのリンク、版の比較など）</p>
      </Section>
      <Section title="注意事項">
        <ul className="list-disc space-y-1 pl-5">
          <li>法令の正本は官報。正確な内容は官報で要確認</li>
          <li>条文間の参照関係は自動解析によるもの。漏れや誤りの可能性あり</li>
          <li>改正による変更点は、二つの版の機械的な比較結果。改正法の規定と一致しない可能性あり</li>
          <li>このデータを用いて行う一切の行為について、国は責任を負わない</li>
        </ul>
      </Section>
      <Section title="収録範囲">
        <ul className="list-disc space-y-1 pl-5">
          {manifest && <li>{Object.keys(manifest.laws).length.toLocaleString()}法令（{dateOf(manifest.fetchedAt)}時点。以後の改正は本文に未反映）</li>}
          <li>改正履歴は、e-Gov法令検索に収録されている版のみ</li>
          {process.env.REMOTE === "e-gov" && <li>オフラインで表示できるのは、開いたことのある法令のみ。条文の検索には通信が必要</li>}
          <li>「抄」と表示のある附則・法令は、e-Gov法令検索に一部のみ収録</li>
        </ul>
      </Section>
      <Section title="通信">
        <p>検索はブラウザ内で処理し、入力内容はe-Gov法令検索へ送信しない。図と改正履歴は、表示時にe-Gov法令検索から取得する場合あり</p>
      </Section>
      <Section title="ライセンス">
        <p>lawgrep：© 2026 mothue、GNU Affero General Public License v3.0（法令データを除く）</p>
        <p>ソースコードと変換済みデータ：<a className={LINK} href="https://github.com/mothue/lawgrep">GitHub</a></p>
        <p>使用ソフトウェア・書体：React、Motion、Tailwind CSS、Oxigraph、Bencho、Noto Sans JP、Noto Sans（<a className={LINK} href="licenses.txt" target="_blank" rel="noreferrer">全文</a>）</p>
      </Section>
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-2"><h2 className="font-semibold">{title}</h2>{children}</section>
);
