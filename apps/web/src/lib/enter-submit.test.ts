import { describe, expect, mock, test } from "bun:test";
import { onEnter } from "./enter-submit";

/** The few KeyboardEvent fields onEnter reads. */
function keydown(init: { isComposing?: boolean; keyCode?: number }) {
  let prevented = false;
  const event = {
    isComposing: init.isComposing ?? false,
    keyCode: init.keyCode ?? 13,
    preventDefault: () => {
      prevented = true;
    },
  } as unknown as KeyboardEvent;
  return { event, wasPrevented: () => prevented };
}

describe("onEnter", () => {
  test("runs the action and stops the default for a plain Enter", () => {
    const action = mock(() => {});
    const { event, wasPrevented } = keydown({});
    onEnter(event, action);
    expect(action).toHaveBeenCalledTimes(1);
    expect(wasPrevented()).toBe(true);
  });

  test("ignores the Enter that confirms an IME conversion", () => {
    const action = mock(() => {});
    const { event, wasPrevented } = keydown({ isComposing: true });
    onEnter(event, action);
    expect(action).not.toHaveBeenCalled();
    expect(wasPrevented()).toBe(false);
  });

  test("ignores Safari's confirming Enter, reported as keyCode 229 with isComposing already false", () => {
    const action = mock(() => {});
    onEnter(keydown({ isComposing: false, keyCode: 229 }).event, action);
    expect(action).not.toHaveBeenCalled();
  });
});
