package cc.ctkplayground.steamtracker.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json

private val Context.dataStore by preferencesDataStore(name = "steam_tracker")

class TokenStore(private val context: Context) {
    private val tokenKey = stringPreferencesKey("jwt")
    private val userKey = stringPreferencesKey("user")
    private val json = Json { ignoreUnknownKeys = true }

    val tokenFlow: Flow<String?> = context.dataStore.data.map { prefs ->
        prefs[tokenKey]
    }

    suspend fun getToken(): String? = tokenFlow.first()

    suspend fun setToken(token: String) {
        context.dataStore.edit { it[tokenKey] = token }
    }

    suspend fun getUser(): AuthUser? {
        val raw = context.dataStore.data.map { it[userKey] }.first() ?: return null
        return runCatching { json.decodeFromString(AuthUser.serializer(), raw) }.getOrNull()
    }

    suspend fun setUser(user: AuthUser) {
        context.dataStore.edit { it[userKey] = json.encodeToString(AuthUser.serializer(), user) }
    }

    suspend fun clear() {
        context.dataStore.edit {
            it.remove(tokenKey)
            it.remove(userKey)
        }
    }
}
