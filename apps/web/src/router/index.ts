import { createRouter, createWebHistory } from "vue-router";
import { getToken } from "../auth/token";
import AuthCallbackView from "../views/AuthCallbackView.vue";
import GameDetailView from "../views/GameDetailView.vue";
import GamesListView from "../views/GamesListView.vue";
import LoginView from "../views/LoginView.vue";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "login", component: LoginView },
    { path: "/auth/callback", name: "auth-callback", component: AuthCallbackView },
    {
      path: "/games",
      name: "games",
      component: GamesListView,
      meta: { requiresAuth: true },
    },
    {
      path: "/games/:appId",
      name: "game-detail",
      component: GameDetailView,
      meta: { requiresAuth: true },
    },
  ],
});

router.beforeEach((to) => {
  if (to.meta.requiresAuth && !getToken()) {
    return { name: "login" };
  }
  if (to.name === "login" && getToken()) {
    return { name: "games" };
  }
  return true;
});
