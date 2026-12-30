package sk.vasek.chatbot.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import sk.vasek.chatbot.data.ChatRepository
import sk.vasek.chatbot.domain.ChatMessage
import sk.vasek.chatbot.domain.ChatStatus
import sk.vasek.chatbot.domain.ChatUiState
import sk.vasek.chatbot.domain.LocalReplyEngine
import sk.vasek.chatbot.domain.ModelNameValidator
import sk.vasek.chatbot.domain.Sender

class ChatViewModel(
    private val repository: ChatRepository,
    private val replyEngine: LocalReplyEngine = LocalReplyEngine()
) : ViewModel() {

    private val _uiState = MutableStateFlow(ChatUiState())
    val uiState: StateFlow<ChatUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            repository.modelNameFlow.collectLatest { modelName ->
                _uiState.update { state ->
                    val shouldSyncDraft = state.modelDraft == state.modelName || state.modelDraft.isBlank()
                    state.copy(
                        modelName = modelName,
                        modelDraft = if (shouldSyncDraft) modelName else state.modelDraft
                    )
                }
            }
        }
        viewModelScope.launch {
            repository.historyFlow.collectLatest { history ->
                _uiState.update { it.copy(messages = history) }
            }
        }
    }

    fun onDraftChange(value: String) {
        _uiState.update { it.copy(draft = value, errorMessage = null) }
    }

    fun onModelDraftChange(value: String) {
        _uiState.update { it.copy(modelDraft = value, modelError = null) }
    }

    fun sendMessage() {
        val draft = _uiState.value.draft.trim()
        if (draft.isBlank()) {
            _uiState.update { it.copy(errorMessage = "empty_message", lastAnnouncement = "empty_message") }
            return
        }
        if (_uiState.value.status == ChatStatus.GENERATING) return

        val userMessage = ChatMessage(text = draft, sender = Sender.USER)
        val messagesWithUser = _uiState.value.messages + userMessage
        val modelName = _uiState.value.modelName

        _uiState.update {
            it.copy(
                messages = messagesWithUser,
                draft = "",
                status = ChatStatus.GENERATING,
                errorMessage = null,
                lastAnnouncement = "generating"
            )
        }

        viewModelScope.launch {
            repository.saveHistory(messagesWithUser)
            // Krátke oneskorenie pre prirodzenejší stav načítania a čitateľné oznámenie.
            delay(450)
            val replyText = replyEngine.generateReply(userMessage.text, modelName)
            val botMessage = ChatMessage(text = replyText, sender = Sender.BOT)
            val updated = _uiState.value.messages + botMessage
            _uiState.update {
                it.copy(
                    messages = updated,
                    status = ChatStatus.IDLE,
                    lastAnnouncement = "reply_ready"
                )
            }
            repository.saveHistory(updated)
        }
    }

    fun clearHistory() {
        viewModelScope.launch {
            repository.clearHistory()
            _uiState.update {
                it.copy(
                    messages = emptyList(),
                    status = ChatStatus.IDLE,
                    errorMessage = null,
                    lastAnnouncement = "history_cleared"
                )
            }
        }
    }

    fun saveModelName() {
        when (val result = ModelNameValidator.validate(_uiState.value.modelDraft)) {
            is ModelNameValidator.ValidationResult.Valid -> {
                viewModelScope.launch {
                    repository.saveModelName(result.value)
                    _uiState.update {
                        it.copy(
                            modelName = result.value,
                            modelDraft = result.value,
                            modelError = null,
                            lastAnnouncement = "model_saved"
                        )
                    }
                }
            }

            ModelNameValidator.ValidationResult.InvalidEmpty -> {
                _uiState.update { it.copy(modelError = "empty") }
            }

            is ModelNameValidator.ValidationResult.InvalidTooLong -> {
                _uiState.update { it.copy(modelError = "too_long") }
            }
        }
    }

    fun pasteModelName(clipboardText: String?) {
        val value = clipboardText?.trim().orEmpty()
        if (value.isBlank()) {
            _uiState.update { it.copy(modelError = "clipboard_empty") }
            return
        }
        _uiState.update {
            it.copy(
                modelDraft = value.take(ModelNameValidator.MAX_LENGTH),
                modelError = null,
                lastAnnouncement = "model_pasted"
            )
        }
    }

    fun clearModelDraft() {
        _uiState.update { it.copy(modelDraft = "", modelError = null) }
    }

    fun consumeAnnouncement() {
        _uiState.update { it.copy(lastAnnouncement = "") }
    }

    fun consumeError() {
        _uiState.update { it.copy(errorMessage = null) }
    }

    class Factory(private val repository: ChatRepository) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            if (modelClass.isAssignableFrom(ChatViewModel::class.java)) {
                return ChatViewModel(repository) as T
            }
            throw IllegalArgumentException("Unknown ViewModel class")
        }
    }
}
