import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
import { createApp } from "../src/app.js";
import {
  MAX_SYNC_FAILURE_MESSAGE,
  mergeSyncFailures,
  type SyncFailure,
} from "../src/domain/sync-failure.js";
import { escapeTableCell, jstDateTime, renderSyncFailureNote } from "../src/notes/sync-failures.js";
import { MAX_SYNC_FAILURES_PER_REQUEST } from "../src/routes/sync-failures.js";
import { CouchStore } from "../src/store/couch-store.js";
import { MemoryStore } from "../src/store/memory-store.js";
import { NoteSync } from "../src/sync/note-sync.js";
import { MemoryVaultWriter } from "../src/vault/memory-vault-writer.js";

const TOKEN = "t".repeat(32);
const NOTE_PATH = "Health/送信の失敗.md";

const failure = (at: string, over: Partial<SyncFailure> = {}): SyncFailure => ({
  at,
  background: true,
  kind: "retryable",
  message: "通信に失敗しました（timeout）",
  ...over,
});

let errorLog: MockInstance<typeof console.error>;
beforeEach(() => {
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  errorLog.mockRestore();
});

describe("mergeSyncFailures", () => {
  it("新しい順に並べ、重複は数えない", () => {
    const a = failure("2026-12-16T01:00:00+09:00");
    const b = failure("2026-12-16T03:00:00+09:00");
    const first = mergeSyncFailures([], [a, b]);
    expect(first).toEqual({ failures: [b, a], added: 2 });
    expect(mergeSyncFailures(first.failures, [a, b])).toEqual({ failures: [b, a], added: 0 });
  });

  it("オフセットが違っても時刻の順に並べる", () => {
    const utc = failure("2026-12-16T00:00:00Z");
    const jst = failure("2026-12-16T08:00:00+09:00");
    expect(mergeSyncFailures([], [utc, jst]).failures).toEqual([utc, jst]);
  });

  it("同じ時刻でも並びは送った順によらない", () => {
    const a = failure("2026-12-16T01:00:00+09:00", { kind: "auth" });
    const b = failure("2026-12-16T01:00:00+09:00", { kind: "failed" });
    expect(mergeSyncFailures([], [a, b]).failures).toEqual(mergeSyncFailures([], [b, a]).failures);
  });

  it("keep 件より古いものは捨て、捨てた分は added に数えない", () => {
    const kept = [failure("2026-12-16T05:00:00+09:00"), failure("2026-12-16T04:00:00+09:00")];
    const old = failure("2026-12-16T01:00:00+09:00");
    expect(mergeSyncFailures(kept, [old], 2)).toEqual({ failures: kept, added: 0 });
  });
});

describe("送信の失敗のノート", () => {
  it("日本時間の日時・送信の種類・種類・内容を新しい順の表にする", () => {
    const note = renderSyncFailureNote(
      [
        failure("2026-12-16T18:12:00Z"),
        failure("2026-12-16T09:00:00+09:00", { background: false, kind: "auth", message: "x" }),
      ],
      200,
    );
    expect(note).toContain("# 送信の失敗");
    expect(note).toContain("200 件まで");
    expect(note).toContain(
      "| 2026-12-17 03:12 | 自動 | 時間をおけば通る | 通信に失敗しました（timeout） |",
    );
    expect(note).toContain("| 2026-12-16 09:00 | 手動 | トークンの誤り | x |");
    expect(note.indexOf("2026-12-17 03:12")).toBeLessThan(note.indexOf("2026-12-16 09:00"));
  });

  it("記録が無ければその旨を書く", () => {
    expect(renderSyncFailureNote([], 200)).toContain("まだ記録はありません。");
  });

  it("同じ記録からは同じノートを作る", () => {
    const f = [failure("2026-12-16T01:00:00+09:00")];
    expect(renderSyncFailureNote(f, 200)).toBe(renderSyncFailureNote(f, 200));
  });

  it("エラー文の記法と改行を打ち消し、表を崩さない", () => {
    expect(escapeTableCell("a|b\nc [[x]] %%y%% <b>")).toBe(
      "a\\|b c \\[\\[x\\]\\] \\%\\%y\\%\\% \\<b\\>",
    );
    expect(escapeTableCell(" \n ")).toBe("（文なし）");
  });

  it("日時は日本時間にする", () => {
    expect(jstDateTime("2026-12-31T15:30:00Z")).toBe("2027-01-01 00:30");
  });
});

