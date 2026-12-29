import { billingQuery } from "./billing";
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { expectAccount, HttpError } from "../../shared/http";
import { dropPrivateData, forget, userQuery, type User } from "./api";
import { VerifyEmail } from "./VerifyEmail";
import { SignIn } from "./SignIn";
import { Failure, Loading } from "./State";

const signedOut = (error: unknown) =>
  error instanceof HttpError && error.status === 401;

export function createClient(session?: QueryClient, owner?: string) {
  function expire(error: unknown) {
    const auth = session ?? client;

    if (session && session.getQueryData(userQuery.queryKey)?.id !== owner)
      return;

    if (error instanceof HttpError && error.status === 402)
      void client.invalidateQueries(billingQuery);

    if (signedOut(error)) auth.setQueryData(userQuery.queryKey, null);

    // Mail was switched on, or another tab changed the account.
    if (error instanceof HttpError && error.status === 403)
      void auth.invalidateQueries(userQuery);
  }

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: expire }),
    mutationCache: new MutationCache({ onError: expire }),
    defaultOptions: {
      queries: {
        retry: (count, error) =>
          count < 2 && !(error instanceof HttpError && error.status < 500),
      },
    },
  });

  return client;
}

const Workspace = lazy(() => import("./Workspace"));

// A session switch remounts this boundary, including all in-flight query and mutation caches.
function AccountBoundary({ user }: { user: User }) {
  const session = useQueryClient();
  const [privateClient] = useState(() => createClient(session, user.id));

  useLayoutEffect(() => {
    expectAccount(user.id);

    return () => {
      expectAccount(undefined);
      privateClient.clear();
    };
  }, [privateClient, user.id]);

  async function updateTimeZone(timeZone: string) {
    if (session.getQueryData(userQuery.queryKey)?.id !== user.id) return;

    session.setQueryData(userQuery.queryKey, { ...user, timeZone });
    await privateClient.invalidateQueries({ queryKey: ["applications"] });
  }

  function leave() {
    if (session.getQueryData(userQuery.queryKey)?.id === user.id)
      forget(session);
  }

  return (
    <QueryClientProvider client={privateClient}>
      <Suspense fallback={<Loading />}>
        <Workspace user={user} leave={leave} updateTimeZone={updateTimeZone} />
      </Suspense>
    </QueryClientProvider>
  );
}

function Session() {
  const { data, error, refetch } = useQuery(userQuery);
  const client = useQueryClient();

  useEffect(() => {
    if (data === null) dropPrivateData(client);
  }, [client, data]);

  if (data && !data.verified) return <VerifyEmail user={data} />;

  if (data) return <AccountBoundary key={data.id} user={data} />;

  if (data === null) return <SignIn />;

  return error ? <Failure error={error} retry={refetch} /> : <Loading />;
}

export function Tracker({ client }: { client: QueryClient }) {
  return (
    <QueryClientProvider client={client}>
      <Session />
    </QueryClientProvider>
  );
}
