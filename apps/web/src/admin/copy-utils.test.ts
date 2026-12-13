import { describe, expect, test } from "bun:test";
import { flatten, missingPlaceholders } from "./copy-utils";

describe("copy utils", () => {
  test("flatten keeps string leaves with dotted paths", () => {
    expect(flatten({ a: { b: "x", c: 1 }, d: "y", e: ["z"] })).toEqual({ "a.b": "x", d: "y" });
  });

  test("missingPlaceholders finds dropped web and android placeholders", () => {
    expect(missingPlaceholders("web", "Hi {name}, {count} left", "Hi {name}")).toEqual(["{count}"]);
    expect(missingPlaceholders("web", "Hi {name}", "Hello {name}!")).toEqual([]);
    expect(missingPlaceholders("android", "%1$s of %2$d", "%1$s of")).toEqual(["%2$d"]);
  });
});
