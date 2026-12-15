import { createRouter, createWebHistory } from "vue-router";
import { getToken } from "../auth/token";
import { useAuth } from "../composables/useAuth";
import { appForRoute, canUseApp } from "../lib/app-access";
import { markPageChange } from "../lib/page-focus";
import GameDetailView from "../views/GameDetailView.vue";
import AchievementEditView from "../views/AchievementEditView.vue";
import GamesListView from "../views/GamesListView.vue";
import HomeView from "../views/HomeView.vue";
import LinkSteamView from "../views/LinkSteamView.vue";
import LoginView from "../views/LoginView.vue";
import SettingsView from "../views/SettingsView.vue";

declare module "vue-router" {
  interface RouteMeta {
    requiresAuth?: boolean;
    requiresSteam?: boolean;
    requiresAdmin?: boolean;
  }
}

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior() {
    return { top: 0 };
  },
  routes: [
    {
      path: "/",
      name: "home",
      component: HomeView,
      meta: { requiresAuth: true },
    },
    { path: "/login", name: "login", component: LoginView },
    {
      path: "/link-steam",
      name: "link-steam",
      component: LinkSteamView,
      meta: { requiresAuth: true },
    },
    {
      path: "/settings",
      name: "settings",
      component: SettingsView,
      meta: { requiresAuth: true },
    },
    {
      path: "/ebooks",
      name: "ebooks",
      component: () => import("../views/EbookLibraryView.vue"),
      meta: { requiresAuth: true },
    },
    {
      path: "/watchlist",
      name: "watchlist",
      component: () => import("../views/WatchlistView.vue"),
      meta: { requiresAuth: true },
    },
    {
      path: "/watchlist/:id",
      name: "watchlist-detail",
      component: () => import("../views/WatchlistDetailView.vue"),
      meta: { requiresAuth: true },
    },
    {
      path: "/supplies",
      name: "supplies",
      component: () => import("../views/SuppliesView.vue"),
      meta: { requiresAuth: true },
    },
    {
      path: "/parcels",
      name: "parcels",
      component: () => import("../views/ParcelLabelView.vue"),
      meta: { requiresAuth: true },
    },
    {
      path: "/gunpla",
      name: "gunpla",
      component: () => import("../views/GunplaListView.vue"),
      meta: { requiresAuth: true },
    },
    {
      path: "/gunpla/colors",
      name: "gunpla-colors",
      component: () => import("../views/GunplaColorsView.vue"),
      meta: { requiresAuth: true },
    },
    {
      path: "/gunpla/:id",
      name: "gunpla-detail",
      component: () => import("../views/GunplaKitView.vue"),
      meta: { requiresAuth: true },
    },
    {
      path: "/pdf-split",
      name: "pdf-split",
      component: () => import("../views/PdfSplitView.vue"),
      meta: { requiresAuth: true },
    },
    {
      path: "/ebooks/:id",
      name: "ebook-reader",
      component: () => import("../views/EbookReaderView.vue"),
      meta: { requiresAuth: true },
    },
    {
      path: "/games",
      name: "games",
      component: GamesListView,
      meta: { requiresAuth: true, requiresSteam: true },
    },
    {
      path: "/games/:appId",
      name: "game-detail",
      component: GameDetailView,
      meta: { requiresAuth: true, requiresSteam: true },
    },
    {
      path: "/games/:appId/edit",
      name: "game-achievements-edit",
      component: AchievementEditView,
      meta: { requiresAuth: true, requiresSteam: true },
    },
    {
      path: "/admin",
      redirect: { name: "admin-users" },
    },
    {
      path: "/admin/users",
      name: "admin-users",
      component: () => import("../views/admin/AdminUsersView.vue"),
      meta: { requiresAuth: true, requiresAdmin: true },
    },
    {
      path: "/admin/users/:id",
      name: "admin-user-detail",
      component: () => import("../views/admin/AdminUserDetailView.vue"),
      meta: { requiresAuth: true, requiresAdmin: true },
    },
    {
      path: "/admin/copy",
      name: "admin-copy",
      component: () => import("../views/admin/AdminCopyView.vue"),
      meta: { requiresAuth: true, requiresAdmin: true },
    },
    {
      path: "/discount",
      name: "discount",
      component: () => import("../views/DiscountView.vue"),
      meta: {},
    },
  ],
});

router.beforeEach(async (to) => {
  const { bootstrap, user, isAuthenticated, hasSteamId } = useAuth();
  // Start downloading lazy route chunks now so they load in parallel with the
  // /me request below instead of waiting for it. import() is cached, so the
  // router's own resolve step later reuses the same promise.
  for (const record of to.matched) {
    const component = record.components?.default;
    if (typeof component === "function") {
      void (component as () => Promise<unknown>)().catch(() => undefined);
    }
  }
  await bootstrap();

  if (to.meta.requiresAuth && !getToken()) {
    return { name: "login" };
  }

  if (to.meta.requiresAdmin && user.value?.role !== "admin") {
    return { name: "home" };
  }

  // Apps the user may not open send them home, where the card offers "Request access".
  const app = appForRoute(to.name);
  if (app && isAuthenticated.value && !canUseApp(user.value, app)) {
    return { name: "home" };
  }

  if (to.name === "login" && isAuthenticated.value) {
    return { name: "home" };
  }

  if (to.meta.requiresSteam && isAuthenticated.value && !hasSteamId.value) {
    return { name: "link-steam" };
  }

  if (to.name === "link-steam" && isAuthenticated.value && hasSteamId.value) {
    return { name: "games" };
  }

  void user;
  return true;
});

router.afterEach((to, from, failure) => {
  if (!failure) markPageChange(to, from);
});
