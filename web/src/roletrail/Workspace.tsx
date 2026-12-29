import { lazy, Suspense, useEffect, useState } from "react";
import {
  Button,
  MenuItem,
  Select,
  Tab,
  Tabs,
  useMediaQuery,
} from "@mui/material";
import {
  LayoutDashboard,
  BriefcaseBusiness,
  ChartColumn,
  Settings2,
  CalendarDays,
  Sparkles,
  Waypoints,
} from "lucide-react";
import { Applications } from "./Applications";
import { Assistant, type Message } from "./Assistant";
import { Charts, Stats } from "./Charts";

import {
  pages,
  months,
  metrics,
  seedJobs,
  outcome,
  matchUpdate,
  type Connection,
  type Metric,
  type Page,
  type Job,
} from "./data";

const Settings = lazy(() => import("./Settings"));
const Drawer = lazy(() => import("@mui/material/Drawer"));
const navIcons = [LayoutDashboard, BriefcaseBusiness, ChartColumn, Settings2];
const initial: Message[] = [
  { text: "Select a company to update an application." },
  {
    user: true,
    text: "I applied to Kite Labs with Node v3. I’m at the technical round.",
  },
  { text: "Kite Labs is tracked. How did the interview go?" },
];
const currentPage = () =>
  pages.find((p) => "#" + p.toLowerCase() === location.hash) ?? "Overview";

