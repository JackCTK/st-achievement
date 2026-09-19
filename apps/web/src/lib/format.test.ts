import { describe, expect, test } from "bun:test";
import { formatCompletion, formatPlaytime } from "./format";

describe("formatPlaytime", () => {
  test("formats hours", () => {
    expect(formatPlaytime(0)).toBe("0h");
    expect(formatPlaytime(30)).toBe("0.5h");
    expect(formatPlaytime(600)).toBe("10h");
    expect(formatPlaytime(125)).toBe("2.1h");
  });
});

describe("formatCompletion", () => {
  test("formats percent values", () => {
    expect(formatCompletion(50)).toBe("50%");
    expect(formatCompletion("33.3")).toBe("33.3%");
    expect(formatCompletion("bad")).toBe("0%");
  });
});
