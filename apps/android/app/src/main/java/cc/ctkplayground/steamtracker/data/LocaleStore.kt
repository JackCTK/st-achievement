package cc.ctkplayground.steamtracker.data

import android.content.Context
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.os.LocaleListCompat
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.localeDataStore by preferencesDataStore(name = "steam_tracker_locale")

class LocaleStore(private val context: Context) {
    private val localeKey = stringPreferencesKey("locale")

    suspend fun getLocale(): String =
        context.localeDataStore.data.map { it[localeKey] ?: "en" }.first()

    /** Persist locale preference without recreating activities. */
    suspend fun persistLocale(locale: String) {
        val normalized = normalize(locale)
        context.localeDataStore.edit { it[localeKey] = normalized }
    }

    /** Persist and apply. Prefer [persistLocale] + [applyAppLocale] when you need to toast first. */
    suspend fun setLocale(locale: String) {
        val normalized = normalize(locale)
        persistLocale(normalized)
        applyAppLocale(normalized)
    }

    fun applyAppLocale(locale: String) {
        val tag = normalize(locale)
        AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(tag))
    }

    companion object {
        fun normalize(locale: String): String = if (locale == "th") "th" else "en"
    }
}
