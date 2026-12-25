import { describe, expect, test } from "bun:test";
import { connectWhileVisible, reconnectDelay } from "./admin-access-live";

describe("admin access live", () => {
  test("reconnectDelay backs off exponentially and caps at 30s", () => {
    expect(reconnectDelay(0)).toBe(1000);
    expect(reconnectDelay(1)).toBe(2000);
    expect(reconnectDelay(3)).toBe(8000);
    expect(reconnectDelay(10)).toBe(30_000);
  });

  test("connectWhileVisible holds a connection only while the tab is visible", () => {
    const doc = Object.assign(new EventTarget(), { hidden: true });
    let opened = 0;
    let closed = 0;
    const handle = connectWhileVisible(() => {
      opened += 1;
      return { close: () => void (closed += 1) };
    }, doc as unknown as Document);
    const setHidden = (hidden: boolean) => {
      doc.hidden = hidden;
      doc.dispatchEvent(new Event("visibilitychange"));
    };

    expect([opened, closed]).toEqual([0, 0]); // opened in a background tab
    setHidden(false);
    setHidden(false);
    expect([opened, closed]).toEqual([1, 0]);
    setHidden(true);
    expect([opened, closed]).toEqual([1, 1]);
    setHidden(false);
    expect([opened, closed]).toEqual([2, 1]);

    handle.close();
    expect([opened, closed]).toEqual([2, 2]);
    setHidden(false);
    expect([opened, closed]).toEqual([2, 2]); // no longer listening
  });
});
