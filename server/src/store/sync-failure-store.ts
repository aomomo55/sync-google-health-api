import type { SyncFailure } from "../domain/sync-failure.js";

// アプリの送信の失敗の記録の保存先（ADR 0035）。日次データや温湿度とは別の文書に置く
export interface SyncFailureStore {
  // 重複を除いて足し、古いものは捨てる。added は新しく加わった件数
  addSyncFailures(failures: SyncFailure[]): Promise<{ added: number }>;
  // 保存されている記録。新しい順
  getSyncFailures(): Promise<SyncFailure[]>;
}
