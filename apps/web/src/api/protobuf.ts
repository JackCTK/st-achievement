import {
  buildRoot,
  decodeMessage,
  messageNameFromContentType,
} from "./protobuf-core";

export { isProtobufContentType, PROTOBUF_CONTENT_TYPE } from "./protobuf-core";

// Same schemas the API serves; imported from the API source so the two cannot drift.
const sources = import.meta.glob("../../../api/src/proto/*.proto", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

let cachedRoot: ReturnType<typeof buildRoot> | null = null;

function root() {
  cachedRoot ??= buildRoot(
    Object.keys(sources)
      .sort()
      .map((path) => sources[path]!),
  );
  return cachedRoot;
}

/** Decode a protobuf response body using the message named in its Content-Type. */
export function decodeProtobufResponse<T>(contentType: string, bytes: Uint8Array): T {
  const name = messageNameFromContentType(contentType);
  if (!name) {
    throw new Error("Protobuf response did not name its message type");
  }
  return decodeMessage<T>(root(), name, bytes);
}
