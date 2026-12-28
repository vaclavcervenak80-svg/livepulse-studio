package sk.livepulse.studio

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.OutputStream
import java.util.Locale
import java.util.zip.GZIPInputStream

/**
 * Minimal hand-written protobuf codec and TikTok Webcast frame decoder.
 *
 * Adapted from PirateTok/live-java (0BSD license, Copyright (C) 2026 Zmole Cristian):
 * zero external protobuf/codegen dependency and direct username-only LIVE reading.
 */
object TikTokProtoCodec {
    const val MAX_WSS_FRAME_BYTES = 16 * 1024 * 1024
    const val MAX_GZIP_DECOMPRESSED_BYTES = 16 * 1024 * 1024
    const val MAX_PROTO_FIELD_BYTES = 16 * 1024 * 1024
    const val MAX_PROTO_NEST_DEPTH = 64

    private const val GZIP_MAGIC_BYTE1 = 0x1F
    private const val GZIP_MAGIC_BYTE2 = 0x8B
    private const val ENTER_ROOM_CLIENT_TYPE = 12L
    private const val MAX_VARINT_BYTES = 10

    private const val SOCIAL_ACTION_FOLLOW = 1L
    private const val SOCIAL_ACTION_SHARE_MIN = 2L
    private const val SOCIAL_ACTION_SHARE_MAX = 5L
    private const val CONTROL_ACTION_LIVE_ENDED = 3L

    /** Single decoded item from a Webcast response message list. */
    sealed interface DecodedMessage {
        /** Decoded LIVE event carrying a normalized pulse event. */
        data class Event(val event: PulseEvent) : DecodedMessage

        /** Marker indicating the host ended the LIVE stream. */
        data object LiveEnded : DecodedMessage
    }

    /** Decoded outer WebSocket PushFrame envelope. */
    data class PushFrame(
        val logId: Long,
        val payloadType: String,
        val payload: ByteArray
    )

    /** Complete decoded server frame including optional ACK and events. */
    data class DecodedServerFrame(
        val ackFrame: ByteArray?,
        val messages: List<DecodedMessage>,
        val rawMessageCount: Int
    )

    /** Minimal protobuf encoder for varint, string and byte fields. */
    class Writer {
        private val buf = ByteArrayOutputStream()

        /** Writes a base-128 varint value to the buffer. */
        fun writeVarint(value: Long) {
            var v = value
            while ((v and 0x7FL.inv()) != 0L) {
                buf.write(((v and 0x7FL) or 0x80L).toInt())
                v = v ushr 7
            }
            buf.write(v.toInt())
        }

        /** Writes an unsigned 64-bit varint field. */
        fun writeUint64(field: Int, v: Long) {
            writeVarint(field.toLong() shl 3)
            writeVarint(v)
        }

        /** Writes a signed 64-bit field using varint encoding. */
        fun writeInt64(field: Int, v: Long) = writeUint64(field, v)

        /** Writes a UTF-8 length-delimited string field. */
        fun writeString(field: Int, v: String) {
            writeBytes(field, v.toByteArray(Charsets.UTF_8))
        }

        /** Writes a length-delimited raw byte field. */
        fun writeBytes(field: Int, v: ByteArray) {
            writeVarint((field.toLong() shl 3) or 2L)
            writeVarint(v.size.toLong())
            buf.write(v, 0, v.size)
        }

        /** Returns the encoded protobuf bytes. */
        fun toByteArray(): ByteArray = buf.toByteArray()
    }

    /** Encodes a protobuf message using the provided writer block. */
    inline fun encode(block: Writer.() -> Unit): ByteArray = Writer().apply(block).toByteArray()

    /** Builds a Webcast heartbeat frame for the numeric room ID. */
    fun buildHeartbeat(roomId: String): ByteArray {
        val numericRoomId = roomId.toLongOrNull() ?: return ByteArray(0)
        val inner = encode { writeUint64(1, numericRoomId) }
        return encode {
            writeString(6, "pb")
            writeString(7, "hb")
            writeBytes(8, inner)
        }
    }

