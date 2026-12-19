# Paid pass recovery and migration 012

Review only. No production change is authorized.

## Customer experience

Sign into the purchasing account and open /pricing. If checkout was interrupted or the pass is missing, use **Check and restore access** with the payment ID from the original Razorpay receipt. Do not start another checkout. A failed verification leaves the ID on screen and disables purchase buttons until cleared. The ID is held in page memory. After navigation, re-enter it from the receipt. The dashboard opens on success.

POST verifies the original checkout signature and expected order and plan. PUT accepts a payment ID as a lookup reference only. Both paths require authentication and fetch the [payment](https://razorpay.com/docs/api/payments/fetch-with-id) and [order](https://razorpay.com/docs/api/orders/fetch-with-id) directly from Razorpay. Both check the merchant's app marker, purchasing account, exact plan and paise, paid order, full capture, zero refunded amount and INR. Neither creates an order, captures funds nor initiates a refund. The existing create-order route remains separate.

Pro costs INR 999 and Business INR 2,999. Each new grant lasts 720 hours. A Business upgrade replaces remaining Pro time. Usage counters carry forward. A matching active grant returns the original expiry. Expired grants stay expired. Different active entitlements, mismatched records, old payments and interrupted historical upgrades can require review. No automatic payment collection, credit, extension, refund, refund monitoring or dispute monitoring is provided.

## Cutover checklist

1. Confirm 005 and 009 schema and execute restrictions in approved isolated staging. Verify user_plans and billing_payments are protected by RLS, service_role has required table privileges and direct client writes remain disallowed. Confirm authenticated sessions, verified account IDs, Razorpay test-mode configuration and exact prices. Confirm provider order notes are merchant-controlled. Gate on production migration inventory, payment reconciliation and security review including rate limits on payment lookups.
2. Keep IPQC 010 separate until explicitly reviewed. Back up both tables under restricted access. Pause checkout and drain old billing writers before applying 012 once. Treat the change as a single transaction. Existing directly matched grants inherit their recorded expiry. Uncertain legacy history stays unresolved. A singleton timestamp separates pre-cutover payments from new payments. Ensure clocks agree. A payment created near cutover can need review.
3. Confirm service-only RPC permissions and PostgREST schema visibility. Keep checkout disabled until matching code is installed, integration tests with isolated test-mode credentials pass, and concurrent verification on separate database connections is verified. Compare grants and receipts before reopening. Coordinate price changes with both the SQL checks and TypeScript plan definitions. Historical prices need explicit reconciliation.
4. Rollback before commit uses the transaction rollback. After commit, freeze new checkout and verification, preserve the receipt ledger, cutover timestamp and applied expiries, and roll forward to compatible code. Keep reads available. Do not reinstate a split payment and plan writer or restore an older ledger over later grants.

## Restricted operator procedure

Verify the requester and obtain the payment ID through an approved support channel. Never request secrets, signatures, PINs or card details. Use authorized read-only provider evidence and existing service records to reconcile the exact tuple. Check for duplicate orders, previous grants including superseded passes, refunds and disputes. Compare billing_payments and user_plans by owner and both payment references. Document the decision, reviewer and time in the restricted case record.

* For a missing post-cutover receipt, retry through the customer's pricing form. A prior transaction may have rolled back. A lost response after commit will return the same pass.
* For an existing grant, confirm expiry and later changes. Never clear an expiry or grant another pass for the same payment.
* For uncertain legacy history, mismatches, refunds, conflicts or multiple purchases, hold and investigate. A failed recovery for an older, otherwise valid payment can create a pending receipt. Only after independently establishing that the exact captured purchase never received a grant and remains eligible, an authorized operator may approve that one pending row. Use a reviewed parameterized transaction. Bind payment, order, owner, plan and amount from verified evidence. Require exactly one returned row or roll back.

```sql
update public.billing_payments
set recovery_approved = true
where razorpay_payment_id = $1 and razorpay_order_id = $2
  and user_id = $3 and plan = $4 and amount_paise = $5
  and entitlement_expires_at is null and recovery_approved = false
returning razorpay_payment_id;
```

Approval itself grants nothing. Ask the customer to retry that ID. Provider evidence is fetched again. Confirm the matching plan, receipt expiry and consumed approval. Revoke an unused approval by setting the flag false on that specific unresolved row if facts change. Resolve conflicts before approval. Never ask for a second payment.

## Repeatable synthetic checks

Use Node 24, the project dependencies and isolated tooling outside this repository. In PowerShell with a fresh evidence directory:

```powershell
$evidence = 'E:\FastCC-evidence-24c1828'
npm.cmd install --prefix "$evidence\pg" @electric-sql/pglite@0.3.14 --ignore-scripts --no-audit --no-fund
npm.cmd install --prefix "$evidence\ui" playwright-core@1.56.1 --ignore-scripts --no-audit --no-fund
node scripts/eval-billing.mjs "$evidence\pg"
node scripts/eval-billing-ui.mjs "$evidence\ui"
```

The SQL suite uses in-memory PostgreSQL with minimal table fixtures from 005/009, actual 012 and the actual route handler. Provider and Supabase boundaries are mocked. It covers role restrictions, provider mismatches, unresolved receipts, trigger failure between writes, lost response after commit, repeated recovery, expiry and approved legacy recovery. Chrome mounts the real pricing component with mocked checkout, route responses and navigation. It verifies one checkout and a recovery request with the same ID. This does not establish full Next.js session behavior, live provider behavior, concurrent database isolation or production readiness.
