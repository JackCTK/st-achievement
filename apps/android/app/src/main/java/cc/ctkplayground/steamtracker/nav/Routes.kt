package cc.ctkplayground.steamtracker.nav

object Routes {
    const val Splash = "splash"
    const val Login = "login"
    const val Register = "register"
    const val LinkSteam = "link-steam"
    const val Home = "home"
    const val Settings = "settings"
    const val Games = "games"
    const val GameDetail = "games/{appId}"
    const val Ebooks = "ebooks"
    const val EbookReader = "ebooks/{ebookId}"

    fun gameDetail(appId: Int) = "games/$appId"

    fun ebookReader(ebookId: Int) = "ebooks/$ebookId"

    fun isEbookRoute(route: String?): Boolean =
        route == Ebooks || route?.startsWith("ebooks/") == true
}
