/**
 * Run `action` when Enter is pressed in a text field, without firing while an Input Method
 * Editor (IME) is still converting text. People typing Japanese, Chinese or Korean press
 * Enter to confirm a character; that keystroke must not also submit the field.
 *
 * Listen on keydown, not keyup: keyup arrives after the key was released, which is after
 * the IME has finished (so it looks like a plain Enter) and, when Enter opened a dialog,
 * lands in the field that just received focus.
 *
 * `keyCode === 229` is what Safari reports for the confirming Enter, where `isComposing`
 * has already been reset by the time keydown runs (WebKit bug 165004).
 *
 *   <InputText @keydown.enter="onEnter($event, save)" />
 */
export function onEnter(event: KeyboardEvent, action: () => void): void {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  action();
}
