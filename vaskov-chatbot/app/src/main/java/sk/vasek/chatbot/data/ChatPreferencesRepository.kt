package sk.vasek.chatbot.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import sk.vasek.chatbot.domain.ChatMessage
import sk.vasek.chatbot.domain.ChatUiState

private val Context.chatDataStore by preferencesDataStore(name = "chat_prefs")

class ChatPreferencesRepository(private val context: Context) : ChatRepository {

    private object Keys {
        val MODEL_NAME = stringPreferencesKey("model_name")
        val HISTORY_JSON = stringPreferencesKey("history_json")
    }

    override val modelNameFlow: Flow<String> = context.chatDataStore.data.map { prefs ->
        prefs[Keys.MODEL_NAME]?.takeIf { it.isNotBlank() } ?: ChatUiState.DEFAULT_MODEL_NAME
    }

    override val historyFlow: Flow<List<ChatMessage>> = context.chatDataStore.data.map { prefs ->
        ChatHistoryCodec.decode(prefs[Keys.HISTORY_JSON])
    }

    override suspend fun saveModelName(modelName: String) {
        val safe = modelName.trim()
        context.chatDataStore.edit { prefs ->
            prefs[Keys.MODEL_NAME] = safe
        }
    }

    override suspend fun saveHistory(messages: List<ChatMessage>) {
        context.chatDataStore.edit { prefs ->
            prefs[Keys.HISTORY_JSON] = ChatHistoryCodec.encode(messages)
        }
    }

    override suspend fun clearHistory() {
        context.chatDataStore.edit { prefs ->
            prefs.remove(Keys.HISTORY_JSON)
        }
    }
}
