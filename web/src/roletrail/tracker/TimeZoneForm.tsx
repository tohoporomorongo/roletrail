import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Alert, Button, TextField } from "@mui/material";
import { send } from "../../shared/http";

export function TimeZoneForm({
  current,
  onSaved,
}: {
  current: string;
  onSaved: (zone: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string>();
  const [zones] = useState(() =>
    Array.from(
      new Set([
        "UTC",
        current,
        ...(Intl.supportedValuesOf?.("timeZone") ?? []),
      ]),
    ).sort(),
  );
  const selected = draft ?? current;
  const save = useMutation({
    mutationFn: () =>
      send<{ timeZone: string }>("/me", { timeZone: selected }, "PATCH"),
    onSuccess: async ({ timeZone }) => {
      await onSaved(timeZone);
      setDraft(undefined);
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();

        if (selected !== current && !save.isPending) save.mutate();
      }}
    >
      <div className="row zone-settings">
        <TextField
          select
          size="small"
          label="Time zone"
          value={selected}
          disabled={save.isPending}
          slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
          onChange={(e) => {
            setDraft(e.target.value);
            save.reset();
          }}
        >
          {zones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll("_", " ")}
            </option>
          ))}
        </TextField>
        <Button
          type="submit"
          disabled={selected === current}
          loading={save.isPending}
        >
          Save time zone
        </Button>
      </div>
      <p>
        Applies to reports, interview times and dates in chat. Saved timestamps
        stay the same.
      </p>
      {save.isSuccess && <p role="status">Time zone saved.</p>}
      {save.error && <Alert severity="error">{save.error.message}</Alert>}
    </form>
  );
}
