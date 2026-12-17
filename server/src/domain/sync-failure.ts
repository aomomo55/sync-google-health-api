import { z } from "zod";

// Android アプリが送れなかった送信の記録（ADR 0035）。健康データの値やトークンは含めない
export const SYNC_FAILURE_KINDS = ["retryable", "auth", "failed"] as const;
// 1 件の文の長さの上限。アプリの側でもこの長さに切ってから送る
export const MAX_SYNC_FAILURE_MESSAGE = 500;
// サーバーに残す件数。古いものから捨てる（ノートが長くなりすぎないため）
export const MAX_KEPT_SYNC_FAILURES = 200;

export const SyncFailureSchema = z.strictObject({
  // 送信を試した時刻（端末の時計）
  at: z.iso.datetime({ offset: true }),
  // 定期送信（バックグラウンド）なら true、画面のボタンなら false
  background: z.boolean(),
  kind: z.enum(SYNC_FAILURE_KINDS),
  message: z.string().max(MAX_SYNC_FAILURE_MESSAGE),
});

export type SyncFailure = z.infer<typeof SyncFailureSchema>;

// 同じ記録を見分けるキー。アプリは届いたか分からないときに同じ記録を送り直すので、重複を数えない
const failureKey = (f: SyncFailure) => JSON.stringify([f.at, f.background, f.kind, f.message]);

// 新しい順。同じ時刻ならキーの順にして、並びを決定的にする（ノートの生成を決定的に保つため）
function compareNewestFirst(a: SyncFailure, b: SyncFailure): number {
  const diff = Date.parse(b.at) - Date.parse(a.at);
  if (diff !== 0) return diff;
  const ka = failureKey(a);
  const kb = failureKey(b);
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

/**
 * 保存済みの記録に届いた記録を足す。重複は数えず、新しい順に keep 件まで残す。
 * added は残った記録のうち新しく加わった件数（0 なら保存もノートの書き込みも要らない）
 */
export function mergeSyncFailures(
  existing: SyncFailure[],
  incoming: SyncFailure[],
  keep: number = MAX_KEPT_SYNC_FAILURES,
): { failures: SyncFailure[]; added: number } {
  const known = new Set(existing.map(failureKey));
  const byKey = new Map(existing.map((f) => [failureKey(f), f]));
  for (const f of incoming) byKey.set(failureKey(f), f);
  const failures = [...byKey.values()].sort(compareNewestFirst).slice(0, keep);
  const added = failures.filter((f) => !known.has(failureKey(f))).length;
  return { failures, added };
}
