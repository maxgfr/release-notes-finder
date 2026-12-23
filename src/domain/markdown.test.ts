import { resolveMarkdownUrl, splitMarkdown } from "./markdown";
const base = "https://github.com/owner/repo/blob/HEAD/packages/pkg/";
it.each([
  [
    "docs/a.md",
    "https://github.com/owner/repo/blob/HEAD/packages/pkg/docs/a.md",
  ],
  ["/docs/a.md", "https://github.com/owner/repo/blob/HEAD/docs/a.md"],
  ["//example.com/a", "https://example.com/a"],
  ["https://example.com/a", "https://example.com/a"],
  ["javascript:alert(1)", ""],
  ["data:text/html,a", ""],
])("resolves the link %s", (value, expected) => {
  expect(resolveMarkdownUrl(value, base)).toBe(expected);
});
it("loads images from the raw host and refuses other schemes", () => {
  expect(resolveMarkdownUrl("/logo.png", base, true)).toBe(
    "https://raw.githubusercontent.com/owner/repo/HEAD/logo.png",
  );
  expect(resolveMarkdownUrl("mailto:a@example.com", base, true)).toBe("");
});
it("cuts a long changelog before a heading and keeps the addresses of its links", () => {
  const entry = (i: number) => `## 1.${i}.0\n\n- Fix [#${i}]\n\n`;
  const entries = Array.from({ length: 100 }, (_, i) => entry(i)).join("");
  const body = `${entries}[#0]: https://example.com/0\n`;
  const [first, rest] = splitMarkdown(body, 1000);
  expect(first.length).toBeLessThan(1100);
  expect(first).toContain("[#0]: https://example.com/0");
  const kept = first.slice(0, body.length - rest);
  expect(body.startsWith(kept)).toBe(true);
  expect(body.slice(kept.length)).toMatch(/^\n## /);
});
it("leaves a short document as it is and cuts one without any line", () => {
  expect(splitMarkdown("short", 1000)).toEqual(["short", 0]);
  expect(splitMarkdown("x".repeat(3000), 1000)).toEqual([
    "x".repeat(1000),
    2000,
  ]);
});
