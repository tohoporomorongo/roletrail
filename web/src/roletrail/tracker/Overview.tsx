import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button, MenuItem, Select } from "@mui/material";
import { ArrowUpRight, CalendarClock, CalendarDays } from "lucide-react";
import { Bars, Ring, StatTiles } from "../Charts";
import {
  analyticsQuery,
  applicationsQuery,
  stages,
  upcomingQuery,
} from "./api";
import { formatTime } from "./dates";
import { ApplicationTable } from "./ApplicationTable";
import { go } from "./route";
import { Failure, Loading } from "./State";

const monthName = (month: string) =>
  new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(
    new Date(month + "-15T00:00:00Z"),
  );

function lastDay(month: string) {
  const [year, number] = month.split("-").map(Number);

  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}

const colors: Record<string, string> = {
  Applied: "#f5b67d",
  HR: "#76b3ff",
  Technical: "#a893f6",
  Final: "#e884b8",
  Offer: "#68e2bc",
};

export function Overview({ timeZone }: { timeZone: string }) {
  const [rejections, setRejections] = useState(false);
  const [months, setMonths] = useState("6");
  const { data, error, refetch } = useQuery({
    ...analyticsQuery(months),
    placeholderData: keepPreviousData,
  });
  const upcoming = useQuery(upcomingQuery);
  const recent = useQuery(applicationsQuery("", 0, 5));

  if (error) return <Failure error={error} retry={refetch} />;

  if (!data) return <Loading />;

  const { cohort, activity, from, to } = data;
  const range = { from, to };
  const open = (query: Record<string, string> = {}) =>
    go("applications", { ...range, ...query });

  return (
    <>
      <div className="row between heading">
        <h1>Overview</h1>
        <Select
          size="small"
          inputProps={{ "aria-label": "Period" }}
          startAdornment={<CalendarDays size={16} />}
          value={months}
          onChange={(e) => setMonths(e.target.value)}
        >
          {["3", "6", "12"].map((m) => (
            <MenuItem key={m} value={m}>
              Last {m} months
            </MenuItem>
          ))}
        </Select>
      </div>
      <StatTiles
        tiles={[
          {
            label: "Applications",
            value: cohort.total,
            trend: activity.map((m) => m.applied),
            onSelect: () => open(),
          },
          {
            label: "Active",
            value: cohort.outcomes.Active ?? 0,
            onSelect: () => open({ outcome: "Active" }),
          },
          {
            label: "At offer stage",
            value: cohort.offers,
            onSelect: () => open({ stage: "Offer" }),
          },
          {
            label: "Rejected",
            value: cohort.outcomes.Rejected ?? 0,
            trend: activity.map((m) => m.rejected),
            onSelect: () => open({ outcome: "Rejected" }),
          },
        ]}
      />
      {!!upcoming.data?.length && (
        <article className="panel">
          <h2>Upcoming interviews</h2>
          <ul className="versions">
            {upcoming.data.map((i) => (
              <li key={i.id} className="row">
                <CalendarClock size={15} />
                <a href={"#applications/" + i.applicationId}>
                  {i.company} · {i.stage}
                </a>
                <small>{formatTime(i.scheduledAt, timeZone)}</small>
              </li>
            ))}
          </ul>
        </article>
      )}
      <div className="charts">
        <Bars
          metric={rejections ? "rejection" : "application"}
          caption={
            <Select
              native
              size="small"
              value={rejections ? "rejected" : "applied"}
              inputProps={{ "aria-label": "Monthly activity" }}
              onChange={(e) => setRejections(e.target.value === "rejected")}
            >
              <option value="applied">Applied</option>
              <option value="rejected">Rejected</option>
            </Select>
          }
          bars={activity.map((m) => ({
            label: monthName(m.month),
            hint: m.month,
            count: rejections ? m.rejected : m.applied,
          }))}
          onSelect={(i) => {
            const { month } = activity[i];

            if (rejections) return go("applications", { rejectedIn: month });

            go("applications", { from: month + "-01", to: lastDay(month) });
          }}
        />
        <Ring
          key={months}
          segments={stages
            .filter((s) => cohort.losses[s] || !["Final", "Offer"].includes(s))
            .map((stage) => ({
              label: stage === "Applied" ? "Before HR" : stage,
              count: cohort.losses[stage] ?? 0,
              color: colors[stage],
              onSelect: () => open({ outcome: "Rejected", stage }),
            }))}
        />
      </div>
      {!!Object.keys(data.interviews).length && (
        <article className="panel table">
          <div className="row between">
            <h2>Interview results</h2>
          </div>
          <table className="numbers">
            <thead>
              <tr>
                <th>Stage</th>
                <th>Passed</th>
                <th>Failed</th>
                <th>Pending</th>
                <th>Pass rate</th>
              </tr>
            </thead>
            <tbody>
              {stages.flatMap((stage) => {
                const counts = data.interviews[stage];

                if (!counts) return [];

                const { passed, failed, pending } = counts;
                const decided = passed + failed;

                return (
                  <tr key={stage}>
                    <td>{stage}</td>
                    <td>{passed}</td>
                    <td>{failed}</td>
                    <td>{pending}</td>
                    <td>
                      {decided
                        ? Math.round((passed * 100) / decided) +
                          "% of " +
                          decided
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </article>
      )}
      {!!data.resumes.length && (
        <article className="panel table">
          <div className="row between">
            <h2>Resumes compared</h2>
            <small>Small samples don’t prove one is better</small>
          </div>
          <table className="numbers">
            <thead>
              <tr>
                <th>Resume</th>
                <th>Applications</th>
                <th>Past Applied</th>
                <th>Technical+</th>
                <th>Offers</th>
              </tr>
            </thead>
            <tbody>
              {data.resumes.map((r) => (
                <tr key={r.versionId}>
                  <td>
                    <button
                      className="plain link"
                      onClick={() => open({ resumeVersionId: r.versionId })}
                    >
                      {r.label} v{r.version}
                    </button>
                  </td>
                  <td>{r.applications}</td>
                  <td>{r.progressed}</td>
                  <td>{r.technical}</td>
                  <td>{r.offers}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      )}
      <article className="panel table">
        <div className="row between">
          <h2>Recent applications</h2>
          <Button
            endIcon={<ArrowUpRight size={16} />}
            onClick={() => go("applications")}
          >
            {recent.data?.total ? "View all" : "Add the first one"}
          </Button>
        </div>
        {recent.error ? (
          <Failure error={recent.error} retry={recent.refetch} />
        ) : !recent.data ? (
          <Loading />
        ) : recent.data.total ? (
          <ApplicationTable items={recent.data.items} timeZone={timeZone} />
        ) : (
          <p className="empty">Nothing tracked yet.</p>
        )}
      </article>
    </>
  );
}
