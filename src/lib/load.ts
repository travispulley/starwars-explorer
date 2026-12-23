/**
 * A promise cache for React's `use()`.
 *
 * `use(load(key, fn))` suspends the first time a key is seen and returns the
 * value every time after. A failed load stays cached, so the error boundary
 * shows it instead of retrying in a loop, until `forget` clears it.
 */
const cache = new Map<string, Promise<unknown>>();

export function load<T>(key: string, fn: () => Promise<T>): Promise<T> {
  let promise = cache.get(key) as Promise<T> | undefined;
  if (!promise) {
    promise = fn();
    cache.set(key, promise);
  }
  return promise;
}

/** Drops cached loads whose key starts with `prefix`, or all of them. */
export function forget(prefix = "") {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}
