import { describe, expect, test } from "bun:test";
import { META_RECHECK_MS, metaChanged, needsMetaRefresh, type MetaRow } from "./meta-refresh";

const now = new Date("2026-12-15T12:00:00Z");
const complete: MetaRow = {
  mediaType: "movie",
  externalSource: "tmdb",
  rating: "7.5",
  providersJson: JSON.stringify([{ id: 8, name: "Netflix", logoUrl: "", offerType: "flatrate" }]),
  episodeCount: null,
  airingStatus: null,
  metaCheckedAt: null,
};

describe("needsMetaRefresh", () => {
  test("skips complete and manual items", () => {
    expect(needsMetaRefresh(complete, 0, true, now)).toBe(false);
    expect(needsMetaRefresh({ ...complete, rating: null, externalSource: "manual" }, 0, true, now)).toBe(false);
  });

  test("refreshes an item missing data that was never checked", () => {
    expect(needsMetaRefresh({ ...complete, rating: null }, 0, true, now)).toBe(true);
    expect(needsMetaRefresh({ ...complete, providersJson: "[]" }, 0, true, now)).toBe(true);
  });

  test("waits a day before re-checking an item that is still missing data", () => {
    const missing = { ...complete, rating: null };
    const recent = new Date(now.getTime() - 60 * 60 * 1000);
    const old = new Date(now.getTime() - META_RECHECK_MS - 1);
    expect(needsMetaRefresh({ ...missing, metaCheckedAt: recent }, 0, true, now)).toBe(false);
    expect(needsMetaRefresh({ ...missing, metaCheckedAt: old }, 0, true, now)).toBe(true);
  });

  test("a full refresh ignores the daily limit", () => {
    expect(needsMetaRefresh({ ...complete, metaCheckedAt: now }, 0, false, now)).toBe(true);
  });

  test("TMDB series need episodes, status and seasons", () => {
    const tv = { ...complete, mediaType: "tv", episodeCount: 10, airingStatus: "ended" };
    expect(needsMetaRefresh(tv, 2, true, now)).toBe(false);
    expect(needsMetaRefresh(tv, 0, true, now)).toBe(true);
    expect(needsMetaRefresh({ ...tv, airingStatus: "" }, 2, true, now)).toBe(true);
  });
});

describe("metaChanged", () => {
  test("treats numeric column strings and numbers as equal", () => {
    expect(metaChanged({ rating: "8.0", year: 2020 }, { rating: "8", year: 2020 })).toBe(false);
    expect(metaChanged({ rating: "8.0" }, { rating: "8.1" })).toBe(true);
  });

  test("detects filled-in and changed fields, ignoring keys it was not given", () => {
    expect(metaChanged({ rating: null, notes: "x" }, { rating: null })).toBe(false);
    expect(metaChanged({ rating: null }, { rating: "6.2" })).toBe(true);
    expect(metaChanged({ providersJson: "[]" }, { providersJson: "[{}]" })).toBe(true);
  });
});
