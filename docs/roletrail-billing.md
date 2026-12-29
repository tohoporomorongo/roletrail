# Roletrail billing sandbox

Billing is off by default. Only the API knows the Paddle API key and signing secret. This implementation has no live payment endpoint. Tests use a simulated provider and a local PostgreSQL database.

## Provider choice

Paddle is the first sandbox candidate. Georgia is absent from its [unsupported supplier list](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle). Its [recurring prices](https://developer.paddle.com/api-reference/prices/create-price) support all three intervals. Confirm merchant verification and actual payouts for the Georgian business before committing to a provider. [Lemon Squeezy](https://docs.lemonsqueezy.com/help/getting-started/supported-countries) is an alternative pending payout eligibility checks. No merchant has been enrolled.

## Configure a dedicated test environment

1. Apply the schema with `npm run db:seed`. Use separate test accounts and a dedicated [Paddle sandbox](https://developer.paddle.com/build/tools/sandbox). Enabling billing makes all Roletrail accounts without a subscription read-only. Use ROLETRAIL_ONLY=true to omit the original Career Assistant in dedicated environments. Its catalog, shared resume and AI proxy are separate public routes with no subscription checks.
2. Configure three active USD prices for one product with frequency 1, fixed amounts, no trials, discounts or regional price overrides. Set `PADDLE_WEEK`, `PADDLE_MONTH` and `PADDLE_YEAR` to the respective price IDs. Roletrail checks the interval and price before creating a transaction. Test checkout displays final taxes and renewal terms.
3. Set `PADDLE_API_KEY` with price read, transaction read/write and subscription read access, the public `PADDLE_CLIENT_TOKEN` starting with test_, and `PADDLE_PORTAL_URL` to the sandbox's generic customer portal sign-in page. Never put a customer-specific token in this URL. Paddle verifies access via the checkout email.
4. Configure the [default payment link](https://developer.paddle.com/build/transactions/default-payment-link) at `/api/billing/pay` on the API host serving the compiled UI. The isolated page loads Paddle.js only during checkout. A browser redirect never grants access.
5. Send subscription.created, updated, activated, past_due, paused, resumed and canceled events to `POST /api/billing/webhook`. Forward only that route to the API from an HTTPS test endpoint. Set `PADDLE_WEBHOOK_SECRET` from the notification destination. Preserve raw bytes and Paddle-Signature. Keep the clock synchronized for [signature verification](https://developer.paddle.com/webhooks/signature-verification).
6. Set `BILLING_MODE=sandbox` on the API, restart, and use Settings. Leave billing off in the development database and CI. Never add live keys. The local kind manifests do not pass sandbox settings.

## Verification

Run `TEST_POSTGRES=1 TEST_REDIS=1 npm test`. For provider acceptance, use separate accounts and test cards for each interval. Confirm price and renewal terms, portal sign-in, cancellation at period end, payment failure, recovery and replay of a notification. No real sandbox transaction has been run yet.

- GET /api/billing returns the current user's entitlement and UTC daily message usage. GET /api/billing/prices returns current offers. POST /api/billing/checkout accepts interval and cents. POST /api/billing/portal returns the dashboard-configured login link.
- POST /api/billing/refresh reconciles the latest checkout on demand. The API reads the [transaction](https://developer.paddle.com/api-reference/transactions/get-transaction) and [subscription](https://developer.paddle.com/api-reference/subscriptions/get-subscription) using IDs it stored itself or received from Paddle. The browser cannot supply a subscription ID.
- A signed subscription.created must reference a [transaction](https://developer.paddle.com/webhooks/subscriptions/subscription-created) created for this account. Provider timestamps order updates. Repeated event IDs do nothing. An update arriving before creation requests redelivery.
- Active subscriptions grant writes until the current period ends. Scheduled cancellation preserves the paid period. Past due, paused, canceled and expired accounts can read, export, disconnect AI or delete the account. Recovery requires a newer signed update.
- The sandbox allowance is 100 assistant messages per UTC day. In-flight requests reserve slots. Retries of the same request reuse a slot. Failed requests release it. Model usage is still billed by the user's provider.

## Background reconciliation

Only sandbox mode starts the Nest worker. Each replica checks up to five due transactions per minute. PostgreSQL leases each checkout with SKIP LOCKED. No SQL transaction remains open during the provider lookup. A failed request or process exit leaves the record eligible after five minutes. Success schedules the next check in six hours for subscriptions or thirty minutes for unmatched checkouts. Unmatched checkouts are polled for one day. Canceled subscriptions stop polling. Signed notifications and manual refresh still work. A newly created checkout first becomes eligible after ten minutes.

## Before live payments

Verify real Paddle payloads and tax display. Monitor reconciliation lag, resolve abandoned or conflicting checkouts, handle refunds and chargebacks, and coordinate cancellation with account deletion. Deleting a local account does not cancel external subscriptions. Review privacy and retention requirements. Isolate the legacy routes before public deployment.
