package cc.ctkplayground.steamtracker.data

import android.content.Context
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

class AppContainer(context: Context) {
    val tokenStore = TokenStore(context.applicationContext)
    val localeStore = LocaleStore(context.applicationContext)
    val themeStore = ThemeStore(context.applicationContext)

    private val _unauthorized = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    val unauthorized: SharedFlow<Unit> = _unauthorized.asSharedFlow()

    val apiClient = ApiClient(
        tokenStore = tokenStore,
        onUnauthorized = { _unauthorized.emit(Unit) },
    )

    val ebookOfflineStore = EbookOfflineStore(context.applicationContext)
    val repository = TrackerRepository(
        apiClient,
        tokenStore,
        localeStore,
        themeStore,
        ebookOfflineStore,
    )
}
