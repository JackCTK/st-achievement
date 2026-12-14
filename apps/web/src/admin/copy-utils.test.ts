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

import { groupId, groupKeys } from "./copy-utils";

describe("copy groups", () => {
  test("groups by first segment per platform", () => {
    expect(groupId("web", "nav.home")).toBe("nav");
    expect(groupId("android", "nav_home")).toBe("nav");
    expect(groupId("android", "gunpla_runner_title")).toBe("gunpla");
    expect(groupId("web", "plain")).toBe("other");
  });

  test("groupKeys is alphabetical with other last and keeps key order", () => {
    const out = groupKeys("web", ["nav.b", "plain", "common.x", "nav.a"]);
    expect(out.map((g) => g.id)).toEqual(["common", "nav", "other"]);
    expect(out[1]!.keys).toEqual(["nav.b", "nav.a"]);
  });
});
