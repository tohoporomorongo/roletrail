import { billingQuery } from "./billing";
import { TimeZoneForm } from "./TimeZoneForm";
import { BillingPanel } from "./BillingPanel";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Select,
  TextField,
} from "@mui/material";
import { Check, KeyRound } from "lucide-react";
import { HttpError, request, send } from "../../shared/http";
import {
  connectionQuery,
  modelsQuery,
  type Connection,
  type Models,
  type User,
} from "./api";
import { Failure, Loading } from "./State";

const consoles: Record<string, string> = {
  OpenAI: "https://platform.openai.com/api-keys",
  Anthropic: "https://platform.claude.com/settings/keys",
};

function useDisconnect() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: () =>
      request("/me/ai-connection", undefined, undefined, "DELETE"),
    onSuccess: () =>
      client.setQueryData(connectionQuery.queryKey, { connection: null }),
  });
}

function OfflineConnection({ connection }: { connection: Connection }) {
  const remove = useDisconnect();

  return (
    <div>
      <p>
        {connection.provider} · {connection.model} is unavailable. Disconnect to
        remove the saved connection from Roletrail.
      </p>
      <Button
        color="error"
        loading={remove.isPending}
        onClick={() => remove.mutate()}
      >
        Disconnect
      </Button>
      {remove.error && <Alert severity="error">{remove.error.message}</Alert>}
    </div>
  );
}

function ConnectionForm({
  providers,
  connection,
}: {
  providers: Models["providers"];
  connection: Connection | null;
}) {
  const first = providers.find((p) => p.serverKey || p.userKey);
  const [provider, setProvider] = useState(
    connection?.provider ?? first?.provider ?? "",
  );
  const chosen = providers.find((p) => p.provider === provider);
  const [model, setModel] = useState(
    connection?.model ?? first?.models[0]?.id ?? "",
  );
  const [key, setKey] = useState("");
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () =>
      send<{ connection: Connection }>(
        "/me/ai-connection",
        { provider, model, ...(key.trim() ? { key: key.trim() } : {}) },
        "PUT",
      ),
    gcTime: 0,
    onSuccess: (data) => {
      setKey("");
      client.setQueryData(connectionQuery.queryKey, data);
    },
    onError: (error) => {
      if (error instanceof HttpError && error.status === 409)
        void client.invalidateQueries(connectionQuery);
    },
  });
  const remove = useDisconnect();
  const error = save.error ?? remove.error;
  const same = connection?.provider === provider;
  const hint = same ? connection.keyHint : null;
  const ready = !!key.trim() || !!hint || !!chosen?.serverKey;
  const changed = !!key.trim() || !same || connection.model !== model;

  return (
    <form
      className="connection"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <h3>Provider</h3>
      <div className="providers">
        {providers.map((p) => (
          <ButtonBase
            key={p.provider}
            type="button"
            disabled={!p.serverKey && !p.userKey}
            aria-pressed={provider === p.provider}
            onClick={() => {
              setProvider(p.provider);
              setModel(p.models[0]?.id ?? "");
              setKey("");
              save.reset();
            }}
          >
            <span>
              {p.provider}
              <small>
                {p.serverKey
                  ? "Key found on server"
                  : p.userKey
                    ? "Your own API key"
                    : "Not available"}
              </small>
            </span>
            {provider === p.provider && <Check size={18} />}
          </ButtonBase>
        ))}
      </div>
      {chosen && (
        <>
          <h3 id="model-title">Model</h3>
          <Select
            size="small"
            fullWidth
            labelId="model-title"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            {chosen.models.map((m) => (
              <MenuItem key={m.id} value={m.id}>
                {m.name}
              </MenuItem>
            ))}
          </Select>
        </>
      )}
      {chosen?.userKey && (
        <>
          <h3>API key</h3>
          <TextField
            size="small"
            fullWidth
            type="password"
            label={hint ? "Replace key ending in " + hint : "Your API key"}
            // Browsers must not offer to save it as the account password.
            autoComplete="new-password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            helperText={
              chosen.serverKey && !hint
                ? "Optional. Leave empty to use the server key."
                : "Stored encrypted. Only the last four characters are shown again."
            }
          />
          <p>
            <a href={consoles[provider]} target="_blank" rel="noreferrer">
              Create a key at {provider}
            </a>
            . A separate key with a spending limit is safest.
          </p>
        </>
      )}
      <p>
        {provider || "The provider"} bills the key’s owner and receives your
        message, the open application and your resume names. PDFs and other
        applications stay here.
      </p>
      {error && <Alert severity="error">{error.message}</Alert>}
      <div className="row actions">
        {connection && (
          <Button
            color="error"
            loading={remove.isPending}
            disabled={save.isPending}
            onClick={() => remove.mutate()}
          >
            Disconnect
          </Button>
        )}
        <Button
          type="submit"
          variant="contained"
          disabled={!ready || !changed || remove.isPending}
          loading={save.isPending}
        >
          {connection ? "Save changes" : "Connect"}
        </Button>
      </div>
      {connection?.keyHint && (
        <p>
          Disconnect deletes the key here. Revoke it at {connection.provider}{" "}
          too if you no longer need it.
        </p>
      )}
    </form>
  );
}