    /** Builds an audience enter-room frame for the numeric room ID. */
    fun buildEnterRoom(roomId: String): ByteArray {
        val numericRoomId = roomId.toLongOrNull() ?: return ByteArray(0)
        val inner = encode {
            writeInt64(1, numericRoomId)
            writeInt64(4, ENTER_ROOM_CLIENT_TYPE)
            writeString(5, "audience")
            writeString(9, "0")
        }
        return encode {
            writeString(6, "pb")
            writeString(7, "im_enter_room")
            writeBytes(8, inner)
        }
    }

    /** Builds an acknowled acknowledgement frame with log ID and internal extension. */
    fun buildAck(logId: Long, internalExt: ByteArray): ByteArray = encode {
        writeString(6, "pb")
        writeString(7, "ack")
        writeUint64(2, logId)
        writeBytes(8, internalExt)
    }

    /** Decompresses gzip payloads within the safety limit or returns data unchanged. */
    fun decompressIfGzipped(data: ByteArray): ByteArray {
        if (data.size >= 2 &&
            (data[0].toInt() and 0xFF) == GZIP_MAGIC_BYTE1 &&
            (data[1].toInt() and 0xFF) == GZIP_MAGIC_BYTE2
        ) {
            GZIPInputStream(ByteArrayInputStream(data)).use { gis ->
                val bounded = BoundedByteArrayOutputStream(MAX_GZIP_DECOMPRESSED_BYTES)
                val chunk = ByteArray(8192)
                while (true) {
                    val read = gis.read(chunk)
                    if (read <= 0) break
                    bounded.write(chunk, 0, read)
                }
                return bounded.toByteArray()
            }
        }
        return data
    }

    /** Decodes the outer WebSocket frame envelope. */
    fun decodePushFrame(raw: ByteArray): PushFrame {
        val map = decode(raw)
        return PushFrame(
            logId = map.getVarint(2),
            payloadType = map.getString(7),
            payload = map.getRawBytes(8)
        )
    }

    /** Decodes a full WebSocket frame into events, ACK and live-ended markers. */
    fun decodeServerFrame(
        raw: ByteArray,
        fallbackTime: Long = System.currentTimeMillis()
    ): DecodedServerFrame {
        if (raw.size > MAX_WSS_FRAME_BYTES) {
            throw IOException("WebSocket message exceeds max size ($MAX_WSS_FRAME_BYTES bytes)")
        }
        val frame = decodePushFrame(raw)
        if (frame.payloadType != "msg" || frame.payload.isEmpty()) {
            return DecodedServerFrame(ackFrame = null, messages = emptyList(), rawMessageCount = 0)
        }
        val payload = decompressIfGzipped(frame.payload)
        val response = decode(payload)

        val needsAck = response.getBool(9)
        val internalExt = response.getRawBytes(5)
        val ackFrame = if (needsAck && internalExt.isNotEmpty()) {
            buildAck(frame.logId, internalExt)
        } else null

        val responseMessages = response.getRepeatedMessages(1)
        val decoded = mutableListOf<DecodedMessage>()
        for (msg in responseMessages) {
            val method = msg.getString(1)
            val msgPayload = msg.getRawBytes(2)
            val wrapperMsgId = msg.getVarint(3)
            if (method.isBlank() || msgPayload.isEmpty()) continue
            try {
                decodeWebcastMessage(method, msgPayload, wrapperMsgId, fallbackTime)?.let(decoded::add)
            } catch (_: RuntimeException) {
                // Skip malformed individual message without tearing down the stream.
            }
        }
        return DecodedServerFrame(
            ackFrame = ackFrame,
            messages = decoded,
            rawMessageCount = responseMessages.size
        )
    }

    internal fun decodeWebcastMessage(
        method: String,
        payload: ByteArray,
        wrapperMsgId: Long = 0L,
        fallbackTime: Long = System.currentTimeMillis()
    ): DecodedMessage? {
        return when (method) {
            "WebcastChatMessage" -> decodeChat(decode(payload), wrapperMsgId, fallbackTime)?.let { DecodedMessage.Event(it) }
            "WebcastGiftMessage" -> decodeGift(decode(payload), wrapperMsgId, fallbackTime)?.let { DecodedMessage.Event(it) }
            "WebcastLikeMessage" -> decodeLike(decode(payload), wrapperMsgId, fallbackTime)?.let { DecodedMessage.Event(it) }
            "WebcastSocialMessage" -> decodeSocial(decode(payload), wrapperMsgId, fallbackTime)?.let { DecodedMessage.Event(it) }
            "WebcastControlMessage" -> {
                val msg = decode(payload)
                if (msg.getVarint(2) == CONTROL_ACTION_LIVE_ENDED) DecodedMessage.LiveEnded else null
            }
            else -> null
        }
    }

