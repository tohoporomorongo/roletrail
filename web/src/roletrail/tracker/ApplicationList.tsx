import { useReadOnly } from "./billing";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button, TextField } from "@mui/material";
import { Plus } from "lucide-react";
import {
  applicationsQuery,
  outcomes,
  pageSize,
  resumesQuery,
  stages,
} from "./api";
import { ApplicationForm } from "./ApplicationForm";
import { ApplicationTable } from "./ApplicationTable";
import { formatDay } from "./dates";
import { go } from "./route";
import { Failure, Loading } from "./State";

const names = [
  "search",
  "stage",
  "outcome",
  "resumeVersionId",
  "rejectedIn",
  "from",
  "to",
] as const;

type Filters = Partial<Record<(typeof names)[number], string>>;

function Pick({
  label,
  value = "",
  options,
  onChange,
}: {
  label: string;
  value?: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <TextField
      select
      size="small"
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
    >
      <option value="">Any</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </TextField>
  );
}

const plain = (values: string[]) => values.map((v) => ({ value: v, label: v }));

export function ApplicationList({
  timeZone,
  query,
}: {
  timeZone: string;
  query: string;
}) {
  const params = new URLSearchParams(query);
  const filters: Filters = Object.fromEntries(
    names.flatMap((n) => (params.get(n) ? [[n, params.get(n)!]] : [])),
  );
  const active = new URLSearchParams(filters).toString();
  const [search, setSearch] = useState(filters.search ?? "");
  const [paging, setPaging] = useState({ active, page: 0 });
  const page = paging.active === active ? paging.page : 0;
  const [adding, setAdding] = useState(false);
  const resumes = useQuery(resumesQuery);
  const { data, error, refetch } = useQuery({
    ...applicationsQuery(active, page),
    placeholderData: keepPreviousData,
  });
  const set = (change: Filters) =>
    go("applications", { ...filters, ...change }, true);
  const turn = (to: number) => setPaging({ active, page: to });

  useEffect(() => {
    if (search.trim() === (filters.search ?? "")) return;

    const timer = setTimeout(
      () => go("applications", { ...filters, search: search.trim() }, true),
      250,
    );

    return () => clearTimeout(timer);
    // Only typing starts a search. Other filters apply immediately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const readOnly = useReadOnly();
  const add = (
    <Button
      variant="contained"
      startIcon={<Plus size={16} />}
      disabled={readOnly}
      onClick={() => setAdding(true)}
    >
      Add application
    </Button>
  );
  const empty = data && !data.total && !active;

  return (
    <>
      <div className="row between heading">
        <h1>Applications</h1>
        {data && !empty && add}
      </div>
      {data && !empty && (
        <div className="filters list-filters">
          <TextField
            size="small"
            label="Company or role"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Pick
            label="Stage"
            value={filters.stage}
            options={plain(stages)}
            onChange={(stage) => set({ stage })}
          />
          <Pick
            label="Outcome"
            value={filters.outcome}
            options={plain(outcomes)}
            onChange={(outcome) => set({ outcome })}
          />
          {!!resumes.data?.length && (
            <Pick
              label="Resume"
              value={filters.resumeVersionId}
              options={resumes.data.flatMap((r) =>
                r.versions.map((v) => ({
                  value: v.id,
                  label: `${r.label} v${v.version}`,
                })),
              )}
              onChange={(resumeVersionId) => set({ resumeVersionId })}
            />
          )}
          {filters.rejectedIn && (
            <Button onClick={() => set({ rejectedIn: "" })}>
              Rejected in {filters.rejectedIn} ×
            </Button>
          )}
          {(filters.from || filters.to) && (
            <Button onClick={() => set({ from: "", to: "" })}>
              {[filters.from, filters.to]
                .map((d) => (d ? formatDay(d) : "…"))
                .join(" – ")}{" "}
              ×
            </Button>
          )}
          {active && (
            <Button
              onClick={() => {
                setSearch("");
                go("applications", {}, true);
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      )}
      {error ? (
        <Failure error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : empty ? (
        <article className="panel start">
          <h2>Track your first application</h2>
          <p>Company and role are enough to begin.</p>
          {add}
        </article>
      ) : (
        <article className="panel table">
          <div className="row between">
            <h2>
              {data.total} {data.total === 1 ? "application" : "applications"}
            </h2>
            {data.total > pageSize && (
              <span className="row">
                <Button disabled={!page} onClick={() => turn(page - 1)}>
                  Newer
                </Button>
                <Button
                  disabled={(page + 1) * pageSize >= data.total}
                  onClick={() => turn(page + 1)}
                >
                  Older
                </Button>
              </span>
            )}
          </div>
          {data.total ? (
            <ApplicationTable items={data.items} timeZone={timeZone} />
          ) : (
            <p className="empty">No applications match these filters.</p>
          )}
        </article>
      )}
      {adding && (
        <ApplicationForm
          timeZone={timeZone}
          close={() => setAdding(false)}
          saved={(id) => {
            setAdding(false);
            location.hash = "applications/" + id;
          }}
        />
      )}
    </>
  );
}
