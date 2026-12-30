package com.vyre.client

import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * VYRE-owned game-runtime host.
 *
 * The host owns lifecycle, a fixed 20 TPS update loop and normalized input
 * delivery. A Minecraft-version-specific backend must implement the interface
 * before any game can start. No Minecraft backend is bundled yet.
 */
internal class VyreEngineCore(
    private val input: VyreInputBridge,
    private val backend: VyreGameBackend? = null
) {
    enum class State { STOPPED, STARTING, RUNNING, PAUSED, STOPPING, FAILED }

    private val state = AtomicReference(State.STOPPED)
    private val inputAdapter = VyreLwjglInputAdapter()
    private val worker = Executors.newSingleThreadExecutor { task ->
        Thread(task, "VYRE-GameLoop").apply { isDaemon = true }
    }
    @Volatile private var lastError: String? = null
    @Volatile private var ticks: Long = 0
    @Volatile private var deliveredInputEvents: Long = 0

    fun start(): Boolean {
        val gameBackend = backend ?: run {
            lastError = "No Minecraft game backend is installed"
            return false
        }
        if (!state.compareAndSet(State.STOPPED, State.STARTING)) return false
        worker.execute {
            try {
                gameBackend.initialize()
                if (state.get() == State.STARTING) state.set(State.RUNNING)
                val tickNanos = 1_000_000_000L / TICKS_PER_SECOND
                var nextTick = System.nanoTime()
                while (state.get() == State.RUNNING || state.get() == State.PAUSED) {
                    if (state.get() == State.PAUSED) {
                        TimeUnit.MILLISECONDS.sleep(10)
                        nextTick = System.nanoTime() + tickNanos
                        continue
                    }
                    val pendingInput = input.drain()
                    inputAdapter.dispatch(pendingInput, gameBackend)
                    deliveredInputEvents += pendingInput.size
                    val now = System.nanoTime()
                    if (now >= nextTick) {
                        gameBackend.tick(1.0 / TICKS_PER_SECOND)
                        ticks++
                        nextTick += tickNanos
                        if (now - nextTick > tickNanos * 5) nextTick = now + tickNanos
                    } else {
                        TimeUnit.NANOSECONDS.sleep((nextTick - now).coerceAtMost(2_000_000L))
                    }
                }
            } catch (interrupted: InterruptedException) {
                Thread.currentThread().interrupt()
            } catch (error: Exception) {
                lastError = error.message ?: error.javaClass.simpleName
                state.set(State.FAILED)
            } finally {
                input.releaseAll()
                try { gameBackend.shutdown() } catch (error: Exception) {
                    if (lastError == null) lastError = error.message ?: "Backend shutdown failed"
                }
                if (state.get() != State.FAILED) state.set(State.STOPPED)
            }
        }
        return true
    }

    fun pause() {
        if (state.compareAndSet(State.RUNNING, State.PAUSED)) input.releaseAll()
    }

    fun resume() {
        state.compareAndSet(State.PAUSED, State.RUNNING)
    }

    fun stop() {
        val current = state.get()
        if (current == State.RUNNING || current == State.PAUSED || current == State.STARTING) {
            state.set(State.STOPPING)
            input.releaseAll()
        }
    }

    fun diagnostics(): JSONObject = JSONObject()
        .put("state", state.get().name.lowercase())
        .put("backendAvailable", backend != null)
        .put("inputAdapterReady", true)
        .put("ticks", ticks)
        .put("targetTps", TICKS_PER_SECOND)
        .put("deliveredInputEvents", deliveredInputEvents)
        .put("lastError", lastError)

    companion object {
        private const val TICKS_PER_SECOND = 20
    }
}

/**
 * Version-specific Minecraft runtime integration point.
 * Implementations must keep GL calls on the owning render thread.
 */
internal interface VyreGameBackend : VyreLwjglInputCallbacks {
    fun initialize()
    fun tick(deltaSeconds: Double)
    fun shutdown()
}