    private data class DecodedUser(
        val uniqueId: String,
        val displayName: String,
        val avatarUrl: String
    ) {
        val label: String
            get() = if (uniqueId.isNotBlank()) "@$uniqueId" else displayName

        val hasIdentity: Boolean
            get() = uniqueId.isNotBlank() || displayName.isNotBlank()
    }

    private fun decodeUser(userMsg: ProtoMap): DecodedUser {
        val rawUnique = userMsg.getString(38).ifBlank { userMsg.getString(46) }
        val uniqueId = rawUnique.trim().trimStart('@')
        val displayName = userMsg.getString(3).trim()
        val avatarUrl = userMsg.getMessage(9).getStringList(1).firstOrNull()?.trim().orEmpty()
        return DecodedUser(uniqueId, displayName, avatarUrl)
    }

    private fun decodeCommonMeta(msg: ProtoMap, wrapperMsgId: Long, fallbackTime: Long): Pair<String, Long> {
        val common = msg.getMessage(1)
        val msgIdNum = common.getVarint(2).takeIf { it > 0L } ?: wrapperMsgId
        val rawTime = common.getVarint(4)
        val timeMs = when {
            rawTime <= 0L -> fallbackTime
            rawTime < 10_000_000_000L -> rawTime * 1000L
            else -> rawTime
        }
        val msgId = if (msgIdNum > 0L) msgIdNum.toString() else ""
        return msgId to timeMs
    }

    private fun decodeChat(msg: ProtoMap, wrapperMsgId: Long, fallbackTime: Long): PulseEvent? {
        val user = decodeUser(msg.getMessage(2))
        if (!user.hasIdentity) return null
        val text = msg.getString(3).trim()
        if (text.isBlank()) return null
        val (msgId, timeMs) = decodeCommonMeta(msg, wrapperMsgId, fallbackTime)
        val stableId = msgId.ifBlank { "live:chat:$timeMs:${user.uniqueId}:${text.hashCode()}" }
        return PulseEvent(
            id = stableNumericId(stableId),
            type = EventType.COMMENT,
            user = user.label,
            text = text,
            amount = 0,
            time = timeMs,
            read = false,
            messageId = stableId,
            displayName = user.displayName,
            avatarUrl = user.avatarUrl,
            source = "LIVE",
            uniqueId = user.uniqueId
        )
    }

    private fun decodeGift(msg: ProtoMap, wrapperMsgId: Long, fallbackTime: Long): PulseEvent? {
        val user = decodeUser(msg.getMessage(7))
        if (!user.hasIdentity) return null
        val giftStruct = msg.getMessage(15)
        val giftType = giftStruct.getVarint(11)
        val repeatEnd = msg.getVarint(9)
        // Combo gifts (type == 1) emit running updates until repeatEnd == 1.
        if (giftType == 1L && repeatEnd != 1L) return null

        val giftIdNum = msg.getVarint(2).takeIf { it > 0L } ?: giftStruct.getVarint(5)
        val giftName = giftStruct.getString(16).trim()
        val diamondCount = giftStruct.getVarint(12).coerceAtLeast(0L)
        val repeatCount = msg.getVarint(5).coerceAtLeast(0L)
        val comboCount = msg.getVarint(6).coerceAtLeast(0L)
        val effectiveCount = maxOf(repeatCount, comboCount, 1L)
            .coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        val safeDiamond = diamondCount.coerceAtMost(Int.MAX_VALUE.toLong())
        val amount = if (effectiveCount > 0 && safeDiamond > Int.MAX_VALUE.toLong() / effectiveCount) {
            Int.MAX_VALUE
        } else {
            (safeDiamond * effectiveCount).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        }
        val giftId = if (giftIdNum > 0L) giftIdNum.toString() else giftName.lowercase(Locale.ROOT)

        val (msgId, timeMs) = decodeCommonMeta(msg, wrapperMsgId, fallbackTime)
        val stableId = msgId.ifBlank { "live:gift:$timeMs:${user.uniqueId}:$giftId:$effectiveCount" }
        return PulseEvent(
            id = stableNumericId(stableId),
            type = EventType.GIFT,
            user = user.label,
            text = "",
            amount = amount,
            time = timeMs,
            read = false,
            messageId = stableId,
            displayName = user.displayName,
            avatarUrl = user.avatarUrl,
            source = "LIVE",
            uniqueId = user.uniqueId,
            giftId = giftId,
            giftName = giftName,
            comboCount = effectiveCount
        )
    }

