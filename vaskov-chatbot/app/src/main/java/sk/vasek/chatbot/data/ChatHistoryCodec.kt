package sk.vasek.chatbot.data

import org.json.JSONArray
import org.json.JSONObject
import sk.vasek.chatbot.domain.ChatMessage
import sk.vasek.chatbot.domain.Sender

object ChatHistoryCodec {
    fun encode(messages: List<ChatMessage>): String {
        val array = JSONArray()
        messages.forEach { message ->
            array.put(
                JSONObject()
                    .put("id", message.id)
                    .put("text", message.text)
                    .put("sender", message.sender.name)
                    .put("timestampMillis", message.timestampMillis)
            )
        }
        return array.toString()
    }

    fun decode(raw: String?): List<ChatMessage> {
        if (raw.isNullOrBlank()) return emptyList()
        return runCatching {
            val array = JSONArray(raw)
            buildList {
                for (i in 0 until array.length()) {
                    val obj = array.optJSONObject(i) ?: continue
                    val text = obj.optString("text")
                    val senderName = obj.optString("sender")
                    val sender = runCatching { Sender.valueOf(senderName) }.getOrNull() ?: continue
                    if (text.isBlank()) continue
                    add(
                        ChatMessage(
                            id = obj.optString("id").ifBlank { "${i}_${obj.optLong("timestampMillis")}" },
                            text = text,
                            sender = sender,
                            timestampMillis = obj.optLong("timestampMillis", System.currentTimeMillis())
                        )
                    )
                }
            }
        }.getOrDefault(emptyList())
    }
}
