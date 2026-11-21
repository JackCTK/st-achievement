package cc.ctkplayground.steamtracker

import android.app.Application
import android.os.Bundle
import android.widget.Toast
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import cc.ctkplayground.steamtracker.data.NetworkMonitor
import cc.ctkplayground.steamtracker.nav.Routes
import cc.ctkplayground.steamtracker.ui.auth.AuthViewModel
import cc.ctkplayground.steamtracker.ui.auth.LinkSteamScreen
import cc.ctkplayground.steamtracker.ui.auth.LoginScreen
import cc.ctkplayground.steamtracker.ui.auth.RegisterScreen
import cc.ctkplayground.steamtracker.ui.components.CtkBottomBar
import cc.ctkplayground.steamtracker.ui.components.LoadingBox
import cc.ctkplayground.steamtracker.ui.components.MainTab
import cc.ctkplayground.steamtracker.ui.dashboard.DashboardScreen
import cc.ctkplayground.steamtracker.ui.dashboard.DashboardViewModel
import cc.ctkplayground.steamtracker.ui.ebooks.EbookLibraryScreen
import cc.ctkplayground.steamtracker.ui.ebooks.EbookLibraryViewModel
import cc.ctkplayground.steamtracker.ui.ebooks.EbookReaderScreen
import cc.ctkplayground.steamtracker.ui.ebooks.EbookReaderViewModel
import cc.ctkplayground.steamtracker.ui.games.GameDetailScreen
import cc.ctkplayground.steamtracker.ui.games.GameDetailViewModel
import cc.ctkplayground.steamtracker.ui.games.GamesScreen
import cc.ctkplayground.steamtracker.ui.games.GamesViewModel
import cc.ctkplayground.steamtracker.ui.gunpla.GunplaKitScreen
import cc.ctkplayground.steamtracker.ui.gunpla.GunplaKitViewModel
import cc.ctkplayground.steamtracker.ui.gunpla.GunplaListScreen
import cc.ctkplayground.steamtracker.ui.gunpla.GunplaListViewModel
import cc.ctkplayground.steamtracker.ui.settings.SettingsScreen
import cc.ctkplayground.steamtracker.ui.settings.SettingsViewModel
import cc.ctkplayground.steamtracker.ui.theme.SteamTrackerTheme
import coil.ImageLoader
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : AppCompatActivity() {
    private val keepSplash = AtomicBoolean(true)

    override fun onCreate(savedInstanceState: Bundle?) {
        val splashScreen = installSplashScreen()
        splashScreen.setKeepOnScreenCondition { keepSplash.get() }
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val app = applicationContext as SteamTrackerApp
            val themePref by app.container.themeStore.themeFlow.collectAsStateWithLifecycle(
                initialValue = "system",
            )
            val systemDark = isSystemInDarkTheme()
            val darkTheme = when (themePref) {
                "dark" -> true
                "light" -> false
                else -> systemDark
            }
            SteamTrackerTheme(darkTheme = darkTheme) {
                // Edge-to-edge + adjustResize still needs Compose IME padding so
                // the keyboard does not cover focused inputs (all screens).
                Surface(Modifier.fillMaxSize().imePadding()) {
                    SteamTrackerRoot(onReady = { keepSplash.set(false) })
                }
            }
        }
    }
}