    private fun decodeLike(msg: ProtoMap, wrapperMsgId: Long, fallbackTime: Long): PulseEvent? {
        val user = decodeUser(msg.getMessage(5))
        if (!user.hasIdentity) return null
        val count = msg.getVarint(2).coerceIn(0L, Int.MAX_VALUE.toLong()).toInt()
        val (msgId, timeMs) = decodeCommonMeta(msg, wrapperMsgId, fallbackTime)
        val stableId = msgId.ifBlank { "live:like:$timeMs:${user.uniqueId}:$count" }
        return PulseEvent(
            id = stableNumericId(stableId),
            type = EventType.LIKE,
            user = user.label,
            text = "",
            amount = count,
            time = timeMs,
            read = false,
            messageId = stableId,
            displayName = user.displayName,
            avatarUrl = user.avatarUrl,
            source = "LIVE",
            uniqueId = user.uniqueId
        )
    }

    private fun decodeSocial(msg: ProtoMap, wrapperMsgId: Long, fallbackTime: Long): PulseEvent? {
        val action = msg.getVarint(4)
        val type = when {
            action == SOCIAL_ACTION_FOLLOW -> EventType.FOLLOW
            action in SOCIAL_ACTION_SHARE_MIN..SOCIAL_ACTION_SHARE_MAX -> EventType.SHARE
            else -> return null
        }
        val user = decodeUser(msg.getMessage(2))
        if (!user.hasIdentity) return null
        val (msgId, timeMs) = decodeCommonMeta(msg, wrapperMsgId, fallbackTime)
        val stableId = msgId.ifBlank { "live:${type.name.lowercase(Locale.ROOT)}:$timeMs:${user.uniqueId}" }
        return PulseEvent(
            id = stableNumericId(stableId),
            type = type,
            user = user.label,
            text = "",
            amount = 0,
            time = timeMs,
            read = false,
            messageId = stableId,
            displayName = user.displayName,
            avatarUrl = user.avatarUrl,
            source = "LIVE",
            uniqueId = user.uniqueId
        )
    }

    private fun stableNumericId(stableId: String): Long =
        stableId.hashCode().toLong() and Long.MAX_VALUE

    /** Decodes arbitrary protobuf bytes into a field map with nesting guard. */
    fun decode(data: ByteArray, decodeDepth: Int = 0): ProtoMap {
        if (decodeDepth > MAX_PROTO_NEST_DEPTH) {
            throw IllegalArgumentException("protobuf nesting exceeds max depth ($MAX_PROTO_NEST_DEPTH)")
        }
        return Reader(data, 0, data.size, decodeDepth).readMessage()
    }

