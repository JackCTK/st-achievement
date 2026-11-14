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
    const val Kits = "kits"
    const val KitDetail = "kits/{kitId}"

    fun gameDetail(appId: Int) = "games/$appId"

    fun ebookReader(ebookId: Int) = "ebooks/$ebookId"

    fun kitDetail(kitId: Int) = "kits/$kitId"

    fun isEbookRoute(route: String?): Boolean =
        route == Ebooks || route?.startsWith("ebooks/") == true

    fun isKitRoute(route: String?): Boolean =
        route == Kits || route?.startsWith("kits/") == true

    fun isMainTab(route: String?): Boolean =
        route == Ebooks || route == Games || route == Kits || route == Settings

    /** Tabs available without a linked Steam ID. */
    fun isSteamOptionalTab(route: String?): Boolean =
        isEbookRoute(route) || isKitRoute(route) || route == Settings
}
