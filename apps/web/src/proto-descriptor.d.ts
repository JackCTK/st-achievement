declare module "virtual:proto-descriptor" {
  import type { INamespace } from "protobufjs/light";
  const descriptor: INamespace;
  export default descriptor;
}
