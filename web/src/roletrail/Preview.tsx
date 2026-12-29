import { Dialog, DialogContent, DialogTitle, IconButton } from "@mui/material";
import { X } from "lucide-react";
import { Company } from "./Company";
import type { Job } from "./data";

export default function Preview({
  cv,
  onClose,
}: {
  cv: Job | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!cv} onClose={() => onClose()} fullWidth maxWidth="xs">
      <DialogTitle className="row between">
        {cv?.cv} · Resume preview
        <IconButton onClick={() => onClose()} aria-label="Close preview">
          <X />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        {cv && (
          <>
            <Company job={cv} />
            <p>
              {
                [
                  "Node.js, PostgreSQL, Redis",
                  "Kubernetes, AWS, Terraform",
                  "TypeScript, OpenAI, retrieval",
                ][cv.id % 3]
              }
            </p>
            <small>Illustrative CV · No personal data</small>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
