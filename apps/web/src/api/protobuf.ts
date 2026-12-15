import descriptor from "virtual:proto-descriptor";
import {
  rootFromDescriptor,
  decodeMessage,
  messageNameFromContentType,
} from "./protobuf-core";

export { isProtobufContentType, PROTOBUF_CONTENT_TYPE } from "./protobuf-core";

// Same schemas the API serves: the Vite plugin in vite.config.ts parses the API's
// .proto files at build time, so the two cannot drift.
let cachedRoot: ReturnType<typeof rootFromDescriptor> | null = null;

function root() {
  cachedRoot ??= rootFromDescriptor(descriptor);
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
