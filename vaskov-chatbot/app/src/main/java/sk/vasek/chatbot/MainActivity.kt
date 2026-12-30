package sk.vasek.chatbot

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import sk.vasek.chatbot.data.ChatPreferencesRepository
import sk.vasek.chatbot.ui.ChatViewModel
import sk.vasek.chatbot.ui.chat.ChatApp
import sk.vasek.chatbot.ui.theme.VaskovChatbotTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val repository = ChatPreferencesRepository(applicationContext)

        setContent {
            VaskovChatbotTheme {
                val chatViewModel: ChatViewModel = viewModel(
                    factory = ChatViewModel.Factory(repository)
                )
                val uiState by chatViewModel.uiState.collectAsStateWithLifecycle()

                ChatApp(
                    uiState = uiState,
                    onDraftChange = chatViewModel::onDraftChange,
                    onSend = chatViewModel::sendMessage,
                    onClearHistory = chatViewModel::clearHistory,
                    onModelDraftChange = chatViewModel::onModelDraftChange,
                    onSaveModelName = chatViewModel::saveModelName,
                    onPasteModelName = chatViewModel::pasteModelName,
                    onClearModelDraft = chatViewModel::clearModelDraft,
                    onConsumeAnnouncement = chatViewModel::consumeAnnouncement
                )
            }
        }
    }
}
