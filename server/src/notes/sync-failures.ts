import { JST_OFFSET_MS } from "../domain/dates.js";
import type { SyncFailure } from "../domain/sync-failure.js";
import { GENERATED_NOTICE } from "./format.js";

// アプリの送信の失敗のノート（ADR 0035）。記録から毎回まるごと作る（利用者のメモ欄は持たない）

const KIND_LABELS: Record<SyncFailure["kind"], string> = {
  retryable: "時間をおけば通る",
  auth: "トークンの誤り",
  failed: "それ以外",
};

// 表のセルの中で Markdown・Obsidian の記法として解釈される文字。
// エラー文は外から来る値なので、リンクやコメント（%%）、HTML として働かないよう \ で打ち消す
const MARKDOWN_SPECIAL_RE = /[\\`*_[\]<>|#%$~=^!{}()]/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: 改行やタブなどを空白にするのが目的
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]+/g;

export function escapeTableCell(text: string): string {
  const flat = text.replace(CONTROL_CHARS_RE, " ").trim();
  return flat === "" ? "（文なし）" : flat.replace(MARKDOWN_SPECIAL_RE, "\\$&");
}

// "YYYY-MM-DD HH:MM"（Asia/Tokyo）。at は検証済みのオフセット付き ISO 文字列であること
export function jstDateTime(iso: string): string {
  const jst = new Date(Date.parse(iso) + JST_OFFSET_MS).toISOString();
  return `${jst.slice(0, 10)} ${jst.slice(11, 16)}`;
}

/** failures は新しい順であること（SyncFailureStore.getSyncFailures の順） */
export function renderSyncFailureNote(failures: SyncFailure[], keep: number): string {
  const rows =
    failures.length === 0
      ? "まだ記録はありません。\n"
      : [
          "| 日時 | 送信 | 種類 | 内容 |",
          "| --- | --- | --- | --- |",
          ...failures.map(
            (f) =>
              `| ${jstDateTime(f.at)} | ${f.background ? "自動" : "手動"} | ${KIND_LABELS[f.kind]} | ${escapeTableCell(f.message)} |`,
          ),
          "",
        ].join("\n");
  return [
    "# 送信の失敗\n",
    GENERATED_NOTICE,
    `> [!info] この記録について\n> Android アプリが送れなかった記録です。次に送信が成功したときにまとめて届くので、失敗が続いている間はここに出ません（その間はアプリの画面に出ます）。\n> 日時は日本時間で、新しい順に ${keep} 件まで残します。\n`,
    rows,
  ].join("\n");
}
