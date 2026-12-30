package sk.vasek.chatbot.domain

import java.util.UUID

enum class Sender {
    USER,
    BOT
}

data class ChatMessage(
    val id: String = UUID.randomUUID().toString(),
    val text: String,
    val sender: Sender,
    val timestampMillis: Long = System.currentTimeMillis()
)

enum class ChatStatus {
    IDLE,
    GENERATING,
    ERROR
}

data class ChatUiState(
    val messages: List<ChatMessage> = emptyList(),
    val draft: String = "",
    val status: ChatStatus = ChatStatus.IDLE,
    val modelName: String = DEFAULT_MODEL_NAME,
    val modelDraft: String = DEFAULT_MODEL_NAME,
    val modelError: String? = null,
    val lastAnnouncement: String = "",
    val errorMessage: String? = null
) {
    companion object {
        const val DEFAULT_MODEL_NAME = "vaskov-priatelsky-model"
    }
}
