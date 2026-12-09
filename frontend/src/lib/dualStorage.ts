export function readDualString(key: string): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const fromSession = window.sessionStorage.getItem(key);
    if (fromSession !== null && fromSession !== '') return fromSession;
    const fromLocal = window.localStorage.getItem(key);
    if (fromLocal !== null && fromLocal !== '') {
      try {
        window.sessionStorage.setItem(key, fromLocal);
      } catch {
        // ignore session quota
      }
      return fromLocal;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeDualString(key: string, value: string): void {
  try {
    if (typeof window === 'undefined') return;
    window.sessionStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

export function removeDualStorage(key: string): void {
  try {
    if (typeof window === 'undefined') return;
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

export function readDualJson<T>(key: string): T | null {
  try {
    const raw = readDualString(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeDualJson(key: string, value: unknown): void {
  try {
    writeDualString(key, JSON.stringify(value));
  } catch {
    // ignore serialization errors
  }
}