export function Workspace() {
  const [page, setPage] = useState<Page>(currentPage);
  const [period, setPeriod] = useState(6);
  const [filter, setFilter] = useState<Metric>("Applications");
  const [range, setRange] = useState<{ month: number; week?: number }>();
  const [jobs, setJobs] = useState(seedJobs);
  const [selected, setSelected] = useState(0);
  const [previous, setPrevious] = useState<Job>();
  const [messages, setMessages] = useState(initial);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [mobileChat, setMobileChat] = useState(false);
  const [drawerReady, setDrawerReady] = useState(false);
  const [draft, setDraft] = useState("");
  const narrow = useMediaQuery("(max-width: 1020px)");
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const active = jobs[selected];

  useEffect(() => {
    const handle = () => {
      setPage(currentPage());
      setMobileChat(false);
    };

    window.addEventListener("hashchange", handle);

    return () => window.removeEventListener("hashchange", handle);
  }, []);

  function go(
    next: Page,
    metric: Metric = "Applications",
    dates?: typeof range,
  ) {
    setPage(next);
    setFilter(metric);
    setRange(dates);
    setMobileChat(false);
    location.hash = next.toLowerCase();
    window.scrollTo(0, 0);
  }

  function reset() {
    setJobs(seedJobs);
    setSelected(0);
    setPrevious(undefined);
    setConnection(null);
    setPeriod(6);
    setMessages(initial);
    setDraft("");
    go("Overview");
  }

  function send(text: string) {
    const changes = matchUpdate(text);
    let reply = "Try “HR”, “technical rejection” or “offer”.";

    if (changes) {
      reply = "Already up to date.";

      if (changes.lost !== active.lost || changes.stage !== active.stage) {
        setPrevious(active);
        setJobs(jobs.map((j) => (j === active ? { ...j, ...changes } : j)));
        reply =
          active.name +
          " · " +
          changes.stage +
          " · " +
          (changes.lost
            ? "Rejected"
            : changes.stage === "Offer"
              ? "Offer received"
              : "Active");
      }
    }

    setMessages([...messages, { user: true, text }, { text: reply }]);
  }

  function select(j: Job) {
    if (j.id !== selected) {
      setSelected(j.id);
      setPrevious(undefined);
      setDraft("");
      setMessages([
        ...messages,
        { text: "Now tracking " + j.name + " · " + j.role + "." },
      ]);
    }

    setDrawerReady(true);
    setMobileChat(true);
  }

  const visible = jobs.filter((j) => j.month >= 6 - period);
  const filtered = visible.filter(
    (j) =>
      (filter === "Applications" || filter === outcome(j)) &&
      (!range ||
        (j.month === range.month &&
          (range.week === undefined ||
            Math.floor((j.day - 1) / 7) === range.week))),
  );
  const assistant = (
    <Assistant
      key={JSON.stringify([
        selected,
        connection?.provider,
        narrow && !mobileChat,
      ])}
      messages={messages}
      selected={active}
      draft={draft}
      setDraft={setDraft}
      reset={reset}
      send={send}
      model={connection?.model}
      close={narrow ? () => setMobileChat(false) : undefined}
      openSettings={() => go("Settings")}
      undo={
        previous
          ? () => {
              setJobs(jobs.map((j) => (j.id === previous.id ? previous : j)));
              setPrevious(undefined);
              setMessages([
                ...messages,
                { text: "Restored " + previous.name + "." },
              ]);
            }
          : undefined
      }
    />
  );

  return (
    <>
      <header>
        <div className="brand">
          <i>
            <Waypoints size={22} />
          </i>
          Roletrail
        </div>
        <Tabs
          value={page}
          aria-label="Workspace"
          onChange={(_, p: Page) => go(p)}
        >
          {pages.map((p, i) => {
            const Icon = navIcons[i];

            return (
              <Tab
                key={p}
                value={p}
                iconPosition="start"
                label={p}
                icon={<Icon size={17} />}
              />
            );
          })}
        </Tabs>
        <a className="demo" href="./">
          Exit demo
        </a>
        {narrow ? (
          <Button
            className="launch"
            variant="contained"
            startIcon={<Sparkles size={16} />}
            onClick={() => {
              setDrawerReady(true);
              setMobileChat(true);
            }}
          >
            Assistant
          </Button>
        ) : (
          <span className="avatar">SK</span>
        )}
      </header>
      <main>
        <section key={page} className="page">
          <div className="row between heading">
            <h1>{page}</h1>
            {page !== "Settings" && (
              <Select
                size="small"
                inputProps={{ "aria-label": "Application period" }}
                startAdornment={<CalendarDays size={16} />}
                value={period}
                onChange={(e) => {
                  setPeriod(Number(e.target.value));
                  setRange(undefined);
                }}
              >
                <MenuItem value={6}>Jul – Dec 2026</MenuItem>
                <MenuItem value={3}>Oct – Dec 2026</MenuItem>
                <MenuItem value={1}>December 2026</MenuItem>
              </Select>
            )}
          </div>
          {page === "Settings" ? (
            <Suspense fallback={<p>Loading settings…</p>}>
              <Settings
                connection={connection}
                save={(next) => {
                  if (connection?.provider !== next?.provider) {
                    setMessages([
                      {
                        text: next
                          ? "Demo mode · " + next.model + " selected."
                          : "AI disconnected. Demo actions remain available.",
                      },
                    ]);
                    setDraft("");
                    setPrevious(undefined);
                  }

                  setConnection(next);
                }}
              />
            </Suspense>
          ) : (
            <>
              {page !== "Applications" && (
                <>
                  <Stats
                    jobs={visible}
                    period={period}
                    select={(m) => go("Applications", m)}
                  />
                  <Charts
                    jobs={visible}
                    period={period}
                    onSelect={(month, week) =>
                      go("Applications", "Applications", { month, week })
                    }
                  />
                </>
              )}
              {page === "Applications" && (
                <div className="filters row">
                  {metrics.map((m) => (
                    <Button
                      key={m}
                      aria-pressed={filter === m}
                      onClick={() => setFilter(m)}
                    >
                      {m === "Applications" ? "All" : m}
                    </Button>
                  ))}
                  {range && (
                    <Button onClick={() => setRange(undefined)}>
                      {months[range.month]}{" "}
                      {range.week === undefined
                        ? ""
                        : "week " + (range.week + 1)}{" "}
                      ×
                    </Button>
                  )}
                </div>
              )}
              {page !== "Analytics" && (
                <Applications
                  rows={page === "Overview" ? visible : filtered}
                  selected={active}
                  select={select}
                  all={() => go("Applications")}
                  overview={page === "Overview"}
                />
              )}
            </>
          )}
        </section>
        {narrow ? (
          <Suspense fallback={null}>
            {drawerReady && (
              <Drawer
                anchor="bottom"
                open={mobileChat}
                transitionDuration={reduced ? 0 : 230}
                onClose={() => setMobileChat(false)}
              >
                {assistant}
              </Drawer>
            )}
          </Suspense>
        ) : (
          assistant
        )}
      </main>
    </>
  );
}
