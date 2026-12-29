import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  dayIn,
  dayToInstant,
  formatDate,
  instantToLocal,
  localToInstant,
} from "./dates";
import { createClient, Tracker } from "./Tracker";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

const user = {
  id: "u1",
  email: "sam@example.com",
  timeZone: "Asia/Tbilisi",
  verified: true,
};
const report = {
  from: "2026-11-01",
  to: "2026-12-31",
  cohort: {
    total: 3,
    offers: 0,
    outcomes: { Active: 1, Rejected: 2 },
    losses: { Technical: 2 },
  },
  activity: [
    { month: "2026-11", applied: 2, rejected: 0 },
    { month: "2026-12", applied: 1, rejected: 2 },
  ],
  resumes: [],
  interviews: {},
};
const saved = {
  id: "a1",
  company: "Orbit",
  role: "Engineer",
  url: null,
  description: null,
  appliedAt: "2026-12-10T10:00:00Z",
  stage: "Applied",
  outcome: "Active",
  nextAction: null,
  version: 4,
  resume: null,
};
const error = (status: number, detail: string) =>
  Response.json({ detail }, { status });

function setup(signedIn: boolean, hash = "#applications") {
  window.history.replaceState(null, "", "/" + hash);

  const state = {
    billing: { mode: "off" } as unknown,
    signedIn,
    personal: false,
    verified: true,
    items: [] as Record<string, unknown>[],
    connection: null as unknown,
    providers: [] as unknown[],
    offline: false,
    reply: {} as unknown,
  };
  const patches: Record<string, unknown>[] = [];
  const posts: { path: string; body: unknown }[] = [];

  vi.stubGlobal(
    "scrollTo",
    vi.fn(async () => {}),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init: RequestInit) => {
      const body =
        typeof init.body === "string" ? JSON.parse(init.body) : init.body;

      if (init.method === "POST") posts.push({ path, body });

      if (path === "/api/auth/options")
        return Response.json({
          registration: !state.personal,
          passwordReset: !state.personal,
        });

      if (path === "/api/billing") return Response.json(state.billing);

      if (path === "/api/billing/prices")
        return Response.json(
          ["week", "month", "year"].map((interval) => ({
            interval,
            cents: 500,
          })),
        );

      if (path === "/api/auth/login") {
        if (body.password !== "right") return error(401, "Incorrect password");

        state.signedIn = true;

        return Response.json(user);
      }

      if (path === "/api/auth/reset/request")
        return Response.json({}, { status: 202 });

      if (path === "/api/auth/reset") {
        state.signedIn = true;

        return Response.json(user);
      }

      if (path === "/api/auth/verify") {
        if (body.code !== "12345678") return error(400, "Wrong code");

        state.verified = true;

        return Response.json(user);
      }

      if (!state.signedIn) return error(401, "Sign in to continue");

      if (path === "/api/auth/me")
        return Response.json({ ...user, verified: state.verified });

      if (path === "/api/auth/logout") {
        state.signedIn = false;

        return new Response(null, { status: 204 });
      }

      if (path === "/api/resumes/r1/versions")
        return Response.json({ id: "v3", resumeId: "r1", version: 3 });

      if (path === "/api/resumes")
        return Response.json([
          {
            id: "r1",
            label: "Backend",
            versions: [
              { id: "v2", version: 2, createdAt: "2026-12-20T10:00:00Z" },
              { id: "v1", version: 1, createdAt: "2026-12-01T10:00:00Z" },
            ],
          },
        ]);

      if (path === "/api/applications") {
        if (body.url && !body.allowDuplicate)
          return Response.json(
            { detail: "You already track this job link", existingId: "a0" },
            { status: 409 },
          );

        const application = { ...body, id: "a1", version: 1, resume: null };

        state.items.push(application);

        return Response.json({ application, eventId: "e1" }, { status: 201 });
      }

      if (path === "/api/me" && init.method === "PATCH") {
        patches.push(body);

        return Response.json(body);
      }

      if (init.method === "PATCH") {
        const item = state.items[0];

        patches.push(body);
        Object.assign(item, body.changes, { version: body.version + 1 });

        return Response.json({ application: item, eventId: "e2" });
      }

      if (path.startsWith("/api/analytics")) return Response.json(report);

      if (path === "/api/ai/models")
        return state.offline
          ? error(400, "Model catalog unavailable")
          : Response.json({ providers: state.providers });

      if (path === "/api/me/ai-connection" && init.method === "DELETE") {
        state.connection = null;

        return new Response(null, { status: 204 });
      }

      if (path === "/api/me/ai-connection" && init.method === "PUT") {
        patches.push(body);
        state.connection = {
          provider: body.provider,
          model: body.model,
          keyHint: "1234",
        };
      }

      if (path === "/api/me/ai-connection")
        return Response.json({ connection: state.connection });

      if (path === "/api/assistant/messages")
        return Response.json(init.method === "POST" ? state.reply : []);

      if (path.startsWith("/api/applications?"))
        return Response.json({ items: state.items, total: state.items.length });

      if (/\/(events|interviews|upcoming)$/.test(path))
        return Response.json([]);

      return state.items[0]
        ? Response.json(state.items[0])
        : error(404, "Application not found");
    }),
  );

  const session = createClient();

  render(<Tracker client={session} />);

  return { session, state, posts, patches, actor: userEvent.setup() };
}

