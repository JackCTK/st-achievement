package cc.ctkplayground.steamtracker

import android.app.Application
import cc.ctkplayground.steamtracker.data.AppContainer

class SteamTrackerApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}