describe("MemoryStore の送信の失敗", () => {
  it("足した件数を返し、新しい順で返す", async () => {
    const store = new MemoryStore();
    const a = failure("2026-12-16T01:00:00+09:00");
    const b = failure("2026-12-16T02:00:00+09:00");
    expect(await store.addSyncFailures([a])).toEqual({ added: 1 });
    expect(await store.addSyncFailures([a, b])).toEqual({ added: 1 });
    expect(await store.getSyncFailures()).toEqual([b, a]);
  });
});

function build(opts: { noteSync?: "real" | "throwing" | "none" } = {}) {
  const store = new MemoryStore();
  const writer = new MemoryVaultWriter();
  const real = new NoteSync({ store, writer });
  const noteSync =
    opts.noteSync === "none"
      ? null
      : opts.noteSync === "throwing"
        ? ({
            syncFailureNote: async () => {
              throw new Error("vault down");
            },
          } as unknown as NoteSync)
        : real;
  const app = createApp({ config: { API_TOKEN: TOKEN }, store, noteSync });
  const post = (body: unknown, token: string | null = TOKEN) =>
    app.request("/api/sync-failures", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  return { store, writer, post };
}

describe("POST /api/sync-failures", () => {
  it("トークンが無ければ 401", async () => {
    const { post, store } = build();
    const res = await post({ failures: [failure("2026-12-16T01:00:00+09:00")] }, null);
    expect(res.status).toBe(401);
    expect(await store.getSyncFailures()).toEqual([]);
  });

  it("保存してノートを書き、送り直しではノートを書かない", async () => {
    const { post, writer, store } = build();
    const body = { failures: [failure("2026-12-16T01:00:00+09:00")] };
    const res = await post(body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ added: 1, note: { written: true } });
    expect(writer.notes.get(NOTE_PATH)).toContain("| 2026-12-16 01:00 | 自動 |");
    expect(await store.getSyncFailures()).toHaveLength(1);

    const writeSpy = vi.spyOn(writer, "writeNote");
    const again = await post(body);
    expect(await again.json()).toEqual({ added: 0, note: null });
    expect(writeSpy).not.toHaveBeenCalled();
  });

  it("Vault が未設定なら保存だけする", async () => {
    const { post, store } = build({ noteSync: "none" });
    const res = await post({ failures: [failure("2026-12-16T01:00:00+09:00")] });
    expect(await res.json()).toEqual({ added: 1, note: null });
    expect(await store.getSyncFailures()).toHaveLength(1);
  });

  it("ノートが書けなくても保存済みなので 200 で知らせ、内部のエラー文は出さない", async () => {
    const { post } = build({ noteSync: "throwing" });
    const res = await post({ failures: [failure("2026-12-16T01:00:00+09:00")] });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { added: number; note: { error: string } };
    expect(json.added).toBe(1);
    expect(json.note.error).not.toContain("vault down");
  });

  it.each([
    ["知らない項目", { failures: [{ ...failure("2026-12-16T01:00:00+09:00"), steps: 1 }] }],
    ["オフセットの無い時刻", { failures: [failure("2026-12-16T01:00:00")] }],
    ["知らない種類", { failures: [{ ...failure("2026-12-16T01:00:00Z"), kind: "other" }] }],
    [
      "長すぎる文",
      {
        failures: [
          failure("2026-12-16T01:00:00Z", { message: "x".repeat(MAX_SYNC_FAILURE_MESSAGE + 1) }),
        ],
      },
    ],
    ["空の配列", { failures: [] }],
    [
      "多すぎる件数",
      {
        failures: Array.from({ length: MAX_SYNC_FAILURES_PER_REQUEST + 1 }, (_, i) =>
          failure(new Date(Date.UTC(2026, 11, 16, 0, i)).toISOString()),
        ),
      },
    ],
  ])("%sは 400 で、保存しない", async (_label, body) => {
    const { post, store } = build();
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await store.getSyncFailures()).toEqual([]);
  });

  it("JSON でなければ 400", async () => {
    const { post } = build();
    expect((await post("{")).status).toBe(400);
  });
});

type FakeResponse = { status: number; json: unknown };