@Composable
private fun SteamTrackerRoot(onReady: () -> Unit) {
    val context = LocalContext.current
    val app = context.applicationContext as SteamTrackerApp
    val repository = app.container.repository
    val authViewModel: AuthViewModel = viewModel(
        factory = AuthViewModel.factory(
            application = context.applicationContext as Application,
            repository = repository,
        ),
    )
    val authState by authViewModel.state.collectAsStateWithLifecycle()
    val navController = rememberNavController()
    val imageLoader = remember {
        ImageLoader.Builder(app)
            .okHttpClient { repository.httpClient() }
            .build()
    }
    val networkMonitor = remember { NetworkMonitor(app) }

    LaunchedEffect(authState.bootstrapped) {
        if (authState.bootstrapped) onReady()
    }

    LaunchedEffect(Unit) {
        app.container.unauthorized.collect {
            authViewModel.onUnauthorized()
        }
    }

    LaunchedEffect(networkMonitor) {
        var previousOnline: Boolean? = null
        networkMonitor.isOnline.collect { online ->
            val wasOnline = previousOnline
            previousOnline = online
            val messageRes = when {
                // Offline at startup, or transition online → offline
                !online && (wasOnline == true || wasOnline == null) -> R.string.network_offline
                // Transition offline → online (not on cold start if already online)
                online && wasOnline == false -> R.string.network_online
                else -> null
            }
            if (messageRes != null) {
                Toast.makeText(
                    context,
                    context.getString(messageRes),
                    Toast.LENGTH_SHORT,
                ).show()
            }
        }
    }

    LaunchedEffect(authState.bootstrapped, authState.user) {
        if (!authState.bootstrapped) return@LaunchedEffect
        val user = authState.user
        val current = navController.currentDestination?.route

        if (user == null) {
            if (current != Routes.Login && current != Routes.Register) {
                navController.navigate(Routes.Login) {
                    popUpTo(0) { inclusive = true }
                    launchSingleTop = true
                }
            }
            return@LaunchedEffect
        }

        // First screen after auth is Ebooks (Steam optional).
        if (current == Routes.Login || current == Routes.Register || current == Routes.Splash) {
            val next = if (!repository.startedOffline && user.steamId.isNullOrBlank()) {
                Routes.LinkSteam
            } else {
                Routes.Ebooks
            }
            navController.navigate(next) {
                popUpTo(0) { inclusive = true }
                launchSingleTop = true
            }
            return@LaunchedEffect
        }

        if (!user.steamId.isNullOrBlank() && current == Routes.LinkSteam) {
            navController.navigate(Routes.Ebooks) {
                popUpTo(0) { inclusive = true }
                launchSingleTop = true
            }
            return@LaunchedEffect
        }

        // Home + Games need Steam. Ebooks / Kits / Settings stay available.
        if (user.steamId.isNullOrBlank() &&
            !Routes.isSteamOptionalTab(current) &&
            current != Routes.LinkSteam
        ) {
            navController.navigate(Routes.LinkSteam) {
                popUpTo(0) { inclusive = true }
                launchSingleTop = true
            }
        }
    }

    fun navigateMainTab(tab: MainTab) {
        val user = authState.user
        if (tab == MainTab.Games && user?.steamId.isNullOrBlank()) {
            navController.navigate(Routes.LinkSteam) {
                launchSingleTop = true
            }
            return
        }
        navController.navigate(tab.route) {
            popUpTo(Routes.Ebooks) {
                saveState = true
            }
            launchSingleTop = true
            restoreState = true
        }
    }

    fun openKit(kitId: Int) {
        navController.navigate(Routes.kitDetail(kitId))
    }

    @Composable
    fun MainBottomBar() {
        val backStack by navController.currentBackStackEntryAsState()
        val route = backStack?.destination?.route
        if (!Routes.isMainTab(route)) return
        CtkBottomBar(
            currentRoute = route,
            onSelect = ::navigateMainTab,
        )
    }

    if (!authState.bootstrapped) {
        LoadingBox()
        return
    }

    NavHost(
        navController = navController,
        startDestination = Routes.Splash,
    ) {
        composable(Routes.Splash) {
            LoadingBox()
        }
        composable(Routes.Login) {
            LoginScreen(
                loading = authState.loading,
                error = authState.error,
                onLogin = authViewModel::login,
                onGoRegister = { navController.navigate(Routes.Register) },
            )
        }
        composable(Routes.Register) {
            RegisterScreen(
                loading = authState.loading,
                error = authState.error,
                onRegister = authViewModel::register,
                onBack = { navController.popBackStack() },
            )
        }
        composable(Routes.LinkSteam) {
            LinkSteamScreen(
                loading = authState.loading,
                error = authState.error,
                onLink = authViewModel::linkSteam,
                onOpenEbooks = { navController.navigate(Routes.Ebooks) },
                onLogout = authViewModel::logout,
            )
        }
        composable(Routes.Home) {
            val user = authState.user
            if (user == null) {
                LoadingBox()
                return@composable
            }
            val dashboardViewModel: DashboardViewModel = viewModel(
                factory = DashboardViewModel.factory(repository),
            )
            val dashState by dashboardViewModel.state.collectAsStateWithLifecycle()
            DashboardScreen(
                user = user,
                state = dashState,
                onOpenGames = { navigateMainTab(MainTab.Games) },
                onOpenGame = { appId -> navController.navigate(Routes.gameDetail(appId)) },
                onSyncAll = dashboardViewModel::syncAll,
                onRefresh = dashboardViewModel::refresh,
                onLogout = authViewModel::logout,
                bottomBar = { MainBottomBar() },
            )
        }
        composable(Routes.Settings) {
            val settingsViewModel: SettingsViewModel = viewModel(
                factory = SettingsViewModel.factory(repository),
            )
            val settingsState by settingsViewModel.state.collectAsStateWithLifecycle()
            SettingsScreen(
                state = settingsState,
                onSelectLocale = settingsViewModel::selectLocale,
                onSelectTheme = settingsViewModel::selectTheme,
                bottomBar = { MainBottomBar() },
            )
        }
        composable(Routes.Games) {
            val gamesViewModel: GamesViewModel = viewModel(
                factory = GamesViewModel.factory(repository),
            )
            val gamesState by gamesViewModel.state.collectAsStateWithLifecycle()
            GamesScreen(
                state = gamesState,
                onQueryChange = gamesViewModel::onQueryChange,
                onAdd = gamesViewModel::addGame,
                onRemove = gamesViewModel::removeGame,
                onOpenGame = { appId -> navController.navigate(Routes.gameDetail(appId)) },
                bottomBar = { MainBottomBar() },
            )
        }
        composable(
            route = Routes.GameDetail,
            arguments = listOf(navArgument("appId") { type = NavType.IntType }),
        ) { entry ->
            val appId = entry.arguments?.getInt("appId") ?: return@composable
            val detailViewModel: GameDetailViewModel = viewModel(
                factory = GameDetailViewModel.factory(appId, repository),
            )
            val detailState by detailViewModel.state.collectAsStateWithLifecycle()
            GameDetailScreen(
                state = detailState,
                onBack = { navController.popBackStack() },
                onSync = detailViewModel::sync,
                onQueryChange = detailViewModel::onQueryChange,
                onStatus = detailViewModel::setStatus,
                onToggleRare = detailViewModel::toggleRare,
                onToggleHidden = detailViewModel::toggleHidden,
            )
        }
        composable(Routes.Ebooks) {
            val libraryViewModel: EbookLibraryViewModel = viewModel(
                factory = EbookLibraryViewModel.factory(app, repository),
            )
            val libraryState by libraryViewModel.state.collectAsStateWithLifecycle()
            EbookLibraryScreen(
                state = libraryState,
                onOpen = { id -> navController.navigate(Routes.ebookReader(id)) },
                onFilter = libraryViewModel::setFilter,
                onRefresh = libraryViewModel::refresh,
                onRequestDelete = libraryViewModel::requestDelete,
                onToggleOffline = libraryViewModel::toggleOffline,
                onCancelDelete = libraryViewModel::cancelDelete,
                onConfirmDelete = libraryViewModel::confirmDelete,
                bottomBar = { MainBottomBar() },
            )
        }
        composable(
            route = Routes.EbookReader,
            arguments = listOf(navArgument("ebookId") { type = NavType.IntType }),
        ) { entry ->
            val ebookId = entry.arguments?.getInt("ebookId") ?: return@composable
            val readerViewModel: EbookReaderViewModel = viewModel(
                factory = EbookReaderViewModel.factory(app, ebookId, repository),
            )
            val readerState by readerViewModel.state.collectAsStateWithLifecycle()
            EbookReaderScreen(
                state = readerState,
                onBack = { navController.popBackStack() },
                onPrev = readerViewModel::prevPage,
                onNext = readerViewModel::nextPage,
                onGoToPage = readerViewModel::goToPage,
                imageUrl = readerViewModel::imageUrl,
                imageLoader = imageLoader,
            )
        }
        composable(Routes.Kits) {
            val listViewModel: GunplaListViewModel = viewModel(
                factory = GunplaListViewModel.factory(app, repository),
            )
            val listState by listViewModel.state.collectAsStateWithLifecycle()
            GunplaListScreen(
                state = listState,
                onOpen = ::openKit,
                onRefresh = listViewModel::refresh,
                onOpenCreate = listViewModel::openCreate,
                onCloseCreate = listViewModel::closeCreate,
                onCreateNameChange = listViewModel::onCreateNameChange,
                onCreate = { listViewModel.createKit(::openKit) },
                onRequestDelete = listViewModel::requestDelete,
                onCancelDelete = listViewModel::cancelDelete,
                onConfirmDelete = listViewModel::confirmDelete,
                bottomBar = { MainBottomBar() },
            )
        }
        composable(
            route = Routes.KitDetail,
            arguments = listOf(navArgument("kitId") { type = NavType.IntType }),
        ) { entry ->
            val kitId = entry.arguments?.getInt("kitId") ?: return@composable
            val kitViewModel: GunplaKitViewModel = viewModel(
                factory = GunplaKitViewModel.factory(app, kitId, repository),
            )
            val kitState by kitViewModel.state.collectAsStateWithLifecycle()
            val summaryBlocks = kitState.kit?.let { kitViewModel.summaryBlocks(it) }.orEmpty()
            GunplaKitScreen(
                state = kitState,
                summaryBlocks = summaryBlocks,
                onBack = { navController.popBackStack() },
                onTab = kitViewModel::setTab,
                onToggleRunner = kitViewModel::toggleRunnerExpanded,
                onRunnerCode = kitViewModel::onRunnerCode,
                onRunnerColors = kitViewModel::onRunnerColors,
                onRunnerPlateCount = kitViewModel::onRunnerPlateCount,
                onRunnerPieceCount = kitViewModel::onRunnerPieceCount,
                onAddRunner = kitViewModel::addRunner,
                onUpdateRunnerPieces = kitViewModel::updateRunnerPieceCount,
                onUpdateRunnerColors = kitViewModel::updateRunnerColors,
                onDeleteRunner = kitViewModel::deleteRunner,
                onSectionName = kitViewModel::onSectionName,
                onAddSection = kitViewModel::addSection,
                onOpenSection = kitViewModel::openSection,
                onBackToSections = kitViewModel::backToSectionList,
                onPickRunner = kitViewModel::pickRunnerForLink,
                onBackToPickRunner = kitViewModel::backToPickRunner,
                onSetPartLinked = kitViewModel::setPartLinked,
                onLinkAllEmpty = kitViewModel::linkAllEmpty,
                onSetPartCut = kitViewModel::setPartCut,
                onSetSectionRunnerCut = kitViewModel::setSectionRunnerCut,
                onOpenDuplicate = kitViewModel::openDuplicate,
                onCloseDuplicate = kitViewModel::closeDuplicate,
                onDuplicateName = kitViewModel::onDuplicateName,
                onConfirmDuplicate = kitViewModel::confirmDuplicate,
                onRequestDeleteSection = kitViewModel::requestDeleteSection,
                onCancelDeleteSection = kitViewModel::cancelDeleteSection,
                onConfirmDeleteSection = kitViewModel::confirmDeleteSection,
            )
        }
    }
}
