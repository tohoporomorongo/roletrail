import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, LinearProgress } from "@mui/material";
import { CreditCard } from "lucide-react";
import { read, send } from "../../shared/http";
import { billingQuery, type Billing, type Offer } from "./billing";
import { Failure, Loading } from "./State";

const labels = { week: "Weekly", month: "Monthly", year: "Yearly" };

export function BillingPanel() {
  const client = useQueryClient();
  const refresh = useMutation({
    mutationFn: () => send<Billing>("/billing/refresh", {}),
    onSuccess: (data) => client.setQueryData(billingQuery.queryKey, data),
  });
  const status = useQuery(billingQuery);
  const plan = status.data?.mode === "sandbox" ? status.data : null;
  const current = plan?.subscription;
  const choose = !!plan && (!current || current.status === "canceled");
  const prices = useQuery({
    queryKey: ["billing", "prices"],
    enabled: choose,
    queryFn: ({ signal }) => read<Offer[]>("/billing/prices", signal),
  });
  const proceed = useMutation({
    mutationFn: (offer: Offer | null) =>
      send<{ url: string }>(
        offer ? "/billing/checkout" : "/billing/portal",
        offer ?? {},
      ),
    onSuccess: ({ url }) => window.location.assign(url),
  });

  if (status.error)
    return <Failure error={status.error} retry={status.refetch} />;

  if (!plan) return null;

  return (
    <article className="panel billing">
      <div className="row between">
        <h2 className="row">
          <CreditCard size={19} />
          Subscription
        </h2>
        <small>Sandbox · Test payments only</small>
      </div>
      {current && (
        <>
          <h3>
            {labels[current.interval]} · {current.status.replaceAll("_", " ")}
          </h3>
          <p>
            {current.writable && current.until
              ? (current.cancelling ? "Ends " : "Renews ") +
                new Date(current.until).toLocaleString()
              : "Read-only access. Your records and export remain available."}
          </p>
        </>
      )}
      {choose && (
        <>
          <p>
            All plans include application tracking, resumes and analytics. AI
            usage is billed separately by your model provider.
          </p>
          {prices.error ? (
            <Failure error={prices.error} retry={prices.refetch} />
          ) : !prices.data ? (
            <Loading />
          ) : (
            <div className="intervals">
              {prices.data.map((offer) => (
                <Button
                  key={offer.interval}
                  variant="outlined"
                  disabled={proceed.isPending}
                  onClick={() => proceed.mutate(offer)}
                >
                  <span>
                    {labels[offer.interval]}
                    <strong>${(offer.cents / 100).toFixed(2)}</strong>USD /{" "}
                    {offer.interval}
                  </span>
                </Button>
              ))}
            </div>
          )}
          <p>
            Review taxes and renewal dates in Paddle before confirming. Plans
            renew automatically. Cancel in the portal to stop the next renewal.
          </p>
        </>
      )}
      <p>
        Assistant messages today · {plan.used} / {plan.limit} · Resets at 00:00
        UTC
      </p>
      <LinearProgress
        aria-label="Assistant usage"
        variant="determinate"
        value={Math.min(100, (plan.used * 100) / plan.limit)}
      />
      <div className="row actions">
        <Button onClick={() => refresh.mutate()} loading={refresh.isPending}>
          Refresh status
        </Button>
        {current && (
          <Button
            variant="contained"
            onClick={() => proceed.mutate(null)}
            disabled={proceed.isPending}
          >
            Manage in Paddle
          </Button>
        )}
      </div>
      {refresh.error && <Alert severity="error">{refresh.error.message}</Alert>}
      {proceed.error && <Alert severity="error">{proceed.error.message}</Alert>}
    </article>
  );
}
