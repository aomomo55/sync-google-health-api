package com.syncgooglehealth.app

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

class IngestRetryTest {
    private val ok = IngestResult.Success(IngestOk(written = 1, notes = null))
    private val busy = IngestResult.Retryable("busy")

    // 決められた順に結果を返し、呼ばれた回数と待った秒数を記録する
    private class Script(private val results: List<IngestResult>) {
        val sleeps = mutableListOf<Long>()
        val retries = mutableListOf<Long>()
        var calls = 0
            private set

        fun run(delays: List<Long>): IngestResult = runBlocking {
            retryTransient(
                delaysSeconds = delays,
                sleep = { sleeps.add(it) },
                onRetry = { retries.add(it) },
            ) { results[calls++] }
        }
    }

    @Test
    fun returnsSuccessWithoutWaiting() {
        val script = Script(listOf(ok))
        assertEquals(ok, script.run(listOf(30L)))
        assertEquals(1, script.calls)
        assertEquals(emptyList<Long>(), script.sleeps)
    }

    @Test
    fun retriesATransientFailureAfterWaiting() {
        val script = Script(listOf(busy, ok))
        assertEquals(ok, script.run(listOf(30L)))
        assertEquals(2, script.calls)
        assertEquals(listOf(30L), script.sleeps)
        assertEquals(listOf(30L), script.retries)
    }

    @Test
    fun returnsTheLastTransientFailureWhenRetriesRunOut() {
        val script = Script(listOf(busy, busy, busy))
        assertEquals(busy, script.run(listOf(10L, 20L)))
        assertEquals(3, script.calls)
        assertEquals(listOf(10L, 20L), script.sleeps)
    }

    @Test
    fun doesNotRetryFailuresThatRetryingCannotFix() {
        val clientError = IngestResult.ClientError("bad request")
        listOf(IngestResult.Unauthorized, clientError).forEach { failure ->
            val script = Script(listOf(failure, ok))
            assertEquals(failure, script.run(listOf(30L)))
            assertEquals(1, script.calls)
            assertEquals(emptyList<Long>(), script.sleeps)
        }
    }

    @Test
    fun retriesOnceByDefault() {
        assertEquals(listOf(30L), INGEST_RETRY_DELAYS_SECONDS)
    }
}
