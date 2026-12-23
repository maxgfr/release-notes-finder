import { cleanup, fireEvent, screen } from "@testing-library/react";
import { render } from "../test-utils";
import { ReleasePanel } from "./ReleasePanel";
let mockOffline = true;
jest.mock("./MarkdownContent", () => {
  if (mockOffline) throw new Error("Loading chunk 1 failed.");
  return {
    __esModule: true,
    default: ({ body }: { body: string }) => body,
  };
});
afterEach(cleanup);
it("keeps the page when a part of it cannot be fetched, and offers to try again", async () => {
  render(
    <>
      <h1>The rest of the page</h1>
      <ReleasePanel
        resource={{
          status: "success",
          data: {
            version: "1.0.0",
            body: "A useful fix",
            url: "",
            baseUrl: "",
            status: "notes",
          },
        }}
        onRetry={() => undefined}
      />
    </>,
  );
  expect((await screen.findByRole("alert")).textContent).toContain(
    "could not be loaded",
  );
  expect(screen.getByText("The rest of the page")).toBeTruthy();
  mockOffline = false;
  fireEvent.click(screen.getByRole("button", { name: "Load it again" }));
  expect(await screen.findByText("A useful fix")).toBeTruthy();
});
