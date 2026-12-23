export const resolveMarkdownUrl = (
  value: string,
  baseUrl: string,
  image = false,
) => {
  if (!value.trim()) return "";
  try {
    // As on GitHub, a link that starts with a slash starts at the root of the repository.
    const root =
      /^\/(?!\/)/.test(value) &&
      /^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/[^/]+\//.exec(baseUrl)?.[0];
    const url = root
      ? new URL(value.slice(1), root)
      : new URL(value, baseUrl || window.location.href);
    if (
      !["https:", "http:", ...(image ? [] : ["mailto:"])].includes(url.protocol)
    )
      return "";
    if (
      image &&
      url.hostname === "github.com" &&
      url.pathname.includes("/blob/")
    ) {
      url.hostname = "raw.githubusercontent.com";
      url.pathname = url.pathname.replace("/blob/", "/");
    }
    return url.href;
  } catch {
    return "";
  }
};

/** In characters: enough for the longest release note GitHub accepts (125,000). */
const FIRST_PART = 150000;

/**
 * The start of a long changelog, cut before a heading, and how much is left out.
 * Changelogs keep the addresses of their links at the very end: those are carried over.
 */
export function splitMarkdown(
  body: string,
  limit = FIRST_PART,
): [string, number] {
  if (body.length <= limit) return [body, 0];
  const cut =
    [
      body.lastIndexOf("\n## ", limit),
      body.lastIndexOf("\n# ", limit),
      body.lastIndexOf("\n\n", limit),
      body.lastIndexOf("\n", limit),
    ].find((index) => index > limit / 2) ?? limit;
  const links =
    body.slice(cut).match(/^ {0,3}\[[^\]\n]+\]:[ \t]*\S.*$/gm) || [];
  return [
    `${body.slice(0, cut)}\n\n${links.join("\n")}`.trimEnd(),
    body.length - cut,
  ];
}
