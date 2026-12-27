import { describe, expect, test } from "bun:test";
import { hasEtag } from "./helpers";

describe("hasEtag", () => {
  const ETAG = '"copy-0123"';
  test("finds the version as it is, weak, among others, or with *", () => {
    for (const header of [ETAG, `W/${ETAG}`, `"old", ${ETAG}`, `"old",W/${ETAG} , "x"`, "*", " * "]) {
      expect(hasEtag(header, ETAG)).toBe(true);
    }
    expect(hasEtag(ETAG, `W/${ETAG}`)).toBe(true);
  });

  test("does not find another one", () => {
    for (const header of [null, "", "copy-0123", '"copy-01234"', 'W/"old"', `w/${ETAG}`, `"*"`, `"old", *`]) {
      expect(hasEtag(header, ETAG)).toBe(false);
    }
  });
});
