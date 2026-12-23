import { expect, Page, test } from "@playwright/test";
const long = (word: string) => word + "x".repeat(300);
async function setup(
  page: Page,
  github: (path: string) => { status?: number; json: unknown } | undefined,
  extra: Record<string, unknown> = {},
) {
  const calls: string[] = [];
  await page.route("https://registry.npmjs.org/**", (route) => {
    const url = new URL(route.request().url());
    calls.push(url.pathname);
    return route.fulfill({
      json: url.pathname.includes("/-/v1/search")
        ? { objects: [] }
        : {
            name: decodeURIComponent(url.pathname.slice(1)),
            repository: "github:owner/repo",
            versions: { "1.0.0": {}, "1.1.0": {}, "1.2.0": {}, "1.3.0": {} },
            "dist-tags": { latest: "1.3.0" },
            ...extra,
          },
    });
  });
  await page.route("https://api.github.com/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    return route.fulfill(github(path) || { status: 404, json: {} });
  });
  return calls;
}
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
test("a private or deleted repository is named, and the interval stops there", async ({
  page,
}) => {
  const calls = await setup(page, () => undefined);
  await page.goto("/?q=example&from=1.0.0&to=1.3.0&view=range");
  await expect(
    page.getByText(/repository owner\/repo was not found/).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Resume / retry unfinished" }),
  ).toBeVisible();
  expect(calls.some((path) => path.endsWith("/tags/v1.2.0"))).toBe(false);
});
test("an address of npm opens that package at that version, and the tab says which", async ({
  page,
}) => {
  await setup(page, (path) => ({
    json: { tag_name: path.split("/").pop(), body: "# Notes" },
  }));
  await page.goto("/");
  const input = page.getByRole("combobox", { name: "npm package" });
  await input.fill("https://www.npmjs.com/package/JSONStream/v/1.2.0");
  await input.press("Enter");
  await expect(
    page.getByRole("tab", { name: "1.2.0", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/q=JSONStream&version=1.2.0/);
  await expect(page).toHaveTitle("JSONStream · Release notes finder");
});
test("a token with a space in it is refused before it is used", async ({
  page,
}) => {
  await setup(page, () => undefined);
  await page.goto("/");
  await page.getByText("GitHub access (optional)", { exact: true }).click();
  const token = page.getByLabel("GitHub token", { exact: true });
  await token.fill("placeholder with spaces");
  await expect(page.getByText(/This is not a GitHub token/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Use token" })).toBeDisabled();
  await token.fill("test-only-placeholder");
  await expect(page.getByText(/This is not a GitHub token/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Use token" })).toBeEnabled();
});
test("a long changelog opens on its beginning, and says how much is left", async ({
  page,
}) => {
  const body =
    Array.from(
      { length: 1000 },
      (_, i) =>
        `## 1.${1000 - i}.0\n\n- Fix the parser ([#${i}][pr]) ${"word ".repeat(50)}\n\n`,
    ).join("") + "[pr]: https://example.com/pr\n";
  await setup(page, () => ({
    json: {
      encoding: "base64",
      content: Buffer.from(body).toString("base64"),
    },
  }));
  await page.goto("/?q=example");
  await page.getByRole("tab", { name: "Changelog", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "#0", exact: true }),
  ).toHaveAttribute("href", "https://example.com/pr");
  const headings = page.getByRole("heading", { name: /^1\.\d+\.0$/ });
  expect(await headings.count()).toBeLessThan(1000);
  await page
    .getByRole("button", { name: /^Show the rest \([\d,]+ more characters\)$/ })
    .click();
  await expect(headings).toHaveCount(1000);
});
test("unbroken text from a package or a commit stays inside a narrow page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const name = "example-" + "y".repeat(200);
  await setup(
    page,
    (path) => ({
      json: path.includes("/compare/")
        ? {
            status: "ahead",
            total_commits: 1,
            commits: [
              { sha: "a".repeat(40), commit: { message: long("fix") } },
            ],
            files: [],
          }
        : {
            tag_name: path.split("/").pop(),
            body: `${long("note")}\n\n\`${long("code")}\``,
          },
    }),
    {
      description: long("description"),
      author: long("author"),
      homepage: `https://example.com/${long("page")}`,
      keywords: [long("keyword")],
    },
  );
  await page.goto(`/?q=${name}&from=1.0.0&to=1.1.0`);
  await expect(page.getByText(long("fix"))).toBeVisible();
  await expect(page.getByText(long("note"))).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole("tab", { name: "Info", exact: true }).click();
  await expect(page.getByText(long("description"))).toBeVisible();
  expect(await fits(page)).toBe(true);
});
