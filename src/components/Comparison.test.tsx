import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { normalizePackage } from "../domain/package";
import { readNavigation } from "../domain/navigation";
import { Resource } from "../hooks/usePackageSearch";
import { ReleaseNotes } from "../services/releases";
import { render } from "../test-utils";
import { Comparison } from "./Comparison";
jest.mock("./MarkdownContent", () => ({
  __esModule: true,
  default: ({ body }: { body: string }) => body,
}));
const pkg = normalizePackage(
  { versions: { "1.0.0": {}, "1.1.0": {}, "1.2.0": {}, "1.3.0": {} } },
  "example",
);
const notes = (version: string): Resource<ReleaseNotes> => ({
  status: "success",
  data: {
    version,
    body: `Notes of ${version}`,
    url: "",
    baseUrl: "",
    status: "notes",
  },
});
afterEach(cleanup);
it("shows after a resume the notes that were already read in their own tab", async () => {
  const pending = new Map<string, () => void>();
  function Page() {
    const [loaded, setLoaded] = useState({ "1.3.0": notes("1.3.0") } as Record<
      string,
      Resource<ReleaseNotes>
    >);
    return (
      <Comparison
        pkg={pkg}
        navigation={readNavigation("?q=example&from=1.0.0&to=1.3.0&view=range")}
        onNavigate={() => undefined}
        notes={loaded}
        load={(version) =>
          new Promise((resolve) =>
            pending.set(version, () => {
              setLoaded((before) => ({ ...before, [version]: notes(version) }));
              resolve(notes(version).data!);
            }),
          )
        }
        authRevision={0}
        compareVersions={() => new Promise(() => undefined)}
      />
    );
  }
  render(<Page />);
  fireEvent.click(screen.getByRole("button", { name: "Stop loading" }));
  await act(async () => pending.get("1.1.0")!());
  fireEvent.click(
    screen.getByRole("button", { name: "Resume / retry unfinished" }),
  );
  await act(async () => pending.get("1.2.0")!());
  for (const version of ["1.1.0", "1.2.0", "1.3.0"])
    expect(await screen.findByText(`Notes of ${version}`)).toBeTruthy();
});
it("goes on loading the other versions when one is retried meanwhile", async () => {
  const pending = new Map<string, (failed?: boolean) => void>();
  function Page() {
    const [loaded, setLoaded] = useState<
      Record<string, Resource<ReleaseNotes>>
    >({});
    return (
      <Comparison
        pkg={pkg}
        navigation={readNavigation("?q=example&from=1.0.0&to=1.3.0&view=range")}
        onNavigate={() => undefined}
        notes={loaded}
        load={(version) =>
          new Promise((resolve, reject) =>
            pending.set(version, (failed) => {
              const next: Resource<ReleaseNotes> = failed
                ? { status: "error", error: "Unreachable" }
                : notes(version);
              setLoaded((before) => ({ ...before, [version]: next }));
              if (failed) reject(new Error("Unreachable"));
              else resolve(next.data!);
            }),
          )
        }
        authRevision={0}
        compareVersions={() => new Promise(() => undefined)}
      />
    );
  }
  render(<Page />);
  await act(async () => pending.get("1.1.0")!(true));
  fireEvent.click(screen.getByRole("button", { name: "Retry release notes" }));
  await act(async () => pending.get("1.1.0")!());
  await act(async () => pending.get("1.2.0")!());
  await act(async () => pending.get("1.3.0")!());
  for (const version of ["1.1.0", "1.2.0", "1.3.0"])
    expect(await screen.findByText(`Notes of ${version}`)).toBeTruthy();
});
