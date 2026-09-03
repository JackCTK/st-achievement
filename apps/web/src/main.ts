import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import { router } from "./router";
import { setupPrimeVue } from "./primevue";
import "./style.css";

const app = createApp(App);
app.use(createPinia());
app.use(router);
setupPrimeVue(app);
app.mount("#app");
