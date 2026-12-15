import protobuf from "protobufjs";

/**
 * Build-time half of the protobuf decoding: parses the API's `.proto` sources into a
 * JSON descriptor. Runs in Node (the Vite plugin) and in tests, never in the browser,
 * so the app can ship `protobufjs/light` without the `.proto` parser.
 */
export function describeProtos(protoSources: string[]): protobuf.INamespace {
  const root = new protobuf.Root();
  for (const source of protoSources) {
    protobuf.parse(source, root);
  }
  root.resolveAll();
  return root.toJSON();
}
