/**
 * Apply UI state first, then run the API call.
 * On failure, rollback and rethrow so callers can toast.
 */
export async function runOptimistic<T>(options: {
  apply: () => void;
  rollback: () => void;
  request: () => Promise<T>;
  onSuccess?: (result: T) => void;
}): Promise<T> {
  options.apply();
  try {
    const result = await options.request();
    options.onSuccess?.(result);
    return result;
  } catch (error) {
    options.rollback();
    throw error;
  }
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
