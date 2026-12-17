import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { SyncFailureSchema } from "../domain/sync-failure.js";
import { issuePath } from "../shared/issue-path.js";
import type { SyncFailureStore } from "../store/sync-failure-store.js";
import { describeForLog, type NoteSync } from "../sync/note-sync.js";

// 1 回の POST /sync-failures で受け付ける件数。アプリが端末にためる件数の上限と同じ
export const MAX_SYNC_FAILURES_PER_REQUEST = 50;
const MAX_SYNC_FAILURES_BODY_BYTES = 64 * 1024;
const MAX_REPORTED_ISSUES = 10;
const NOTE_FAILURE_MESSAGE =
  "送信の失敗のノートを書き込めませんでした。記録は保存済みで、次に新しい記録が届いたときにノートを作り直します";

const SyncFailuresSchema = z.strictObject({
  failures: z.array(SyncFailureSchema).min(1).max(MAX_SYNC_FAILURES_PER_REQUEST),
});

// アプリが送れなかった送信の記録を受け取って保存し、ノートを作り直す（ADR 0035）
export function syncFailureRoutes(store: SyncFailureStore, noteSync: NoteSync | null = null) {
  const r = new Hono();

  r.post(
    "/sync-failures",
    bodyLimit({
      maxSize: MAX_SYNC_FAILURES_BODY_BYTES,
      onError: (c) => c.json({ error: "Payload Too Large" }, 413),
    }),
    async (c) => {
      const raw: unknown = await c.req.json().catch(() => {
        throw new HTTPException(400, { message: "JSON が不正です" });
      });
      const parsed = SyncFailuresSchema.safeParse(raw);
      if (!parsed.success) {
        const details = parsed.error.issues
          .slice(0, MAX_REPORTED_ISSUES)
          .map((i) => `${issuePath(i)}: ${i.message}`)
          .join("; ");
        throw new HTTPException(400, { message: `リクエストが不正です: ${details}` });
      }
      const { added } = await store.addSyncFailures(parsed.data.failures);
      // 送り直し（届いたか分からなかった記録）で新しい記録が無ければ、ノートは前と同じなので書かない
      if (!noteSync || added === 0) return c.json({ added, note: null });
      // 保存は済んでいるので、ノートの失敗は 200 で知らせる（アプリが同じ記録を送り直さないように）
      try {
        const report = await noteSync.syncFailureNote(await store.getSyncFailures());
        return c.json({
          added,
          note:
            report.failed.length > 0
              ? { error: report.failed[0]!.error }
              : { written: report.written.length > 0 },
        });
      } catch (e) {
        console.error(`送信の失敗のノートの同期に失敗: ${describeForLog(e)}`);
        return c.json({ added, note: { error: NOTE_FAILURE_MESSAGE } });
      }
    },
  );

  return r;
}
