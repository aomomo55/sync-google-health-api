package com.syncgooglehealth.app

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

// 記録を送った結果
enum class FailureReportResult {
    // 届いた。端末から消す
    DELIVERED,

    // サーバーが中身を受け付けなかった。送り直しても通らないので端末から消す
    REJECTED,

    // 届かなかった (通信の失敗、サーバーが古く経路が無いなど)。残して次の成功のときに送り直す
    NOT_DELIVERED,
}

// 応答のステータスコードから結果を決める (テスト可能にするため分離)
fun classifyFailureReport(code: Int): FailureReportResult = when (code) {
    in 200..299 -> FailureReportResult.DELIVERED
    400, 413 -> FailureReportResult.REJECTED
    else -> FailureReportResult.NOT_DELIVERED
}

// 送れなかった送信の記録をサーバーへ送る (ADR 0035)。
// 補助の機能なので、時間は短めに区切り、届かなければ記録を残して次の成功のときに送り直す
object SyncFailureReporter {
    private const val CONNECT_TIMEOUT_SECONDS = 15L
    // 応答までの全体の上限。サーバーはノートも書くが、届かなくても次に送り直せばよい
    private const val CALL_TIMEOUT_SECONDS = 60L

    private val client = OkHttpClient.Builder()
        .followRedirects(false)
        .followSslRedirects(false)
        .connectTimeout(CONNECT_TIMEOUT_SECONDS, TimeUnit.SECONDS)
        .callTimeout(CALL_TIMEOUT_SECONDS, TimeUnit.SECONDS)
        .build()

    private val JSON_TYPE = "application/json; charset=utf-8".toMediaType()

    suspend fun post(serverUrl: String, token: String, records: List<SyncFailureRecord>): FailureReportResult =
        withContext(Dispatchers.IO) { postBlocking(serverUrl, token, records) }

    private fun postBlocking(serverUrl: String, token: String, records: List<SyncFailureRecord>): FailureReportResult {
        if (records.isEmpty()) return FailureReportResult.DELIVERED
        val url = "${serverUrl.trim().trimEnd('/')}/api/sync-failures".toHttpUrlOrNull()
        if (url == null || url.scheme != "https") return FailureReportResult.NOT_DELIVERED
        val body = Json.encodeToString(SyncFailureReport.serializer(), SyncFailureReport(records))
        val request = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer $token")
            .post(body.toRequestBody(JSON_TYPE))
            .build()
        return try {
            client.newCall(request).execute().use { classifyFailureReport(it.code) }
        } catch (_: IOException) {
            FailureReportResult.NOT_DELIVERED
        }
    }
}
