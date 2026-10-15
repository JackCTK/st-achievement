package cc.ctkplayground.steamtracker

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import cc.ctkplayground.steamtracker.nav.Routes
import cc.ctkplayground.steamtracker.ui.auth.AuthViewModel
import cc.ctkplayground.steamtracker.ui.auth.LinkSteamScreen
import cc.ctkplayground.steamtracker.ui.auth.LoginScreen
import cc.ctkplayground.steamtracker.ui.auth.RegisterScreen
import cc.ctkplayground.steamtracker.ui.components.LoadingBox
import cc.ctkplayground.steamtracker.ui.dashboard.DashboardScreen
import cc.ctkplayground.steamtracker.ui.dashboard.DashboardViewModel
import cc.ctkplayground.steamtracker.ui.games.GameDetailScreen
import cc.ctkplayground.steamtracker.ui.games.GameDetailViewModel
import cc.ctkplayground.steamtracker.ui.games.GamesScreen
import cc.ctkplayground.steamtracker.ui.games.GamesViewModel
import cc.ctkplayground.steamtracker.ui.theme.SteamTrackerTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            SteamTrackerTheme {
                Surface(Modifier.fillMaxSize()) {
                    SteamTrackerRoot()
                }
            }
        }
    }
}

@Composable
private fun SteamTrackerRoot() {
    val app = LocalContext.current.applicationContext as SteamTrackerApp
    val repository = app.container.repository
    val authViewModel: AuthViewModel = viewModel(factory = AuthViewModel.factory(repository))
    val authState by authViewModel.state.collectAsStateWithLifecycle()
    val navController = rememberNavController()

    LaunchedEffect(Unit) {
        app.container.unauthorized.collect {
            authViewModel.onUnauthorized()
        }
    }

    LaunchedEffect(authState.bootstrapped, authState.user) {
        if (!authState.bootstrapped) return@LaunchedEffect
        val user = authState.user
        val target = when {
            user == null -> Routes.Login
            user.steamId.isNullOrBlank() -> Routes.LinkSteam
            else -> Routes.Home
        }
        val current = navController.currentDestination?.route
        if (current != target &&
            current != Routes.Register &&
            current != Routes.Games &&
            current?.startsWith("games/") != true
        ) {
            navController.navigate(target) {
                popUpTo(0) { inclusive = true }
                launchSingleTop = true
            }
        }
        if (user == null && current != Routes.Login && current != Routes.Register) {
            navController.navigate(Routes.Login) {
                popUpTo(0) { inclusive = true }
                launchSingleTop = true
            }
        }
        if (user != null && !user.steamId.isNullOrBlank() && current == Routes.LinkSteam) {
            navController.navigate(Routes.Home) {
                popUpTo(0) { inclusive = true }
                launchSingleTop = true
            }
        }
        if (user != null && user.steamId.isNullOrBlank() &&
            current != Routes.LinkSteam && current != Routes.Login && current != Routes.Register
        ) {
            navController.navigate(Routes.LinkSteam) {
                popUpTo(0) { inclusive = true }
                launchSingleTop = true
            }
        }
        if (user != null && (current == Routes.Login || current == Routes.Register)) {
            val next = if (user.steamId.isNullOrBlank()) Routes.LinkSteam else Routes.Home
            navController.navigate(next) {
                popUpTo(0) { inclusive = true }
                launchSingleTop = true
            }
        }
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
                onOpenGames = { navController.navigate(Routes.Games) },
                onOpenGame = { appId -> navController.navigate(Routes.gameDetail(appId)) },
                onSyncAll = dashboardViewModel::syncAll,
                onRefresh = dashboardViewModel::refresh,
                onLogout = authViewModel::logout,
            )
        }
        composable(Routes.Games) {
            val gamesViewModel: GamesViewModel = viewModel(
                factory = GamesViewModel.factory(repository),
            )
            val gamesState by gamesViewModel.state.collectAsStateWithLifecycle()
            GamesScreen(
                state = gamesState,
                onBack = { navController.popBackStack() },
                onQueryChange = gamesViewModel::onQueryChange,
                onAdd = gamesViewModel::addGame,
                onRemove = gamesViewModel::removeGame,
                onOpenGame = { appId -> navController.navigate(Routes.gameDetail(appId)) },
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
    }
}
