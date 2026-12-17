package com.syncgooglehealth.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class SyncFailureLogTest {
    private val zone = ZoneId.of("Asia/Tokyo")
    private val now = LocalDateTime.of(2026, 12, 17, 3, 12, 45, 123_000_000).atZone(zone).toInstant().toEpochMilli()

    private fun record(n: Int) = SyncFailureRecord(
        at = "2026-12-17T03:%02d:00+09:00".format(n % 60),
        background = true,
        kind = "retryable",
        message = "failure $n",
    )

    @Test
    fun doesNotRecordASuccess() {
        assertNull(syncFailureRecord(now, zone, background = true, status = SyncStatus.OK, message = "ok"))
    }

    @Test
    fun recordsTheTimeInJapanWithItsOffsetAndWithoutFractions() {
        val r = syncFailureRecord(now, zone, background = true, status = SyncStatus.RETRYABLE, message = " timeout ")
        assertEquals(SyncFailureRecord("2026-12-17T03:12:45+09:00", true, "retryable", "timeout"), r)
    }

    @Test
    fun mapsEachFailureToTheServerKind() {
        assertEquals("retryable", syncFailureKind(SyncStatus.RETRYABLE))
        assertEquals("auth", syncFailureKind(SyncStatus.AUTH_ERROR))
        assertEquals("failed", syncFailureKind(SyncStatus.FAILED))
        assertEquals("failed", syncFailureRecord(now, zone, background = false, status = SyncStatus.FAILED, message = "x")?.kind)
        assertEquals(false, syncFailureRecord(now, zone, background = false, status = SyncStatus.FAILED, message = "x")?.background)
    }

    @Test
    fun cutsLongMessagesToTheServerLimit() {
        val long = "あ".repeat(MAX_SYNC_FAILURE_MESSAGE_CHARS + 10)
        assertEquals(MAX_SYNC_FAILURE_MESSAGE_CHARS, truncateFailureMessage(long).length)
    }

    @Test
    fun doesNotCutASurrogatePairInHalf() {
        // 絵文字は UTF-16 で 2 文字。上限の位置で前半だけが残らないようにする
        val text = "a".repeat(MAX_SYNC_FAILURE_MESSAGE_CHARS - 1) + "😀" + "b"
        val cut = truncateFailureMessage(text)
        assertEquals(MAX_SYNC_FAILURE_MESSAGE_CHARS - 1, cut.length)
        assertTrue(cut.all { !it.isSurrogate() })
    }

    @Test
    fun keepsOnlyTheNewestRecords() {
        val pending = (1..MAX_PENDING_SYNC_FAILURES).map(::record)
        val next = addPendingFailure(pending, record(99))
        assertEquals(MAX_PENDING_SYNC_FAILURES, next.size)
        assertEquals(record(2), next.first())
        assertEquals(record(99), next.last())
    }

    @Test
    fun keepsRecordsAddedWhileSending() {
        val sent = listOf(record(1), record(2))
        val pending = sent + record(3)
        assertEquals(listOf(record(3)), removeDeliveredFailures(pending, sent))
    }

    @Test
    fun savedRecordsRoundTrip() {
        val records = listOf(record(1), record(2).copy(background = false, kind = "auth"))
        assertEquals(records, decodePendingFailures(encodePendingFailures(records)))
    }

    @Test
    fun brokenSavedValueBecomesEmpty() {
        assertEquals(emptyList<SyncFailureRecord>(), decodePendingFailures(null))
        assertEquals(emptyList<SyncFailureRecord>(), decodePendingFailures("{not json"))
    }

    @Test
    fun dropsRecordsTheServerRejectsAndKeepsTheRestForLater() {
        assertEquals(FailureReportResult.DELIVERED, classifyFailureReport(200))
        assertEquals(FailureReportResult.REJECTED, classifyFailureReport(400))
        assertEquals(FailureReportResult.REJECTED, classifyFailureReport(413))
        // 古いサーバー (経路が無い)、トークンの誤り、サーバーの不調は、直れば届くので残す
        assertEquals(FailureReportResult.NOT_DELIVERED, classifyFailureReport(404))
        assertEquals(FailureReportResult.NOT_DELIVERED, classifyFailureReport(401))
        assertEquals(FailureReportResult.NOT_DELIVERED, classifyFailureReport(503))
    }
}
