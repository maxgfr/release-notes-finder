import { useCallback, useEffect, useState } from "react";
import { isPackageName, normalizeName } from "../domain/package";
const KEY = "release-notes-finder-history";
const read = (): string[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(value)
      ? Array.from(
          new Set(
            value
              .filter((v): v is string => typeof v === "string")
              .map(normalizeName)
              .filter(isPackageName),
          ),
        ).slice(0, 10)
      : [];
  } catch {
    return [];
  }
};
const write = (history: string[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
};
export function useSearchHistory() {
  const [searchHistory, setSearchHistory] = useState<string[]>(read);
  /**
   * Each change is made to the list in storage, not to the one on screen:
   * another tab may have saved its own since, and would lose it.
   */
  const update = useCallback((change: (history: string[]) => string[]) => {
    const next = change(read());
    if (write(next)) setSearchHistory(next);
    // History stays usable in memory.
    else setSearchHistory(change);
  }, []);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY) setSearchHistory(read());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const addToHistory = useCallback(
    (name: string) => {
      const normalized = normalizeName(name);
      if (isPackageName(normalized))
        update((history) =>
          [normalized, ...history.filter((v) => v !== normalized)].slice(0, 10),
        );
    },
    [update],
  );
  const removeFromHistory = useCallback(
    (name: string) => update((history) => history.filter((v) => v !== name)),
    [update],
  );
  return { searchHistory, addToHistory, removeFromHistory };
}
