import { PackageData, record, text } from "../domain/package";
import { ApiClient, ApiError } from "./client";
import { ReleaseService } from "./releases";
export interface CommitChange {
  sha: string;
  title: string;
  author: string;
  url: string;
}
export interface FileChange {
  path: string;
  previousPath: string;
  status: string;
  additions: number;
  deletions: number;
  url: string;
}
export interface GitComparison {
  base: string;
  head: string;
  url: string;
  status: "ahead" | "behind" | "diverged" | "identical";
  totalCommits: number;
  commits: CommitChange[];
  files: FileChange[];
  filesMayBeTruncated: boolean;
  /** GitHub sent fewer commits than it counted, or no list of files at all. */
  commitsMissing: boolean;
  filesMissing: boolean;
  nextPage?: number;
}
export type CompareLoader = (
  from: string,
  to: string,
  signal: AbortSignal,
  page?: number,
  refs?: Pick<GitComparison, "base" | "head">,
) => Promise<GitComparison>;

const count = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
export class ComparisonService {
  constructor(
    private client: ApiClient,
    private releases: ReleaseService,
  ) {}
  async compare(
    pkg: PackageData,
    from: string,
    to: string,
    signal?: AbortSignal,
    page = 1,
    refs?: Pick<GitComparison, "base" | "head">,
  ): Promise<GitComparison> {
    const repo = pkg.repository;
    if (!repo)
      throw new ApiError(
        "This package has no linked GitHub repository. Published release notes may still describe the upgrade.",
        "missing",
      );
    const resolveTag = async (version: string) => {
      const release = await this.releases.release(pkg, version, signal);
      if (!release.tag)
        throw new ApiError(
          `No Git reference was found for ${version}. The release notes below are still available where published.`,
          "missing",
        );
      return release.tag;
    };
    const resolve = async (version: string) =>
      pkg.gitHeads?.[version] || resolveTag(version);
    let base = refs?.base || (await resolve(from));
    let head = refs?.head || (await resolve(to));
    const rangeOf = () =>
      `${encodeURIComponent(base)}...${encodeURIComponent(head)}`;
    const address = () =>
      `https://api.github.com/repos/${repo.owner}/${repo.name}/compare/${rangeOf()}?per_page=100&page=${page}`;
    const request = () => this.client.get(address(), signal);
    const invalid = (message: string) => {
      // Kept, a broken answer would be what every retry reads again.
      this.client.clear(address());
      return new ApiError(message, "invalid");
    };
    let answer: unknown;
    try {
      answer = await request();
    } catch (error) {
      // npm records the commit a version was published from, pushed or not. Its tag is in the repository.
      if (
        refs ||
        !(pkg.gitHeads?.[from] || pkg.gitHeads?.[to]) ||
        !(error instanceof ApiError) ||
        error.kind !== "missing"
      )
        throw error;
      let failure = error;
      const tagOf = async (version: string) => {
        try {
          return await resolveTag(version);
        } catch (missing) {
          if (!(missing instanceof ApiError) || missing.kind !== "missing")
            throw missing;
          failure = missing;
          return undefined;
        }
      };
      const tags = [await tagOf(from), await tagOf(to)];
      const commits = [pkg.gitHeads?.[from], pkg.gitHeads?.[to]];
      // Only one of the two commits may be the lost one: a tag can be elsewhere, so the other stays.
      const pairs = [
        [commits[0], tags[1]],
        [tags[0], commits[1]],
        [tags[0], tags[1]],
      ].filter(
        (pair): pair is [string, string] =>
          !!pair[0] && !!pair[1] && (pair[0] !== base || pair[1] !== head),
      );
      for (const pair of pairs) {
        [base, head] = pair;
        try {
          answer = await request();
          break;
        } catch (missing) {
          if (!(missing instanceof ApiError) || missing.kind !== "missing")
            throw missing;
        }
      }
      if (answer === undefined) throw failure;
    }
    const range = rangeOf();
    const data = record(answer);
    if (
      !Array.isArray(data.commits) ||
      !["ahead", "behind", "diverged", "identical"].includes(data.status) ||
      typeof data.total_commits !== "number"
    )
      throw invalid("GitHub returned invalid comparison data. Try again.");
    const commits = data.commits.map((value: unknown) => {
      const item = record(value);
      const commit = record(item.commit);
      const sha = text(item.sha);
      if (!sha || !text(commit.message))
        throw invalid("GitHub returned an incomplete commit. Try again.");
      return {
        sha,
        title: text(commit.message).split("\n")[0],
        author: text(record(commit.author).name),
        url: `${repo.url}/commit/${encodeURIComponent(sha)}`,
      };
    });
    const files = (Array.isArray(data.files) ? data.files : []).map(
      (value: unknown) => {
        const file = record(value);
        const path = text(file.filename);
        return {
          path,
          previousPath: text(file.previous_filename),
          status: text(file.status),
          additions: count(file.additions),
          deletions: count(file.deletions),
          url: `${repo.url}/blob/${encodeURIComponent(file.status === "removed" ? base : head)}/${path.split("/").map(encodeURIComponent).join("/")}`,
        };
      },
    );
    if (data.total_commits > (page - 1) * 100 && commits.length === 0)
      throw invalid(
        "GitHub returned an incomplete comparison page. Try again.",
      );
    return {
      base,
      head,
      url: `${repo.url}/compare/${range}`,
      status: data.status,
      totalCommits: data.total_commits,
      commits,
      files,
      filesMayBeTruncated: files.length >= 300,
      commitsMissing:
        commits.length < Math.min(100, data.total_commits - (page - 1) * 100),
      // Later pages never carry them.
      filesMissing: page === 1 && !Array.isArray(data.files),
      nextPage: page * 100 < data.total_commits ? page + 1 : undefined,
    };
  }
}
