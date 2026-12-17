package com.syncgooglehealth.app

import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

// 送れなかった送信の記録 (ADR 0035)。次に送信が成功したときにサーバーへまとめて送り、
// サーバーが Obsidian の「送信の失敗」のノートに書く。健康データの値やトークンは入れない
@Serializable
data class SyncFailureRecord(
    // 送信を試した時刻 (オフセット付きの ISO 8601)
    val at: String,
    // 定期送信なら true、画面のボタンなら false
    val background: Boolean,
    // サーバーの SYNC_FAILURE_KINDS と同じ値 (retryable / auth / failed)
    val kind: String,
    val message: String,
)

@Serializable
data class SyncFailureReport(val failures: List<SyncFailureRecord>)

// 端末にためる件数。サーバーが 1 回で受け付ける件数 (MAX_SYNC_FAILURES_PER_REQUEST) と同じ
const val MAX_PENDING_SYNC_FAILURES = 50

// 1 件の文の長さ。サーバーの MAX_SYNC_FAILURE_MESSAGE と同じ (どちらも UTF-16 の文字数で数える)
const val MAX_SYNC_FAILURE_MESSAGE_CHARS = 500

private val failureListSerializer = ListSerializer(SyncFailureRecord.serializer())
private val failureTimeFormat: DateTimeFormatter = DateTimeFormatter.ISO_OFFSET_DATE_TIME

// サーバーへ送る種類。成功は記録しない
fun syncFailureKind(status: SyncStatus): String? = when (status) {
    SyncStatus.OK -> null
    SyncStatus.RETRYABLE -> "retryable"
    SyncStatus.AUTH_ERROR -> "auth"
    SyncStatus.FAILED -> "failed"
}

// 長すぎる文を切る。サロゲートペアの途中で切ると文字化けするので、その 1 文字ごと落とす
fun truncateFailureMessage(message: String): String {
    val flat = message.trim()
    if (flat.length <= MAX_SYNC_FAILURE_MESSAGE_CHARS) return flat
    val cut = flat.take(MAX_SYNC_FAILURE_MESSAGE_CHARS)
    return if (cut.last().isHighSurrogate()) cut.dropLast(1) else cut
}

fun syncFailureRecord(
    nowMillis: Long,
    zone: ZoneId,
    background: Boolean,
    status: SyncStatus,
    message: String,
): SyncFailureRecord? {
    val kind = syncFailureKind(status) ?: return null
    val at = Instant.ofEpochMilli(nowMillis).atZone(zone).toOffsetDateTime().truncatedTo(ChronoUnit.SECONDS)
    return SyncFailureRecord(at.format(failureTimeFormat), background, kind, truncateFailureMessage(message))
}

// 新しい記録を足し、古いものから捨てて MAX_PENDING_SYNC_FAILURES 件までにする
fun addPendingFailure(pending: List<SyncFailureRecord>, record: SyncFailureRecord): List<SyncFailureRecord> =
    (pending + record).takeLast(MAX_PENDING_SYNC_FAILURES)

// サーバーに届いた記録を除く。送っている間に増えた記録は残す
fun removeDeliveredFailures(
    pending: List<SyncFailureRecord>,
    delivered: List<SyncFailureRecord>,
): List<SyncFailureRecord> {
    val sent = delivered.toSet()
    return pending.filterNot { it in sent }
}

fun encodePendingFailures(records: List<SyncFailureRecord>): String =
    Json.encodeToString(failureListSerializer, records)

// 壊れた保存値は記録を諦めて空にする (送信そのものを止めないため)
fun decodePendingFailures(stored: String?): List<SyncFailureRecord> {
    if (stored.isNullOrEmpty()) return emptyList()
    return runCatching { Json.decodeFromString(failureListSerializer, stored) }.getOrDefault(emptyList())
}
