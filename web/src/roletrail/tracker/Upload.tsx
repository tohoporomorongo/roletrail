import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  TextField,
  Tooltip,
} from "@mui/material";
import { Paperclip, Upload as UploadIcon } from "lucide-react";
import { send } from "../../shared/http";
import { resumesQuery } from "./api";

const maxBytes = 5 * 1024 * 1024;

export function useUpload() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: async ({ path, file, label }: Upload) => {
      if (file.size > maxBytes) throw new Error("The PDF must be under 5 MB.");

      const form = new FormData();

      if (label) form.set("label", label);

      form.set("file", file);

      return send<Uploaded>(path, form);
    },
    onSuccess: () => client.invalidateQueries(resumesQuery),
  });
}

type Uploaded = { id: string; resumeId: string; version: number };
type Upload = { path: string; file: File; label?: string };

export function PdfButton({
  children,
  name,
  loading = false,
  disabled = false,
  onPick,
}: {
  // Without a label the button shows only an icon.
  children?: string;
  name: string;
  loading?: boolean;
  disabled?: boolean;
  onPick: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        aria-label={children ? name : name + " file"}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];

          if (file) onPick(file);

          // Allow picking the same file again after an error.
          e.target.value = "";
        }}
      />
      {children ? (
        <Button
          startIcon={<UploadIcon size={15} />}
          loading={loading}
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          {children}
        </Button>
      ) : (
        <Tooltip title={name}>
          <span>
            <IconButton
              type="button"
              className="microphone"
              aria-label={name}
              disabled={disabled}
              onClick={() => input.current?.click()}
            >
              <Paperclip size={17} />
            </IconButton>
          </span>
        </Tooltip>
      )}
    </>
  );
}

export type Attached = { versionId: string; name: string };

// Picks a PDF and saves it as a new resume or as the next version of one.
export function AttachPdf({
  children,
  disabled,
  onAttached,
}: {
  children?: string;
  disabled?: boolean;
  onAttached: (value: Attached) => void;
}) {
  const [file, setFile] = useState<File>();
  const [target, setTarget] = useState("");
  const [label, setLabel] = useState("");
  const resumes = useQuery(resumesQuery).data?.filter((r) => !r.archived) ?? [];
  const upload = useUpload();
  const existing = resumes.find((r) => r.id === target);

  function save() {
    const name = existing?.label ?? label.trim();

    if (!file || !name) return;

    upload.mutate(
      existing
        ? { path: `/resumes/${existing.id}/versions`, file }
        : { path: "/resumes", file, label: name },
      {
        onSuccess: ({ id, version }) => {
          setFile(undefined);
          onAttached({ versionId: id, name: `${name} v${version}` });
        },
      },
    );
  }

  return (
    <>
      <PdfButton
        name="Attach resume PDF"
        disabled={disabled}
        onPick={(picked) => {
          upload.reset();
          setFile(picked);
          setTarget("");
          setLabel(picked.name.replace(/\.pdf$/i, "").slice(0, 80));
        }}
      >
        {children}
      </PdfButton>
      <Dialog
        open={!!file}
        fullWidth
        maxWidth="xs"
        onClose={() => {
          if (!upload.isPending) setFile(undefined);
        }}
        aria-labelledby="attach-title"
      >
        <DialogTitle id="attach-title">Save resume</DialogTitle>
        {/* No form element: its submit would bubble to the form around it. */}
        <DialogContent className="attach">
          <small>{file?.name}</small>
          {!!resumes.length && (
            <TextField
              select
              label="Save as"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              slotProps={{
                select: { native: true },
                inputLabel: { shrink: true },
              }}
            >
              <option value="">New resume</option>
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  New version of {r.label}
                </option>
              ))}
            </TextField>
          )}
          {!existing && (
            <TextField
              label="Resume name"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") save();
              }}
              slotProps={{ htmlInput: { maxLength: 80 } }}
            />
          )}
          {upload.error && (
            <Alert severity="error">{upload.error.message}</Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            color="inherit"
            disabled={upload.isPending}
            onClick={() => setFile(undefined)}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={!existing && !label.trim()}
            loading={upload.isPending}
            onClick={save}
          >
            Attach
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