it("signs in after a rejected password and starts without sample data", async () => {
  const { actor } = setup(false);

  await actor.type(await screen.findByLabelText(/Email/), user.email);
  await actor.type(screen.getByLabelText(/Password/), "wrong");
  await actor.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByText("Incorrect password")).toBeTruthy();
  await actor.clear(screen.getByLabelText(/Password/));
  await actor.type(screen.getByLabelText(/Password/), "right");
  await actor.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByText("Track your first application")).toBeTruthy();
  expect(screen.queryByText("Kite Labs")).toBeNull();
});

it("creates an application with the chosen resume version", async () => {
  const { actor, posts } = setup(true);

  await actor.click(await screen.findByText("Add application"));
  await actor.type(screen.getByLabelText(/Company/), " Orbit ");
  await actor.type(screen.getByLabelText(/Role/), "Engineer");
  await screen.findByRole("option", { name: "Backend v1" });
  await actor.selectOptions(screen.getByLabelText("Resume"), "Backend v1");
  await actor.type(screen.getByLabelText("Job link"), "https://example.com/1");
  await actor.click(screen.getByText("Save application"));
  await actor.click(await screen.findByText("Add anyway"));
  expect(await screen.findByRole("heading", { name: "Orbit" })).toBeTruthy();
  expect(location.hash).toBe("#applications/a1");
  expect(posts).toHaveLength(2);
  expect(posts[1].body).toMatchObject({
    company: "Orbit",
    url: "https://example.com/1",
    allowDuplicate: true,
    resumeVersionId: "v1",
    stage: "Applied",
    outcome: "Active",
  });
});

it("returns to sign-in when the session expires", async () => {
  const { actor, state } = setup(true);

  await screen.findByText("Track your first application");
  state.signedIn = false;
  await actor.click(screen.getByRole("tab", { name: "Resumes" }));
  expect(await screen.findByLabelText(/Password/)).toBeTruthy();
  expect(screen.queryByText(user.email)).toBeNull();
});

it("clears private records on sign out and only loads public login options", async () => {
  const { actor } = setup(true);

  await screen.findByText("Track your first application");
  await actor.click(screen.getByText("Sign out"));
  expect(await screen.findByLabelText(/Password/)).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 50));

  const paths = vi.mocked(fetch).mock.calls.map(([path]) => path);

  expect(paths.slice(paths.lastIndexOf("/api/auth/logout"))).toEqual([
    "/api/auth/logout",
    "/api/auth/options",
  ]);
  expect(location.hash).toBe("");
});

it("opens the workspace only after the email is confirmed", async () => {
  const { actor, state } = setup(true);

  state.verified = false;
  cleanup();
  render(<Tracker client={createClient()} />);

  const code = await screen.findByLabelText(/8-digit code/);

  expect(screen.queryByRole("tab")).toBeNull();
  await actor.type(code, "00000000{Enter}");
  expect(await screen.findByText("Wrong code")).toBeTruthy();
  await actor.clear(code);
  await actor.type(code, "12345678{Enter}");
  expect(await screen.findByText("Track your first application")).toBeTruthy();
});

