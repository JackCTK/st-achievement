import { accessProtobufRoutes } from "../../modules/access/protobuf-routes";
import { adminProtobufRoutes } from "../../modules/admin/protobuf-routes";
import { ebooksProtobufRoutes } from "../../modules/ebooks/protobuf-routes";
import { gamesProtobufRoutes } from "../../modules/games/protobuf-routes";
import { gunplaProtobufRoutes } from "../../modules/gunpla/protobuf-routes";
import { parcelsProtobufRoutes } from "../../modules/parcels/protobuf-routes";
import { suppliesProtobufRoutes } from "../../modules/supplies/protobuf-routes";
import { watchlistProtobufRoutes } from "../../modules/watchlist/protobuf-routes";
import { platformProtobufRoutes } from "../protobuf-routes";

/** Every route that can answer in protobuf: "METHOD /pattern" → message full name. */
export const protobufRoutes: Record<string, string> = {
  ...platformProtobufRoutes,
  ...adminProtobufRoutes,
  ...accessProtobufRoutes,
  ...gamesProtobufRoutes,
  ...ebooksProtobufRoutes,
  ...gunplaProtobufRoutes,
  ...suppliesProtobufRoutes,
  ...parcelsProtobufRoutes,
  ...watchlistProtobufRoutes,
};
