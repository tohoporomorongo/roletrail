import { act, renderHook, cleanup } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import { useDictation } from "./useDictation";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("aborts when the sheet closes and ignores late microphone events", () => {
  const speech = {
    start: vi.fn(),
    abort: vi.fn(),
    onresult: vi.fn(),
    onend: vi.fn(),
  };
  const onText = vi.fn();

  vi.stubGlobal(
    "webkitSpeechRecognition",
    class {
      constructor() {
        return speech;
      }
    },
  );

  const { result, rerender } = renderHook(
    (visible: boolean) => useDictation(onText, visible),
    { initialProps: true },
  );

  act(() => result.current.toggle());
  act(() => speech.onresult({ results: [[{ transcript: "discard this" }]] }));
  rerender(false);
  expect(speech.abort).toHaveBeenCalledOnce();
  expect(result.current.active).toBe(false);
  act(() => speech.onend());
  expect(onText).not.toHaveBeenCalled();
});
