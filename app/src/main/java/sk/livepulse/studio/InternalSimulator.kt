package sk.livepulse.studio

import android.os.Handler

class InternalSimulator(
    private val handler: Handler,
    private val intervalMillis: () -> Long,
    private val nextEvent: () -> PulseEvent
) : EventSource {
    private var running = false
    private var emit: ((PulseEvent) -> Unit)? = null
    private val tick = object : Runnable {
        override fun run() {
            if (!running) return
            emit?.invoke(nextEvent())
            if (running) handler.postDelayed(this, intervalMillis().coerceAtLeast(1_000L))
        }
    }

    override fun start(emit: (PulseEvent) -> Unit) {
        this.emit = emit
        if (running) return
        running = true
        handler.postDelayed(tick, intervalMillis().coerceAtLeast(1_000L))
    }

    override fun stop() {
        running = false
        handler.removeCallbacks(tick)
        emit = null
    }
}
