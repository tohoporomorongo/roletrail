import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Workspace } from "./Workspace";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

function setup() {
  vi.stubGlobal("scrollTo", vi.fn());
  render(<Workspace />);

  return userEvent.setup();
}

it("opens the corresponding applications when selecting a bar", async () => {
  const user = setup();

  await user.click(screen.getByRole("tab", { name: "Analytics" }));
  await user.click(screen.getByRole("button", { name: "Oct, 9 applications" }));
  expect(screen.getByText("9 results")).toBeTruthy();
  expect(screen.getAllByRole("row")).toHaveLength(10);
});

it("updates the dashboard and undoes the assistant action", async () => {
  const user = setup();

  await user.click(screen.getByText("I didn’t pass the technical interview."));
  expect(screen.getByRole("button", { name: "Rejected 18" })).toBeTruthy();
  await user.click(screen.getByText("Undo update"));
  expect(screen.getByRole("button", { name: "Rejected 17" })).toBeTruthy();
});

it("resets demo credentials on provider changes", async () => {
  const user = setup();

  await user.click(screen.getByRole("tab", { name: "Settings" }));
  await user.click(await screen.findByText("Use demo key"));
  await user.click(screen.getByText("Save changes"));
  await user.click(screen.getByText("Anthropic"));
  expect(screen.getByText("No key connected")).toBeTruthy();
  expect(screen.getByText("Claude Sonnet 5.6")).toBeTruthy();
});

function mockSpeech() {
  const speech = {
    lang: "",
    start: vi.fn(),
    stop: vi.fn(() => speech.onend()),
    abort: vi.fn(),
    onresult: vi.fn(),
    onerror: vi.fn(),
    onend: vi.fn(),
  };

  vi.stubGlobal(
    "webkitSpeechRecognition",
    class {
      constructor() {
        return speech;
      }
    },
  );

  return speech;
}

it("appends speech to an editable draft without submitting", async () => {
  const speech = mockSpeech();
  const user = setup();
  const field = screen.getByLabelText("Update role") as HTMLTextAreaElement;

  await user.type(field, "Kite Labs");
  await user.click(screen.getByLabelText("Start dictation"));
  expect(speech.lang).toBe("ru-RU");
  act(() =>
    speech.onresult({
      results: [[{ transcript: "не прошёл техническое интервью" }]],
    }),
  );
  await user.click(screen.getByLabelText("Stop dictation"));
  expect(field.value).toBe("Kite Labs не прошёл техническое интервью");
  expect(screen.queryByText("Undo update")).toBeNull();
  await user.type(field, ".{Enter}");
  expect(screen.getByText("Undo update")).toBeTruthy();
});

it("discards late speech after cancel and handles denied access", async () => {
  const speech = mockSpeech();
  const user = setup();

  await user.type(screen.getByLabelText("Update role"), "Keep this");
  await user.click(screen.getByLabelText("Switch dictation language"));
  await user.click(screen.getByLabelText("Start dictation"));
  expect(speech.lang).toBe("en-US");
  await user.click(screen.getByText("Cancel"));
  expect(speech.abort).toHaveBeenCalled();
  act(() => {
    speech.onresult({ results: [[{ transcript: "ignore" }]] });
    speech.onend();
  });
  await user.click(screen.getByLabelText("Start dictation"));
  act(() => speech.onerror({ error: "not-allowed" }));
  expect(screen.getByText(/Microphone access denied/)).toBeTruthy();
  expect(screen.getByDisplayValue("Keep this")).toBeTruthy();
});

it("suggests keyboard dictation without browser speech support", async () => {
  const user = setup();

  await user.click(screen.getByLabelText("Start dictation"));
  expect(screen.getByText(/Voice input is unavailable/)).toBeTruthy();
  await user.type(screen.getByLabelText("Update role"), "Typed");
  expect(screen.getByDisplayValue("Typed")).toBeTruthy();
});
