import { Alert, Button } from "@mui/material";

export function Loading() {
  return (
    <p className="empty" role="status">
      Loading…
    </p>
  );
}

export function Failure({
  error,
  retry,
}: {
  error: Error;
  retry: () => unknown;
}) {
  return (
    <Alert
      severity="error"
      action={
        <Button color="inherit" onClick={() => retry()}>
          Try again
        </Button>
      }
    >
      {error.message}
    </Alert>
  );
}