function Account({ leave, account }: { leave: () => void; account: string }) {
  const billing = useQuery(billingQuery);
  const hint = "?account=" + encodeURIComponent(account);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const remove = useMutation({
    mutationFn: () => request("/me", { password }, undefined, "DELETE"),
    onSuccess: leave,
  });

  return (
    <>
      <div className="row actions">
        <Button color="error" onClick={() => setDeleting(true)}>
          Delete account
        </Button>
        <Button
          href={"/api/me/export.zip" + hint}
          download="roletrail.zip"
          variant="outlined"
        >
          Download ZIP with PDFs
        </Button>
        <Button href={"/api/me/export" + hint} download="roletrail.json">
          Export data
        </Button>
      </div>
      <Dialog
        open={deleting}
        fullWidth
        maxWidth="xs"
        onClose={() => setDeleting(false)}
        aria-labelledby="delete-title"
      >
        <DialogTitle id="delete-title">Delete account?</DialogTitle>
        <DialogContent>
          <p>
            This permanently removes your applications, interviews, PDFs and
            messages. Download the ZIP first if you need your PDFs. Links in a
            JSON export stop working after deletion. This cannot be undone.
          </p>
          {billing.data?.mode !== "off" && (
            <Alert severity="warning">
              Deleting your account does not cancel a Paddle subscription.
              Cancel it in the customer portal first.
            </Alert>
          )}
          <form
            id="delete"
            className="fields"
            onSubmit={(e) => {
              e.preventDefault();
              remove.mutate();
            }}
          >
            <TextField
              label="Password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </form>
          {remove.error && (
            <Alert severity="error">{remove.error.message}</Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setDeleting(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="delete"
            color="error"
            variant="contained"
            loading={remove.isPending}
          >
            Delete permanently
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function Settings({
  user,
  leave,
  updateTimeZone,
}: {
  user: User;
  leave: () => void;
  updateTimeZone: (zone: string) => Promise<void>;
}) {
  const models = useQuery(modelsQuery);
  const saved = useQuery(connectionQuery);
  const connection = saved.data?.connection;
  const unavailable =
    connection &&
    (connection.unavailable ||
      models.error ||
      (models.data &&
        !models.data.providers.some(
          (p) =>
            p.provider === connection.provider &&
            p.models.some((m) => m.id === connection.model),
        )));

  return (
    <div className="settings">
      <div className="row between heading">
        <h1>Settings</h1>
      </div>
      <article className="panel">
        <h2 className="row">
          <KeyRound size={19} />
          AI connection
        </h2>
        {models.error && (
          <Failure error={models.error} retry={models.refetch} />
        )}
        {saved.error ? (
          <Failure error={saved.error} retry={saved.refetch} />
        ) : unavailable && connection ? (
          <OfflineConnection connection={connection} />
        ) : models.error ? null : !models.data || !saved.data ? (
          <Loading />
        ) : models.data.providers.some((p) => p.serverKey || p.userKey) ? (
          <ConnectionForm
            key={JSON.stringify(saved.data.connection)}
            providers={models.data.providers}
            connection={saved.data.connection}
          />
        ) : (
          <p>
            The assistant is not set up on this server. Manual tracking works
            without it.
          </p>
        )}
      </article>
      <BillingPanel />
      <article className="panel">
        <h2>Account</h2>
        <p>{user.email}</p>
        <TimeZoneForm current={user.timeZone} onSaved={updateTimeZone} />
        <Account leave={leave} account={user.id} />
      </article>
    </div>
  );
}