    /** Field map wrapper with typed accessors for decoded protobuf values. */
    class ProtoMap(
        private val fields: Map<Int, List<Any>>,
        private val decodeDepth: Int
    ) {
        /** Returns the first varint value for the field, or zero. */
        fun getVarint(field: Int): Long {
            val first = fields[field]?.firstOrNull() ?: return 0L
            return first as? Long ?: 0L
        }

        /** Returns true when the varint field is non-zero. */
        fun getBool(field: Int): Boolean = getVarint(field) != 0L

        /** Returns raw bytes for a length-delimited field or an empty array. */
        fun getRawBytes(field: Int): ByteArray {
            val first = fields[field]?.firstOrNull() ?: return EMPTY_BYTES
            return first as? ByteArray ?: EMPTY_BYTES
        }

        /** Returns a UTF-8 decoded string field or an empty string. */
        fun getString(field: Int): String {
            val bytes = getRawBytes(field)
            return if (bytes.isEmpty()) "" else String(bytes, Charsets.UTF_8)
        }

        /** Returns all non-empty UTF-8 strings for a repeated field. */
        fun getStringList(field: Int): List<String> {
            val values = fields[field] ?: return emptyList()
            val result = ArrayList<String>(values.size)
            for (value in values) {
                if (value is ByteArray && value.isNotEmpty()) {
                    result.add(String(value, Charsets.UTF_8))
                }
            }
            return result
        }

        /** Decodes a nested message field or returns an empty map. */
        fun getMessage(field: Int): ProtoMap {
            val raw = getRawBytes(field)
            return if (raw.isNotEmpty()) decode(raw, decodeDepth + 1) else EMPTY_MAP
        }

        /** Decodes all nested messages for a repeated field. */
        fun getRepeatedMessages(field: Int): List<ProtoMap> {
            val values = fields[field] ?: return emptyList()
            val result = ArrayList<ProtoMap>(values.size)
            for (value in values) {
                if (value is ByteArray && value.isNotEmpty()) {
                    result.add(decode(value, decodeDepth + 1))
                }
            }
            return result
        }

        /** Shared empty constants for missing protobuf fields. */
        companion object {
            private val EMPTY_BYTES = ByteArray(0)
            private val EMPTY_MAP = ProtoMap(emptyMap(), 0)
        }
    }

    private class Reader(
        private val data: ByteArray,
        offset: Int,
        length: Int,
        private val decodeDepth: Int
    ) {
        private var pos = offset
        private val end = offset + length

        private fun readVarint(): Long {
            var result = 0L
            var shift = 0
            var iterations = 0
            while (pos < end) {
                if (++iterations > MAX_VARINT_BYTES) {
                    throw IllegalArgumentException("varint too long")
                }
                val b = data[pos++].toInt() and 0xFF
                result = result or ((b and 0x7F).toLong() shl shift)
                if ((b and 0x80) == 0) return result
                shift += 7
            }
            throw IllegalArgumentException("truncated varint")
        }

        private fun readLenDelim(): ByteArray {
            val lenLong = readVarint()
            if (lenLong < 0L || lenLong > MAX_PROTO_FIELD_BYTES.toLong()) {
                throw IllegalArgumentException("length-delimited field too large")
            }
            val len = lenLong.toInt()
            if (len > end - pos) {
                throw IllegalArgumentException("truncated length-delimited field")
            }
            val out = data.copyOfRange(pos, pos + len)
            pos += len
            return out
        }

        private fun skipFixed(bytes: Int) {
            if (bytes > end - pos) {
                throw IllegalArgumentException("truncated fixed-width field")
            }
            pos += bytes
        }

        fun readMessage(): ProtoMap {
            val fields = HashMap<Int, MutableList<Any>>()
            while (pos < end) {
                val tag = readVarint()
                val fieldNum = (tag ushr 3).toInt()
                val wireType = (tag and 7L).toInt()
                if (fieldNum == 0) break
                val value: Any = when (wireType) {
                    0 -> readVarint()
                    1 -> {
                        skipFixed(8)
                        0L
                    }
                    2 -> readLenDelim()
                    5 -> {
                        skipFixed(4)
                        0L
                    }
                    else -> throw IllegalArgumentException("unknown wire type: $wireType")
                }
                fields.getOrPut(fieldNum) { ArrayList() }.add(value)
            }
            return ProtoMap(fields, decodeDepth)
        }
    }

    private class BoundedByteArrayOutputStream(private val maxBytes: Int) : OutputStream() {
        private val buf = ByteArrayOutputStream()

        override fun write(b: Int) {
            if (buf.size() + 1 > maxBytes) {
                throw IOException("decompressed gzip payload exceeds max size ($maxBytes bytes)")
            }
            buf.write(b)
        }

        override fun write(b: ByteArray, off: Int, len: Int) {
            if (len < 0 || off < 0 || off + len > b.size) {
                throw IndexOutOfBoundsException()
            }
            if (buf.size() + len > maxBytes) {
                throw IOException("decompressed gzip payload exceeds max size ($maxBytes bytes)")
            }
            buf.write(b, off, len)
        }

        fun toByteArray(): ByteArray = buf.toByteArray()
    }
}
