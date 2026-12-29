import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { billingQuery } from "./billing";
import { Alert, Button, Drawer, Tab, Tabs, useMediaQuery } from "@mui/material";
import {
  BriefcaseBusiness,
  FileText,
  LayoutDashboard,
  LogOut,
  Settings2,
  Sparkles,
  Waypoints,
} from "lucide-react";
import { request } from "../../shared/http";
import { ApplicationDetail } from "./ApplicationDetail";
import { ApplicationList } from "./ApplicationList";
import { type User } from "./api";
import { Assistant } from "./Assistant";
import { Overview } from "./Overview";
import { go, pages, useRoute } from "./route";
import { Settings } from "./Settings";
import { Resumes } from "./Resumes";

const icons = {
  overview: LayoutDashboard,
  applications: BriefcaseBusiness,
  resumes: FileText,
  settings: Settings2,
};

export default function Workspace({
  user,
  leave,
  updateTimeZone,
}: {
  user: User;
  leave: () => void;
  updateTimeZone: (zone: string) => Promise<void>;
}) {
  const { hash, page, id, query } = useRoute();
  // The sheet belongs to the page it was opened on and closes on navigation.
  const [chat, setChat] = useState<string>();
  const narrow = useMediaQuery("(max-width: 1020px)");
  const signOut = useMutation({
    mutationFn: () => request("/auth/logout", {}),
    onSuccess: leave,
  });
  const billing = useQuery({
    ...billingQuery,
    refetchInterval: (q) => (q.state.data?.mode === "sandbox" ? 60000 : false),
  });
  const readOnly =
    billing.data?.mode === "sandbox" && !billing.data.subscription?.writable;
  const view = page + "/" + (id ?? "");

  // Newer browsers return a promise here, which React rejects as a cleanup.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  return (
    <>
      <header>
        <div className="brand">
          <i>
            <Waypoints size={22} />
          </i>
          Roletrail
        </div>
        <Tabs value={page} aria-label="Workspace">
          {pages.map((p) => {
            const Icon = icons[p];

            return (
              <Tab
                key={p}
                value={p}
                label={p[0].toUpperCase() + p.slice(1)}
                iconPosition="start"
                icon={<Icon size={17} />}
                onClick={() => go(p)}
              />
            );
          })}
        </Tabs>
        <small className="account">{user.email}</small>
        <Button
          color="inherit"
          startIcon={<LogOut size={15} />}
          loading={signOut.isPending}
          onClick={() => signOut.mutate()}
        >
          {signOut.error ? "Try again" : "Sign out"}
        </Button>
      </header>
      <main className="tracker">
        <section key={view} className="page">
          {readOnly && (
            <Alert severity="info">
              Read-only access. You can view and export your data.{" "}
              {page !== "settings" && (
                <a href="#settings">Open subscription settings</a>
              )}
            </Alert>
          )}
          {page === "overview" ? (
            <Overview timeZone={user.timeZone} />
          ) : page === "resumes" ? (
            <Resumes timeZone={user.timeZone} />
          ) : page === "settings" ? (
            <Settings
              user={user}
              leave={leave}
              updateTimeZone={updateTimeZone}
            />
          ) : id ? (
            <ApplicationDetail id={id} timeZone={user.timeZone} />
          ) : (
            <ApplicationList timeZone={user.timeZone} query={query} />
          )}
        </section>
        {narrow ? (
          <>
            <Button
              className="launch-chat"
              variant="contained"
              startIcon={<Sparkles size={16} />}
              onClick={() => setChat(hash)}
            >
              Assistant
            </Button>
            {/* Stay mounted so closing the sheet keeps the draft. */}
            <Drawer
              anchor="bottom"
              open={chat === hash}
              keepMounted
              onClose={() => setChat(undefined)}
            >
              <Assistant
                timeZone={user.timeZone}
                visible={chat === hash}
                selectedId={id}
                close={() => setChat(undefined)}
              />
            </Drawer>
          </>
        ) : (
          <Assistant timeZone={user.timeZone} selectedId={id} />
        )}
      </main>
    </>
  );
}
