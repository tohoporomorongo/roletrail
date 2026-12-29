import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button } from "@mui/material";
import { request, send } from "../../shared/http";
import { forget, userQuery, type User } from "./api";
import { CodeField, Entry } from "./SignIn";

export function VerifyEmail({ user }: { user: User }) {
  const [code, setCode] = useState("");
  const client = useQueryClient();
  const verify = useMutation({
    mutationFn: () => send<User>("/auth/verify", { code }),
    onSuccess: (next) => client.setQueryData(userQuery.queryKey, next),
  });
  const resend = useMutation({
    mutationFn: () => request("/auth/verify/resend", {}),
    onSuccess: () => {
      setCode("");
      verify.reset();
    },
  });
  const signOut = useMutation({
    mutationFn: () => request("/auth/logout", {}),
    onSuccess: () => forget(client),
  });
  const error = verify.error ?? resend.error ?? signOut.error;

  return (
    <Entry title="Confirm your email">
      <p>Enter the code sent to {user.email}.</p>
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault();
          resend.reset();
          verify.mutate();
        }}
      >
        <CodeField value={code} onChange={setCode} />
        {error && <Alert severity="error">{error.message}</Alert>}
        {resend.isSuccess && !error && (
          <Alert severity="success">New code sent.</Alert>
        )}
        <Button type="submit" variant="contained" loading={verify.isPending}>
          Confirm
        </Button>
      </form>
      <div className="links">
        <Button
          loading={resend.isPending}
          onClick={() => {
            verify.reset();
            resend.mutate();
          }}
        >
          Send again
        </Button>
        <Button color="inherit" onClick={() => signOut.mutate()}>
          Use another account
        </Button>
      </div>
    </Entry>
  );
}
