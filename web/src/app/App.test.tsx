import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";

// jsdom does not implement the native dialog methods.
Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) {
    this.open = true;
  },
  close(this: HTMLDialogElement) {
    this.open = false;
  },
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = {
  id: 15,
  title: "Platform Developer",
  company: "Example",
  city: "Sydney",
  salary: "A$120k",
  format: "remote",
};

function setup() {
  const history: unknown[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init: RequestInit) => {
      switch (path) {
        case "/api/vacancies":
          return Response.json([card]);
        case "/api/resume":
          return Response.json({ text: "My resume" });
        case "/api/vacancies/15":
          return Response.json({ ...card, text: "Build an API" });
        case "/api/vacancies/analyze":
          return Response.json({
            skills: ["SQL"],
            match: { score: 88, strengths: ["TypeScript"], gaps: [] },
          });
        case "/api/chat": {
          history.push(JSON.parse(String(init.body)).messages);

          const bytes = new TextEncoder().encode(
            'data: {"type":"text","text":"Hello 🌍"}\n\ndata: {"type":"done"}\n\n',
          );

          return new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(bytes.slice(0, 37));
                controller.enqueue(bytes.slice(37));
                controller.close();
              },
            }),
          );
        }
        default:
          throw new Error(path);
      }
    }),
  );
  render(<App />);

  return { user: userEvent.setup(), history };
}

it("expands a job without editing the draft and supports comparison and resume", async () => {
  const { user } = setup();

  await user.click(await screen.findByText(card.title));
  expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe(
    "",
  );
  await user.click(await screen.findByText("Compare with resume"));
  await screen.findByText("88/100 resume match");
  await user.click(screen.getByText("Discuss in chat"));
  await screen.findByDisplayValue(/Build an API/);
  await user.click(screen.getByText("Resume"));
  await screen.findByText("My resume");
});
it("streams split events and sends conversation history on the next turn", async () => {
  const { user, history } = setup();

  await user.type(screen.getByLabelText("Message"), "Hi{Enter}");
  await screen.findByText("Hello 🌍");
  await user.type(screen.getByLabelText("Message"), "Next{Enter}");
  await screen.findAllByText("Next");
  expect(history[1]).toEqual([
    { role: "user", content: "Hi" },
    { role: "assistant", content: "Hello 🌍" },
    { role: "user", content: "Next" },
  ]);
});

it("keeps saved jobs in this browser and filters by format", async () => {
  const { user } = setup();

  await user.click(
    await screen.findByRole("button", { name: "Save " + card.title }),
  );
  await user.click(screen.getByRole("button", { name: /Saved/ }));
  expect(JSON.parse(localStorage.getItem("career.saved-jobs")!)).toEqual([
    card.id,
  ]);
  await user.click(screen.getByLabelText("Filter by work format"));
  await user.click(screen.getByRole("button", { name: "hybrid" }));
  await screen.findByText("No matching jobs.");
  await user.click(screen.getByRole("button", { name: "All" }));
  await user.click(screen.getByRole("button", { name: "Save " + card.title }));
  await screen.findByText("Bookmark a job to save it here.");
});

it("only attaches the resume on request and clears history with a new chat", async () => {
  const { user, history } = setup();

  vi.stubGlobal("confirm", () => true);
  await user.click(await screen.findByText("Attach resume"));
  await user.type(screen.getByLabelText("Message"), "Review{Enter}");
  await screen.findByText("Hello 🌍");
  expect(history[0]).toEqual([
    { role: "user", content: "Review\n\n<resume>\nMy resume\n</resume>" },
  ]);
  await user.click(screen.getByLabelText("New chat"));
  await user.type(screen.getByLabelText("Message"), "Hi{Enter}");
  await screen.findByText("Hello 🌍");
  expect(history[1]).toEqual([{ role: "user", content: "Hi" }]);
});
