package sk.vasek.chatbot.data

import kotlinx.coroutines.flow.Flow
import sk.vasek.chatbot.domain.ChatMessage

interface ChatRepository {
    val modelNameFlow: Flow<String>
    val historyFlow: Flow<List<ChatMessage>>

    suspend fun saveModelName(modelName: String)
    suspend fun saveHistory(messages: List<ChatMessage>)
    suspend fun clearHistory()
}
