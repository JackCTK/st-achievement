package cc.ctkplayground.steamtracker.nav

object Routes {
    const val Splash = "splash"
    const val Login = "login"
    const val Register = "register"
    const val LinkSteam = "link-steam"
    const val Home = "home"
    const val Games = "games"
    const val GameDetail = "games/{appId}"

    fun gameDetail(appId: Int) = "games/$appId"
}
