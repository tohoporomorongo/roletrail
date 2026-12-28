import { Button, ButtonBase, MenuItem, Select } from "@mui/material";
import { Check, KeyRound, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { models, type Provider, type Connection } from "./data";

export default function Settings({
  connection,
  save,
}: {
  connection: Connection | null;
  save: (next: Connection | null) => void;
}) {
  const [provider, setProvider] = useState<Provider>(
    connection?.provider ?? "OpenAI",
  );
  const [model, setModel] = useState(connection?.model ?? models[provider][0]);
  const [sample, setSample] = useState(connection?.sample ?? "");
  const [notice, setNotice] = useState("");

  function pick(name: Provider, previous = connection) {
    const current = previous?.provider === name ? previous : null;

    setProvider(name);
    setModel(current?.model ?? models[name][0]);
    setSample(current?.sample ?? "");
    setNotice("");
  }

  return (
    <div className="settings">
      <article className="panel">
        <h2 className="row">
          <KeyRound size={19} />
          AI connection
        </h2>
        <p>
          Your provider bills AI usage separately from your Roletrail
          subscription.
        </p>
        <h3>Provider</h3>
        <div className="providers">
          {(Object.keys(models) as Provider[]).map((p) => (
            <ButtonBase
              key={p}
              aria-pressed={provider === p}
              onClick={() => pick(p)}
            >
              <span>
                {p}
                <small>{p === "OpenAI" ? "GPT" : "Claude"}</small>
              </span>
              {provider === p && <Check size={18} />}
            </ButtonBase>
          ))}
        </div>
        <h3 id="model-title">Model</h3>
        <Select
          size="small"
          fullWidth
          labelId="model-title"
          value={model}
          onChange={(e) => {
            setModel(e.target.value);
            setNotice("");
          }}
        >
          {models[provider].map((m) => (
            <MenuItem key={m} value={m}>
              {m}
            </MenuItem>
          ))}
        </Select>
        <p>Reasoning effort · Medium</p>
        <h3>API key</h3>
        <div className="row between credential">
          {sample ? "•••• •••• " + sample : "No key connected"}
          <Button
            onClick={() => {
              setSample(
                (provider === "OpenAI" ? "GP" : "CL") +
                  (sample.endsWith("01") ? "02" : "01"),
              );
              setNotice("Save to apply the demo key.");
            }}
          >
            {sample ? "Replace demo key" : "Use demo key"}
          </Button>
        </div>
        <p>
          Demo only. Real keys are disabled and no data is sent to providers.
        </p>
        <div className="row actions">
          {connection && (
            <Button
              color="error"
              onClick={() => {
                save(null);
                pick("OpenAI", null);
                setNotice("Demo key removed.");
              }}
            >
              Disconnect
            </Button>
          )}
          <Button
            color="inherit"
            onClick={() => pick(connection?.provider ?? "OpenAI")}
          >
            Cancel
          </Button>
          <Button
            disabled={!sample}
            variant="contained"
            onClick={() => {
              save({ provider, model, sample });
              setNotice("Demo connection saved for this tab.");
            }}
          >
            Save changes
          </Button>
        </div>
        <div role="status">{notice}</div>
      </article>
      <article className="panel">
        <h2 className="row">
          <ShieldCheck size={20} />
          Active connection
        </h2>
        <p>
          {connection
            ? connection.provider + " · " + connection.model + " · Medium"
            : "No AI connection"}
        </p>
        <p>
          Changing providers clears this demo chat. Your applications stay in
          place.
        </p>
      </article>
    </div>
  );
}
