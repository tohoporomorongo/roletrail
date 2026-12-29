import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, TextField } from "@mui/material";
import { Waypoints } from "lucide-react";
import { read, request, send } from "../../shared/http";
import { userQuery, type User } from "./api";

export function Entry({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="sign-in">
      <div className="brand">
        <i>
          <Waypoints size={22} />
        </i>
        Roletrail
      </div>
      <article className="panel">
        <h1>{title}</h1>
        {children}
      </article>
      <a href="?demo">Explore the demo without an account</a>
    </div>
  );
}

export function CodeField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <TextField
      label="8-digit code"
      required
      autoFocus
      autoComplete="one-time-code"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      slotProps={{ htmlInput: { inputMode: "numeric", maxLength: 12 } }}
    />
  );
}

type Mode = "signin" | "create" | "forgot" | "reset";

const titles: Record<Mode, string> = {
  signin: "Sign in",
  create: "Create account",
  forgot: "Reset password",
  reset: "Set a new password",
};
const actions: Record<Mode, string> = {
  signin: "Sign in",
  create: "Create account",
  forgot: "Send code",
  reset: "Save password",
};

export function SignIn() {
  const options = useQuery({
    queryKey: ["auth-options"],
    queryFn: ({ signal }) =>
      read<{ registration: boolean; passwordReset: boolean }>(
        "/auth/options",
        signal,
      ),
  });
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const client = useQueryClient();
  const fresh = mode === "create" || mode === "reset";
  const submit = useMutation({
    mutationFn: async () => {
      switch (mode) {
        case "signin":
          return send<User>("/auth/login", { email, password });
        case "create":
          return send<User>("/auth/register", {
            email,
            password,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          });
        case "forgot":
          await request("/auth/reset/request", { email });

          return null;
        case "reset":
          return send<User>("/auth/reset", { email, code, password });
      }
    },
    onSuccess: (user) => {
      if (user) client.setQueryData(userQuery.queryKey, user);
      else change("reset");
    },
  });

  const [canResend, setCanResend] = useState(false);
  const resend = useMutation({
    mutationFn: () => request("/auth/reset/request", { email }),
    onSuccess: () => {
      setCode("");
      setCanResend(false);
      submit.reset();
    },
  });

  useEffect(() => {
    if (mode !== "reset" || canResend) return;

    const timer = setTimeout(() => setCanResend(true), 61000);

    return () => clearTimeout(timer);
  }, [mode, canResend]);

  function change(next: Mode) {
    resend.reset();
    setCanResend(false);
    setMode(next);
    setPassword("");
    setCode("");
    submit.reset();
  }

  return (
    <Entry title={titles[mode]}>
      {mode === "reset" && (
        <p>
          If {email} has an account, a code is on its way. It expires in 15
          minutes.
        </p>
      )}
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault();

          if (!resend.isPending) submit.mutate();
        }}
      >
        {mode === "reset" ? (
          <CodeField value={code} onChange={setCode} />
        ) : (
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
        {mode !== "forgot" && (
          <TextField
            label={mode === "reset" ? "New password" : "Password"}
            type="password"
            autoComplete={fresh ? "new-password" : "current-password"}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            helperText={fresh ? "At least 12 characters" : undefined}
            slotProps={{
              htmlInput: { minLength: fresh ? 12 : 1, maxLength: 128 },
            }}
          />
        )}
        {submit.error && <Alert severity="error">{submit.error.message}</Alert>}
        <Button
          type="submit"
          variant="contained"
          disabled={resend.isPending}
          loading={submit.isPending}
        >
          {actions[mode]}
        </Button>
      </form>
      {mode === "reset" && (
        <>
          {resend.error && (
            <Alert severity="error">{resend.error.message}</Alert>
          )}
          <Button
            disabled={submit.isPending || !canResend}
            loading={resend.isPending}
            onClick={() => resend.mutate()}
          >
            {canResend
              ? "Send another code"
              : "Resend available after one minute"}
          </Button>
        </>
      )}
      <div className="links">
        {mode === "signin" ? (
          <>
            {options.data?.registration && (
              <Button
                disabled={submit.isPending}
                onClick={() => change("create")}
              >
                Create an account
              </Button>
            )}
            {options.data?.passwordReset && (
              <Button
                disabled={submit.isPending}
                onClick={() => change("forgot")}
              >
                Forgot password?
              </Button>
            )}
          </>
        ) : (
          <Button
            disabled={submit.isPending || resend.isPending}
            onClick={() => change("signin")}
          >
            {mode === "create"
              ? "I already have an account"
              : "Back to sign in"}
          </Button>
        )}
      </div>
    </Entry>
  );
}
