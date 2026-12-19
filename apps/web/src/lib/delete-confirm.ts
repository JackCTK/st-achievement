/**
 * Name comparison for "type the name to confirm" delete dialogs.
 *
 * Only leading and trailing whitespace is ignored; the rest is compared
 * exactly, including letter case and internal spaces.
 */

export function normalizeDeleteConfirm(value: string): string {
  return value.trim();
}

/**
 * True only when the typed text matches the expected name after trimming.
 * An empty expected name never matches, so a missing or unloaded name can
 * never be confirmed by leaving the field blank.
 */
export function matchesDeleteConfirm(typed: string, expected: string): boolean {
  const target = normalizeDeleteConfirm(expected);
  return target.length > 0 && normalizeDeleteConfirm(typed) === target;
}
