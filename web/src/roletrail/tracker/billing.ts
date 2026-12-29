import { queryOptions, useQuery } from "@tanstack/react-query";
import { read } from "../../shared/http";

export type Offer = { interval: "week" | "month" | "year"; cents: number };
type Subscription = {
  interval: Offer["interval"];
  status: string;
  writable: boolean;
  cancelling: boolean;
  until: string | null;
};
export type Billing =
  | { mode: "off" }
  | {
      mode: "sandbox";
      subscription: Subscription | null;
      limit: number;
      used: number;
    };

export const billingQuery = queryOptions({
  queryKey: ["billing"],
  queryFn: ({ signal }) => read<Billing>("/billing", signal),
  staleTime: 15000,
  refetchOnWindowFocus: "always",
});

export function useReadOnly() {
  const { data } = useQuery({ ...billingQuery, enabled: false });

  return data?.mode === "sandbox" && !data.subscription?.writable;
}
