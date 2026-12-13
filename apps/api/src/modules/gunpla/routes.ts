import { Elysia } from "elysia";
import { gunplaKitRoutes } from "./kit-routes";
import { gunplaRunnerRoutes } from "./runner-routes";
import { gunplaSectionRoutes } from "./section-routes";
import { gunplaPartRoutes } from "./part-routes";

/** /gunpla API, composed from the per-feature route files in this folder. */
export const gunplaRoutes = new Elysia()
  .use(gunplaKitRoutes)
  .use(gunplaRunnerRoutes)
  .use(gunplaSectionRoutes)
  .use(gunplaPartRoutes);
