// JNI bridge pre aplikáciu Moje prompty a moje správy 2026.
// Používa knižnicu tinyasr (https://github.com/dkaraush/tinyasr, Apache-2.0)
// cez jej verejné C API (include/tinyasr.h, verzia API 10).
// Všetko prebieha lokálne na zariadení, bez siete a bez nahrávania audia.
#include <jni.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <mutex>
#include <string>
#include <vector>

#include "tinyasr.h"

namespace {

std::mutex g_lock;
tinyasr_models* g_models = nullptr;
char g_last_error[512] = "Modely TinyASR ešte nie sú načítané.";

void set_error(const char* msg) {
    std::snprintf(g_last_error, sizeof(g_last_error), "%s", msg ? msg : "Neznáma chyba TinyASR.");
}

jstring to_jstring(JNIEnv* env, const char* text) {
    return env->NewStringUTF(text);
}

const char* cstr_or(JNIEnv* env, jstring s, const char* fallback) {
    if (s == nullptr) return fallback;
    const char* value = env->GetStringUTFChars(s, nullptr);
    return value != nullptr ? value : fallback;
}

void release_cstr(JNIEnv* env, jstring s, const char* value, const char* fallback) {
    if (s != nullptr && value != nullptr && value != fallback) {
        env->ReleaseStringUTFChars(s, value);
    }
}

}  // namespace

extern "C" {

JNIEXPORT jint JNICALL
Java_sk_vasek_prompty2026_asr_NativeTinyAsr_nativeVersion(JNIEnv*, jclass) {
    return static_cast<jint>(tinyasr_version());
}

JNIEXPORT jstring JNICALL
Java_sk_vasek_prompty2026_asr_NativeTinyAsr_nativeLoad(
        JNIEnv* env, jclass, jstring asr_path, jstring vad_path) {
    std::lock_guard<std::mutex> guard(g_lock);
    if (g_models != nullptr) {
        tinyasr_free(g_models);
        g_models = nullptr;
    }
    const char* fallback = "";
    const char* asr = cstr_or(env, asr_path, fallback);
    const char* vad = cstr_or(env, vad_path, fallback);
    char err[512] = {0};
    g_models = tinyasr_load_file(asr, vad, err, sizeof(err));
    release_cstr(env, asr_path, asr, fallback);
    release_cstr(env, vad_path, vad, fallback);
    if (asr_path == nullptr || vad_path == nullptr) {
        set_error("Chýba cesta k modelu TinyASR alebo k modelu VAD.");
        return to_jstring(env, g_last_error);
    }
    if (g_models == nullptr) {
        set_error(err[0] ? err : "Nepodarilo sa načítať modely TinyASR.");
        return to_jstring(env, g_last_error);
    }
    tinyasr_set_threads(g_models, 2);

    bool has_slovak = false;
    std::string langs;
    const uint32_t count = tinyasr_lang_count(g_models);
    for (uint32_t i = 0; i < count; ++i) {
        const char* code = tinyasr_lang(g_models, i);
        if (code == nullptr) continue;
        if (std::strcmp(code, "sk") == 0) has_slovak = true;
        if (!langs.empty()) langs += ',';
        langs += code;
    }
    if (!has_slovak) {
        tinyasr_free(g_models);
        g_models = nullptr;
        set_error("Načítaný model TinyASR neobsahuje slovenčinu (kód sk).");
        return to_jstring(env, g_last_error);
    }
    g_last_error[0] = '\0';
    return nullptr;
}

JNIEXPORT void JNICALL
Java_sk_vasek_prompty2026_asr_NativeTinyAsr_nativeFree(JNIEnv*, jclass) {
    std::lock_guard<std::mutex> guard(g_lock);
    if (g_models != nullptr) {
        tinyasr_free(g_models);
        g_models = nullptr;
    }
    set_error("Modely TinyASR boli uvoľnené.");
}

JNIEXPORT jstring JNICALL
Java_sk_vasek_prompty2026_asr_NativeTinyAsr_nativeLanguages(JNIEnv* env, jclass) {
    std::lock_guard<std::mutex> guard(g_lock);
    if (g_models == nullptr) return nullptr;
    std::string langs;
    const uint32_t count = tinyasr_lang_count(g_models);
    for (uint32_t i = 0; i < count; ++i) {
        const char* code = tinyasr_lang(g_models, i);
        if (code == nullptr) continue;
        if (!langs.empty()) langs += ',';
        langs += code;
    }
    return to_jstring(env, langs.c_str());
}

JNIEXPORT jstring JNICALL
Java_sk_vasek_prompty2026_asr_NativeTinyAsr_nativeLastError(JNIEnv* env, jclass) {
    std::lock_guard<std::mutex> guard(g_lock);
    return to_jstring(env, g_last_error);
}

// Vráti JSON pole dielov rozpoznaného textu (pole objektov {"text","start","end"})
// alebo null pri chybe (detail v nativeLastError).
JNIEXPORT jstring JNICALL
Java_sk_vasek_prompty2026_asr_NativeTinyAsr_nativeTranscribe(
        JNIEnv* env, jclass, jshortArray pcm, jstring lang) {
    std::lock_guard<std::mutex> guard(g_lock);
    if (g_models == nullptr) {
        set_error("Modely TinyASR nie sú načítané.");
        return nullptr;
    }
    if (pcm == nullptr || lang == nullptr) {
        set_error("Chýba zvukový záznam alebo jazyk rozpoznávania.");
        return nullptr;
    }

    const jsize samples = env->GetArrayLength(pcm);
    if (samples <= 0) {
        set_error("Záznam neobsahuje žiadny zvuk.");
        return nullptr;
    }
    std::vector<jshort> raw(static_cast<size_t>(samples));
    env->GetShortArrayRegion(pcm, 0, samples, raw.data());
    if (env->ExceptionCheck()) {
        set_error("Nepodarilo sa prečítať zvukový záznam.");
        return nullptr;
    }

    const char* fallback = "";
    const char* lang_chars = cstr_or(env, lang, fallback);
    char err[512] = {0};
    tinyasr_file* file = tinyasr_file_new(g_models, lang_chars, 0, err, sizeof(err));
    release_cstr(env, lang, lang_chars, fallback);
    if (file == nullptr) {
        set_error(err[0] ? err : "Nepodarilo sa spustiť rozpoznávanie TinyASR.");
        return nullptr;
    }

    constexpr size_t kChunk = 16000;  // 1 sekunda pri 16 kHz
    std::vector<float> chunk;
    chunk.reserve(kChunk);
    for (const jshort sample : raw) {
        float value = static_cast<float>(sample) / 32768.0f;
        if (value > 1.0f) value = 1.0f;
        if (value < -1.0f) value = -1.0f;
        chunk.push_back(value);
        if (chunk.size() == kChunk) {
            tinyasr_file_push(file, chunk.data(), chunk.size());
            chunk.clear();
        }
    }
    if (!chunk.empty()) {
        tinyasr_file_push(file, chunk.data(), chunk.size());
    }
    tinyasr_file_finish(file);

    std::string result = "[";
    bool first = true;
    while (const char* piece = tinyasr_file_next(file)) {
        if (!first) result += ',';
        result += piece;
        first = false;
    }
    result += ']';
    tinyasr_file_free(file);
    g_last_error[0] = '\0';
    return to_jstring(env, result.c_str());
}

}  // extern "C"