it("resets a forgotten password with an emailed code", async () => {
  const { actor, posts } = setup(false);

  await actor.click(await screen.findByText("Forgot password?"));
  await actor.type(screen.getByLabelText(/Email/), user.email + "{Enter}");
  await actor.type(await screen.findByLabelText(/8-digit code/), "12345678");
  expect(
    screen
      .getByRole("button", { name: "Resend available after one minute" })
      .hasAttribute("disabled"),
  ).toBe(true);
  await actor.type(
    screen.getByLabelText(/New password/),
    "another long password{Enter}",
  );
  expect(await screen.findByText("Track your first application")).toBeTruthy();
  expect(posts.at(-1)?.body).toEqual({
    email: user.email,
    code: "12345678",
    password: "another long password",
  });
});

it("sends an attached PDF with the next message only", async () => {
  const { actor, state, posts } = setup(true);

  state.connection = { provider: "OpenAI", model: "m1" };
  state.reply = { kind: "message", text: "Done" };
  cleanup();
  render(<Tracker client={createClient()} />);
  await screen.findByPlaceholderText("What happened?");
  await actor.upload(
    screen.getByLabelText("Attach resume PDF file"),
    new File(["%PDF-"], "Platform.pdf", { type: "application/pdf" }),
  );
  await actor.selectOptions(
    await screen.findByLabelText("Save as"),
    "New version of Backend",
  );
  await actor.click(screen.getByRole("button", { name: "Attach" }));
  expect(await screen.findByText("Backend v3")).toBeTruthy();

  const field = screen.getByLabelText("Message");

  await actor.type(field, "Applied with this{Enter}");
  await screen.findByText("Done");
  await actor.type(field, "Another{Enter}");
  expect(
    posts
      .filter((p) => p.path === "/api/assistant/messages")
      .map((p) => (p.body as { resumeVersionId: unknown }).resumeVersionId),
  ).toEqual(["v3", null]);
});

it("connects a personal key and forgets it on the page", async () => {
  const { actor, state, patches } = setup(true, "#settings");

  state.providers = [
    { provider: "OpenAI", models: [], serverKey: false, userKey: false },
    {
      provider: "Anthropic",
      models: [{ id: "c1", name: "C1" }],
      serverKey: false,
      userKey: true,
    },
  ];
  cleanup();
  render(<Tracker client={createClient()} />);

  const connect = await screen.findByRole("button", { name: "Connect" });

  expect((connect as HTMLButtonElement).disabled).toBe(true);
  await actor.type(screen.getByLabelText("Your API key"), "sk-ant-1234");
  await actor.click(connect);
  expect(patches).toEqual([
    { provider: "Anthropic", model: "c1", key: "sk-ant-1234" },
  ]);

  const field = await screen.findByLabelText("Replace key ending in 1234");

  expect((field as HTMLInputElement).value).toBe("");
});

it("requires a name before uploading a resume", async () => {
  const { actor, posts } = setup(true);
  const file = new File(["%PDF-"], "cv.pdf", { type: "application/pdf" });

  await actor.click(await screen.findByRole("tab", { name: "Resumes" }));
  await screen.findByText("Version 2");
  await actor.upload(screen.getByLabelText("Resume PDF"), file);
  expect(screen.getByText("Name the resume first")).toBeTruthy();
  expect(posts).toHaveLength(0);
  await actor.type(screen.getByLabelText("Name"), "Platform");
  await actor.upload(screen.getByLabelText("Resume PDF"), file);
  expect(posts[0].path).toBe("/api/resumes");
  expect((posts[0].body as FormData).get("label")).toBe("Platform");
});

it("opens the rows behind a dashboard number", async () => {
  const { actor } = setup(true, "");

  await actor.click(await screen.findByRole("button", { name: "Rejected 2" }));
  expect(location.hash).toBe(
    "#applications?from=2026-11-01&to=2026-12-31&outcome=Rejected",
  );
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/offset=0&.*outcome=Rejected/),
    expect.anything(),
  );
  await actor.click(screen.getByRole("tab", { name: "Overview" }));
  await actor.click(await screen.findByLabelText("Dec, 1 application"));
  expect(location.hash).toBe("#applications?from=2026-12-01&to=2026-12-31");
});

it("updates progress against the version on screen", async () => {
  const { actor, state, patches } = setup(true, "#applications/a1");

  state.items.push({ ...saved });
  cleanup();
  render(<Tracker client={createClient()} />);

  const update = await screen.findByRole("button", { name: "Update" });

  expect((update as HTMLButtonElement).disabled).toBe(true);
  await actor.selectOptions(screen.getByLabelText("Outcome"), "Rejected");
  await actor.click(update);
  expect(await screen.findAllByText("Rejected")).toBeTruthy();
  expect(patches).toHaveLength(1);
  expect(patches[0]).toMatchObject({
    version: 4,
    changes: { stage: "Applied", outcome: "Rejected" },
  });
});

