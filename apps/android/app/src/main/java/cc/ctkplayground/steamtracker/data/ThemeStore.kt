package cc.ctkplayground.steamtracker.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.themeDataStore by preferencesDataStore(name = "steam_tracker_theme")

class ThemeStore(private val context: Context) {
    private val themeKey = stringPreferencesKey("theme")

    val themeFlow: Flow<String> =
        context.themeDataStore.data.map { normalize(it[themeKey]) }

    suspend fun getTheme(): String =
        themeFlow.first()

    suspend fun setTheme(theme: String) {
        context.themeDataStore.edit { it[themeKey] = normalize(theme) }
    }

    companion object {
        fun normalize(value: String?): String =
            when (value) {
                "dark", "light", "system" -> value
                else -> "system"
            }
    }
}
