package sk.vasek.chatbot

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import sk.vasek.chatbot.data.ChatRepository
import sk.vasek.chatbot.domain.ChatMessage
import sk.vasek.chatbot.domain.ChatStatus
import sk.vasek.chatbot.domain.ChatUiState
import sk.vasek.chatbot.domain.Sender
import sk.vasek.chatbot.ui.ChatViewModel

@OptIn(ExperimentalCoroutinesApi::class)
class ChatViewModelTest {

    private val dispatcher = StandardTestDispatcher()
    private lateinit var fakeRepository: FakeRepository

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
        fakeRepository = FakeRepository()
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `odoslanie prazdnej spravy nevlozi zaznam a oznami chybu`() = runTest(dispatcher) {
        val vm = ChatViewModel(fakeRepository)
        dispatcher.scheduler.runCurrent()
        vm.onDraftChange("   ")
        vm.sendMessage()

        assertEquals(emptyList<ChatMessage>(), vm.uiState.value.messages)
        assertEquals("empty_message", vm.uiState.value.errorMessage)
        assertEquals(ChatStatus.IDLE, vm.uiState.value.status)
        assertTrue(fakeRepository.savedHistory.isEmpty())
    }

    @Test
    fun `odoslanie spravy prepne do stavu generovania a prida odpoved chatbota`() = runTest(dispatcher) {
        val vm = ChatViewModel(fakeRepository)
        dispatcher.scheduler.runCurrent()
        vm.onDraftChange("Ahoj, pomôžeš mi?")
        vm.sendMessage()

        assertEquals(ChatStatus.GENERATING, vm.uiState.value.status)
        assertEquals("generating", vm.uiState.value.lastAnnouncement)
        assertEquals("", vm.uiState.value.draft)
        assertEquals(1, vm.uiState.value.messages.size)
        assertEquals(Sender.USER, vm.uiState.value.messages.first().sender)

        advanceTimeBy(500)
        dispatcher.scheduler.runCurrent()

        assertEquals(ChatStatus.IDLE, vm.uiState.value.status)
        assertEquals("reply_ready", vm.uiState.value.lastAnnouncement)
        assertEquals(2, vm.uiState.value.messages.size)
        assertEquals(Sender.BOT, vm.uiState.value.messages.last().sender)
        assertEquals(2, fakeRepository.savedHistory.size)
        assertTrue(vm.uiState.value.messages.last().text.contains("AI chatbot"))
    }

    @Test
    fun `vymazanie historie odstrani spravy aj ulozeny stav`() = runTest(dispatcher) {
        val vm = ChatViewModel(fakeRepository)
        dispatcher.scheduler.runCurrent()
        vm.onDraftChange("Prvá správa")
        vm.sendMessage()
        advanceTimeBy(500)
        dispatcher.scheduler.runCurrent()

        assertEquals(2, vm.uiState.value.messages.size)

        vm.clearHistory()
        dispatcher.scheduler.runCurrent()

        assertEquals(emptyList<ChatMessage>(), vm.uiState.value.messages)
        assertEquals("history_cleared", vm.uiState.value.lastAnnouncement)
        assertTrue(fakeRepository.clearedHistory)
        assertTrue(fakeRepository.savedHistory.isEmpty())
    }

    @Test
    fun `vlozenie nazvu modelu zo schranky a ulozenie funguje a prazdna schranka da chybu`() = runTest(dispatcher) {
        val vm = ChatViewModel(fakeRepository)
        dispatcher.scheduler.runCurrent()
        vm.pasteModelName("  vlastny-model-2026  ")
        assertNull(vm.uiState.value.modelError)
        assertEquals("vlastny-model-2026", vm.uiState.value.modelDraft)

        vm.saveModelName()
        dispatcher.scheduler.runCurrent()
        assertEquals("vlastny-model-2026", vm.uiState.value.modelName)
        assertEquals("vlastny-model-2026", fakeRepository.modelName)

        vm.pasteModelName("")
        assertEquals("clipboard_empty", vm.uiState.value.modelError)
        assertEquals("vlastny-model-2026", vm.uiState.value.modelDraft)
    }

    @Test
    fun `prazdny nazov modelu neulozi sa a zobrazi validacnu chybu`() = runTest(dispatcher) {
        val vm = ChatViewModel(fakeRepository)
        dispatcher.scheduler.runCurrent()
        val puvodny = vm.uiState.value.modelName

        vm.onModelDraftChange("   ")
        vm.saveModelName()
        dispatcher.scheduler.runCurrent()

        assertEquals("empty", vm.uiState.value.modelError)
        assertEquals(puvodny, vm.uiState.value.modelName)
        assertNull(fakeRepository.modelName)
    }

    @Test
    fun `vymazanie pola modelu a nasledne ulozenie zablokuje prazdny vstup`() = runTest(dispatcher) {
        val vm = ChatViewModel(fakeRepository)
        dispatcher.scheduler.runCurrent()
        vm.clearModelDraft()
        assertEquals("", vm.uiState.value.modelDraft)
        assertNull(vm.uiState.value.modelError)

        vm.saveModelName()
        dispatcher.scheduler.runCurrent()
        assertEquals("empty", vm.uiState.value.modelError)
    }
}

private class FakeRepository : ChatRepository {
    val savedHistory = mutableListOf<ChatMessage>()
    var modelName: String? = null
        private set
    var clearedHistory: Boolean = false
        private set

    override val modelNameFlow: Flow<String> = MutableStateFlow(ChatUiState.DEFAULT_MODEL_NAME)
    override val historyFlow: Flow<List<ChatMessage>> = MutableStateFlow(emptyList())

    override suspend fun saveModelName(modelName: String) {
        this.modelName = modelName
    }

    override suspend fun saveHistory(messages: List<ChatMessage>) {
        clearedHistory = false
        savedHistory.clear()
        savedHistory.addAll(messages)
    }

    override suspend fun clearHistory() {
        clearedHistory = true
        savedHistory.clear()
    }
}