it("lets the user choose between several matching applications", async () => {
  const { actor, state, patches } = setup(true, "#applications/a1");
  const choice = { ...saved, role: "Platform" };

  state.items.push({ ...saved });
  state.connection = { provider: "OpenAI", model: "m1" };
  state.reply = {
    kind: "choose",
    text: "Which one?",
    choices: [saved, choice],
    change: {
      changes: { stage: "HR" },
      occurredAt: "2026-12-28T10:00:00Z",
    },
  };
  cleanup();
  render(<Tracker client={createClient()} />);
  await screen.findByPlaceholderText("What happened?");
  await actor.type(screen.getByLabelText("Message"), "HR at Orbit{Enter}");
  await actor.click(await screen.findByText("Orbit · Engineer · Applied"));
  expect(await screen.findByText(/^Saved · Orbit/)).toBeTruthy();
  expect(patches).toHaveLength(1);
  expect(patches[0]).toMatchObject({ version: 4, changes: { stage: "HR" } });
});

it("keeps chat closed without a connected model", async () => {
  setup(true, "#settings");

  expect(await screen.findByText(/The assistant is not set up/)).toBeTruthy();
  expect(
    (screen.getByLabelText("Message") as HTMLTextAreaElement).disabled,
  ).toBe(true);
});

it("converts interview times across daylight saving changes", () => {
  for (const [local, zone, instant] of [
    ["2026-12-30T15:30", "Asia/Tbilisi", "2026-12-30T11:30:00.000Z"],
    ["2026-03-29T04:00", "Europe/Berlin", "2026-03-29T02:00:00.000Z"],
    ["2026-03-28T23:00", "Europe/Berlin", "2026-03-28T22:00:00.000Z"],
  ]) {
    expect(localToInstant(local, zone)).toBe(instant);
    expect(instantToLocal(instant, zone)).toBe(local);
  }
});

it("keeps the chosen day in the account time zone", () => {
  for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago", "UTC"]) {
    const instant = dayToInstant("2026-03-08", zone);

    expect(dayIn(zone, new Date(instant))).toBe("2026-03-08");
    expect(formatDate(instant, zone)).toBe("8 Mar 2026");
  }
});

it("shows sandbox intervals and disables new applications without access", async () => {
  const { state, actor } = setup(true);

  state.billing = { mode: "sandbox", subscription: null, used: 0, limit: 100 };

  const link = await screen.findByText("Open subscription settings");

  expect(
    screen
      .getByRole("button", { name: "Add application" })
      .hasAttribute("disabled"),
  ).toBe(true);
  await actor.click(link);

  expect(await screen.findByRole("button", { name: /Weekly/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Monthly/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Yearly/ })).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: "Download ZIP with PDFs" })
      .getAttribute("href"),
  ).toBe("/api/me/export.zip?account=u1");
  await actor.click(screen.getByRole("button", { name: "Delete account" }));
  expect(
    await screen.findByText(/does not cancel a Paddle subscription/),
  ).toBeTruthy();
});

it("lets a user correct a misheard company and sends only after review", async () => {
  const speech = {
    start: vi.fn(),
    abort: vi.fn(),
    stop: vi.fn(),
    onresult: vi.fn(),
    onend: vi.fn(),
    onerror: vi.fn(),
  };

  vi.stubGlobal(
    "SpeechRecognition",
    class {
      constructor() {
        return speech;
      }
    },
  );

  const { actor, state, posts } = setup(true);

  state.connection = { provider: "Anthropic", model: "c1" };
  state.reply = { kind: "message", text: "Received" };

  const draft = await screen.findByPlaceholderText("What happened?");

  await actor.type(draft, "Applied to");
  await actor.click(screen.getByRole("button", { name: "Start dictation" }));
  act(() => speech.onresult({ results: [[{ transcript: "Flight Labs" }]] }));
  await actor.click(screen.getByRole("button", { name: "Stop dictation" }));
  act(() => speech.onend());
  expect((draft as HTMLTextAreaElement).value).toBe("Applied to Flight Labs");
  expect(posts).toHaveLength(0);
  await actor.clear(draft);
  await actor.type(draft, "Applied to Kite Labs");
  await actor.click(screen.getByRole("button", { name: "Start dictation" }));
  act(() => speech.onerror({ error: "not-allowed" }));
  expect(screen.getByText(/Microphone access denied/)).toBeTruthy();
  await actor.click(screen.getByLabelText("Send"));
  expect(await screen.findByText("Received")).toBeTruthy();
  expect(posts).toHaveLength(1);
  expect(posts[0].body).toMatchObject({ text: "Applied to Kite Labs" });
});

