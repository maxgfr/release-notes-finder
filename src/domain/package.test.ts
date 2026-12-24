import {
  filterVersions,
  isPackageName,
  normalizeName,
  normalizePackage,
  parsePackageInput,
  parseRepository,
  tagFormats,
  versionRange,
} from "./package";
import { navigationUrl, readNavigation } from "./navigation";
describe("npm metadata", () => {
  it.each([
    "git+https://github.com/vercel/next.js.git#canary",
    "git@github.com:vercel/next.js.git",
    "ssh://git@github.com/vercel/next.js.git",
    "github:vercel/next.js",
    "vercel/next.js",
    "https://github.com/vercel/next.js/issues",
  ])("normalizes repository %s", (value) => {
    expect(parseRepository(value, "packages/next")).toEqual({
      owner: "vercel",
      name: "next.js",
      url: "https://github.com/vercel/next.js",
      directory: "packages/next",
    });
  });
  it("rejects lookalike hosts and unsafe URLs", () => {
    expect(
      parseRepository("https://github.com.evil.test/owner/repo"),
    ).toBeUndefined();
    expect(
      parseRepository("https://evil.test/github.com/repo"),
    ).toBeUndefined();
    expect(
      normalizePackage({ versions: {}, homepage: "javascript:alert(1)" }, "foo")
        .homepage,
    ).toBe("");
  });
  it("handles optional legacy fields, prereleases and numeric SemVer sorting", () => {
    const pkg = normalizePackage(
      {
        versions: {
          "1.2.0": {},
          "1.10.0": {},
          "2.0.0-rc.2": {},
          "2.0.0-rc.10": {},
          bad: {},
        },
        author: { name: "Someone" },
        license: { type: "MIT" },
        keywords: "not-an-array",
      },
      "foo",
    );
    expect(pkg.versions).toEqual([
      "2.0.0-rc.10",
      "2.0.0-rc.2",
      "1.10.0",
      "1.2.0",
    ]);
    expect(pkg.latestVersion).toBe("1.10.0");
    expect(pkg.author).toBe("Someone");
    expect(pkg.license).toBe("MIT");
    expect(pkg.keywords).toEqual([]);
  });
  it("rejects malformed version data", () =>
    expect(() => normalizePackage({ versions: null }, "foo")).toThrow(
      "invalid package data",
    ));
});
describe("version selection", () => {
  const versions = [
    "2.1.1",
    "2.1.0",
    "2.0.0",
    "1.2.0",
    "1.1.1",
    "1.1.0",
    "1.1.0-rc.1",
    "1.0.0",
  ];
  it("preserves major/minor/patch filter meanings", () => {
    const base = { query: "", major: "", prereleases: false };
    expect(filterVersions(versions, { ...base, type: "major" })).toEqual([
      "2.0.0",
      "1.0.0",
    ]);
    expect(
      filterVersions(versions, { ...base, type: "minor", major: "1" }),
    ).toEqual(["1.2.0", "1.1.0", "1.0.0"]);
    expect(filterVersions(versions, { ...base, type: "patch" })).toEqual([
      "2.1.1",
      "1.1.1",
    ]);
    expect(filterVersions(versions, { ...base, type: "latest" })).toEqual([
      "2.1.1",
      "1.2.0",
    ]);
    expect(
      filterVersions(versions, {
        ...base,
        type: "all",
        prereleases: true,
        query: "rc",
      }),
    ).toEqual(["1.1.0-rc.1"]);
  });
  it("defines upgrade range as (A, B] and orders oldest first", () => {
    expect(versionRange(versions, "1.0.0", "1.2.0", false)).toEqual([
      "1.1.0",
      "1.1.1",
      "1.2.0",
    ]);
    expect(versionRange(versions, "1.0.0", "1.2.0", true)[0]).toBe(
      "1.1.0-rc.1",
    );
    expect(versionRange(versions, "2.0.0", "1.0.0", false)).toEqual([]);
  });
  it("supports scoped monorepo tags", () =>
    expect(tagFormats("@babel/core", "1.0.0")).toContain("@babel/core@1.0.0"));
});
it("roundtrips shared links without credentials and retains the deployed path", () => {
  const state = readNavigation(
    "?q=%40babel%2Fcore&from=1.0.0&to=2.0.0&view=side-by-side&prereleases=1",
  );
  expect(readNavigation(new URL(navigationUrl(state)).search)).toEqual(state);
  expect(readNavigation("?q=react&view=invalid").view).toBe("changes");
  expect(readNavigation("?q=react&from=1.0.0&version=2.0.0").version).toBe("");
});
it("keeps the case of a name, which npm uses to tell two packages apart", () => {
  expect(normalizeName(" JSONStream ")).toBe("JSONStream");
  expect(isPackageName("JSONStream")).toBe(true);
  expect(readNavigation("?q=JSONStream").q).toBe("JSONStream");
});
it.each([
  ["react", "react", ""],
  [" @babel/core ", "@babel/core", ""],
  ["react@18.2.0", "react", "18.2.0"],
  ["@babel/core@7.0.0", "@babel/core", "7.0.0"],
  ["react@v18.2.0", "react", "18.2.0"],
  ["react@latest", "react", ""],
  ["https://www.npmjs.com/package/react", "react", ""],
  ["npmjs.com/package/@babel/core/", "@babel/core", ""],
  ["https://www.npmjs.com/package/react/v/18.2.0", "react", "18.2.0"],
  [
    "https://www.npmjs.com/package/%40babel%2Fcore/v/7.0.0?activeTab=code",
    "@babel/core",
    "7.0.0",
  ],
  ["https://www.npmjs.com/package/@scope/v/v/1.0.0", "@scope/v", "1.0.0"],
])("reads the package pasted as %s", (value, name, version) => {
  expect(parsePackageInput(value)).toEqual({ name, version });
});
it("does not take another address, or a broken one, for a package", () => {
  for (const value of [
    "https://evil.test/npmjs.com/package/react",
    "https://www.npmjs.com/package/%E0%A4%A",
  ])
    expect(isPackageName(parsePackageInput(value).name)).toBe(false);
});
it("says that a package was unpublished", () => {
  expect(() =>
    normalizePackage(
      { name: "gone", time: { unpublished: { versions: ["1.0.0"] } } },
      "gone",
    ),
  ).toThrow("unpublished from npm");
});
