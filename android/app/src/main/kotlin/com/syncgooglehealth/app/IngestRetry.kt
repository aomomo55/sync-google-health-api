package com.syncgooglehealth.app

import kotlinx.coroutines.delay

// 一時的な失敗のあと、その場で送り直すまでに待つ秒数。要素の数が送り直す回数 (ADR 0034)。
// サーバーの自動停止からの起動の遅れは 1 分ほどで収まるので、ワーカーの再試行 (15 分後) を待たずに 1 回送り直す。
// 回数を増やすと、応答を待つ時間 (IngestClient) と合わせてワーカーの実行時間の上限 (10 分) を超えるおそれがある
val INGEST_RETRY_DELAYS_SECONDS = listOf(30L)

// 一時的な失敗 (IngestResult.Retryable) だけ、delaysSeconds の秒数だけ待ってから attempt をやり直す。
// 同じ日は上書きされるので、送り直しても重複しない。認証やリクエストの誤りはやり直しても直らないので、そのまま返す
suspend fun retryTransient(
    delaysSeconds: List<Long> = INGEST_RETRY_DELAYS_SECONDS,
    sleep: suspend (seconds: Long) -> Unit = { delay(it * 1_000) },
    onRetry: (waitSeconds: Long) -> Unit = {},
    attempt: suspend () -> IngestResult,
): IngestResult {
    val result = attempt()
    val wait = delaysSeconds.firstOrNull()
    if (result !is IngestResult.Retryable || wait == null) return result
    onRetry(wait)
    sleep(wait)
    return retryTransient(delaysSeconds.drop(1), sleep, onRetry, attempt)
}