function fakeCouch(responses: FakeResponse[]) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    const r = responses.shift();
    if (!r) throw new Error("unexpected request");
    return new Response(JSON.stringify(r.json), { status: r.status });
  }) as typeof fetch;
  const store = new CouchStore({
    baseUrl: "http://couch.test:5984",
    user: "admin",
    password: "pw",
    db: "health",
    fetch: fn,
  });
  return { store, calls };
}

describe("CouchStore の送信の失敗", () => {
  const a = failure("2026-12-16T01:00:00+09:00");
  const b = failure("2026-12-16T02:00:00+09:00");

  it("文書が無ければ作る", async () => {
    const { store, calls } = fakeCouch([
      { status: 404, json: { error: "not_found", reason: "missing" } },
      { status: 201, json: { ok: true, id: "sync-failures", rev: "1-a" } },
    ]);
    expect(await store.addSyncFailures([a])).toEqual({ added: 1 });
    expect(calls[1]?.method).toBe("PUT");
    expect(calls[1]?.url).toBe("http://couch.test:5984/health/sync-failures");
    expect(calls[1]?.body).toMatchObject({ _id: "sync-failures", failures: [a] });
    expect(calls[1]?.body).not.toHaveProperty("_rev");
  });

  it("新しい記録が無ければ書き込まない", async () => {
    const { store, calls } = fakeCouch([
      { status: 200, json: { _id: "sync-failures", _rev: "1-a", failures: [a] } },
    ]);
    expect(await store.addSyncFailures([a])).toEqual({ added: 0 });
    expect(calls).toHaveLength(1);
  });

  it("競合したら読み直してやり直す", async () => {
    const { store, calls } = fakeCouch([
      { status: 200, json: { _id: "sync-failures", _rev: "1-a", failures: [] } },
      { status: 409, json: { error: "conflict" } },
      { status: 200, json: { _id: "sync-failures", _rev: "2-b", failures: [b] } },
      { status: 201, json: { ok: true } },
    ]);
    expect(await store.addSyncFailures([a])).toEqual({ added: 1 });
    expect(calls[3]?.body).toMatchObject({ _rev: "2-b", failures: [b, a] });
  });

  it("文書の形が不正なら例外にする", async () => {
    const { store } = fakeCouch([
      { status: 200, json: { _id: "sync-failures", failures: [{ at: "x" }] } },
    ]);
    await expect(store.getSyncFailures()).rejects.toThrow("形が不正");
  });

  it("保存済みの記録を新しい順で返す", async () => {
    const { store } = fakeCouch([
      { status: 200, json: { _id: "sync-failures", _rev: "1-a", failures: [a, b] } },
    ]);
    expect(await store.getSyncFailures()).toEqual([b, a]);
  });
});

const TEST_URL = process.env.COUCHDB_TEST_URL;

describe.skipIf(!TEST_URL)("CouchStore の送信の失敗（実 CouchDB 統合）", () => {
  const dbName = `health_sync_failures_test_${Date.now()}`;
  let base = "";
  let auth = "";
  let store: CouchStore;

  beforeAll(async () => {
    const u = new URL(TEST_URL as string);
    const user = decodeURIComponent(u.username);
    const password = decodeURIComponent(u.password);
    u.username = "";
    u.password = "";
    base = u.toString().replace(/\/+$/, "");
    auth = `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
    store = new CouchStore({ baseUrl: base, user, password, db: dbName });
    await store.ensureReady();
  });

  afterAll(async () => {
    if (!base) return;
    await fetch(`${base}/${dbName}`, { method: "DELETE", headers: { Authorization: auth } });
  });

  it("作成 → 送り直し → 追加 → 取得。日次の範囲には混ざらない", async () => {
    const a = failure("2026-12-16T01:00:00+09:00");
    const b = failure("2026-12-16T02:00:00+09:00", { kind: "failed" });
    expect(await store.getSyncFailures()).toEqual([]);
    expect(await store.addSyncFailures([a])).toEqual({ added: 1 });
    expect(await store.addSyncFailures([a])).toEqual({ added: 0 });
    expect(await store.addSyncFailures([a, b])).toEqual({ added: 1 });
    expect(await store.getSyncFailures()).toEqual([b, a]);
    expect(await store.getAllDays()).toEqual([]);
  });
});
