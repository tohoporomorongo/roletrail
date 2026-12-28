import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";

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
  await user.click(screen.getByText("Compare with resume"));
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
