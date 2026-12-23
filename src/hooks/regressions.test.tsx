import { act, renderHook, cleanup } from "@testing-library/react";
import { useSearchHistory } from "./useSearchHistory";
import { useNpmSearch } from "./useNpmSearch";
import { usePackageSearch } from "./usePackageSearch";

const response = (name: string) =>
  ({
    ok: true,
    json: async () => ({ name, versions: { "1.0.0": {} } }),
  }) as Response;
afterEach(() => {
  cleanup();
  localStorage.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
});
it("rejects malformed history data", () => {
  localStorage.setItem("release-notes-finder-history", "{}");
  const { result } = renderHook(useSearchHistory);
  expect(result.current.searchHistory).toEqual([]);
});
it("cancels scheduled suggestions when cleared", async () => {
  jest.useFakeTimers();
  global.fetch = jest.fn();
  const { result } = renderHook(useNpmSearch);
  act(() => {
    result.current.debouncedSearch("react");
    result.current.clearSuggestions();
  });
  await act(async () => {
    jest.advanceTimersByTime(350);
  });
  expect(fetch).not.toHaveBeenCalled();
});
it("keeps the newest package when requests finish out of order", async () => {
  const pending: ((value: Response) => void)[] = [];
  global.fetch = jest.fn(
    () => new Promise<Response>((resolve) => pending.push(resolve)),
  );
  const { result } = renderHook(usePackageSearch);
  let first: Promise<void>, second: Promise<void>;
  act(() => {
    first = result.current.searchPackage("old-package");
    second = result.current.searchPackage("new-package");
  });
  await act(async () => {
    pending[1](response("new-package"));
    await second;
  });
  await act(async () => {
    pending[0](response("old-package"));
    await first;
  });
  expect(result.current.packageData.packageName).toBe("new-package");
});
it("opens JSONStream itself, and react for a name typed as React", async () => {
  global.fetch = jest.fn(async (url: RequestInfo | URL) => {
    const name = String(url).split("/").pop()!;
    return name === "React"
      ? ({ ok: false, status: 404 } as Response)
      : response(name);
  });
  const { result } = renderHook(usePackageSearch);
  await act(async () => result.current.searchPackage("JSONStream"));
  expect(result.current.packageData.packageName).toBe("JSONStream");
  await act(async () => result.current.searchPackage("React"));
  expect(result.current.packageData.packageName).toBe("react");
});
it("keeps the searches that another tab saved", () => {
  const key = "release-notes-finder-history";
  const { result } = renderHook(useSearchHistory);
  act(() => result.current.addToHistory("react"));
  localStorage.setItem(key, JSON.stringify(["vue", "react"]));
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key }));
  });
  act(() => result.current.addToHistory("next"));
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([
    "next",
    "vue",
    "react",
  ]);
});
it("keeps both searches when two tabs save before either hears of the other", () => {
  const one = renderHook(useSearchHistory);
  const two = renderHook(useSearchHistory);
  act(() => one.result.current.addToHistory("react"));
  act(() => two.result.current.addToHistory("vue"));
  expect(
    JSON.parse(localStorage.getItem("release-notes-finder-history")!),
  ).toEqual(["vue", "react"]);
});
it("asks npm again after an answer that was not a package", async () => {
  global.fetch = jest
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
    .mockResolvedValue(response("react"));
  const { result } = renderHook(usePackageSearch);
  await act(async () => result.current.searchPackage("react"));
  expect(result.current.packageStatus.status).toBe("error");
  await act(async () => result.current.searchPackage("react"));
  expect(result.current.packageStatus.status).toBe("success");
});