it("replaces the private cache and account hint when another tab changes the session", async () => {
  const { session, state } = setup(true);

  state.items = [saved];
  await screen.findByText("Orbit");
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/^\/api\/applications\?/),
    expect.objectContaining({ headers: { "X-Roletrail-Account": "u1" } }),
  );
  state.items = [];
  act(() => {
    session.setQueryData(["user"], {
      ...user,
      id: "u2",
      email: "other@example.com",
    });
  });
  await screen.findByText("other@example.com");
  expect(screen.queryByText("Orbit")).toBeNull();
  await screen.findByText("Track your first application");
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/^\/api\/applications\?/),
    expect.objectContaining({ headers: { "X-Roletrail-Account": "u2" } }),
  );
});

it("opens rejection activity by event month regardless of application date", async () => {
  const { actor } = setup(true, "");

  await actor.selectOptions(
    await screen.findByLabelText("Monthly activity"),
    "rejected",
  );
  await actor.click(screen.getByRole("button", { name: "Dec, 2 rejections" }));
  expect(await screen.findByText(/Rejected in 2026-12/)).toBeTruthy();
  expect(location.hash).toBe("#applications?rejectedIn=2026-12");
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/rejectedIn=2026-12/),
    expect.anything(),
  );
});

it("can disconnect a personal key during a model catalog outage", async () => {
  const { actor, state } = setup(true, "#settings");

  state.offline = true;
  state.connection = { provider: "Anthropic", model: "c1", keyHint: "1234" };
  await screen.findByText("Model catalog unavailable");
  await actor.click(await screen.findByRole("button", { name: "Disconnect" }));
  expect(state.connection).toBeNull();
  expect(screen.queryByLabelText("Your API key")).toBeNull();
});

it("persists a named time zone from Settings", async () => {
  const { actor, patches } = setup(true, "#settings");

  await actor.selectOptions(await screen.findByLabelText("Time zone"), "UTC");
  await actor.click(screen.getByText("Save time zone"));
  expect(await screen.findByText("Time zone saved.")).toBeTruthy();
  expect(patches).toEqual([{ timeZone: "UTC" }]);
});

it("keeps the link, CV and date when a chat draft is missing a role", async () => {
  const { state, actor, posts } = setup(true);

  state.connection = { provider: "Anthropic", model: "c1" };
  state.reply = {
    kind: "message",
    text: "Complete this application",
    draft: {
      company: "Kite Labs",
      url: "https://example.test/post/52",
      appliedAt: "2025-01-03T12:00:00Z",
      stage: "HR",
      commandId: "draft-1",
      resumeVersionId: "v2",
    },
  };
  await actor.type(
    await screen.findByPlaceholderText("What happened?"),
    "I applied{Enter}",
  );
  await actor.click(await screen.findByText("Complete application"));
  expect(await screen.findByDisplayValue("Kite Labs")).toBeTruthy();
  expect(screen.getByDisplayValue("https://example.test/post/52")).toBeTruthy();
  await actor.type(screen.getByLabelText(/Role/), "Platform Engineer");
  await actor.click(screen.getByRole("button", { name: "Save application" }));
  expect(posts.find((p) => p.path === "/api/applications")?.body).toMatchObject(
    { ...(state.reply as { draft: object }).draft, role: "Platform Engineer" },
  );
});

it("hides registration and email reset for a personal workspace", async () => {
  const { state, session } = setup(false);

  state.personal = true;
  await screen.findByLabelText(/Password/);
  await vi.waitFor(() =>
    expect(session.getQueryData(["auth-options"])).toEqual({
      registration: false,
      passwordReset: false,
    }),
  );
  expect(screen.queryByText("Create an account")).toBeNull();
  expect(screen.queryByText("Forgot password?")).toBeNull();
});
