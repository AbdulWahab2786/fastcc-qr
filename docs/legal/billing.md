# Checkout, refund and acceptance history | Review draft B1

## Proposed text before payment

Free includes up to 10 QR codes and one AI SOP trial. Choose Pro for INR 999 or Business for INR 2,999. Each is a one-time 30-day pass. Razorpay handles payment. No automatic renewal. Free limits apply when paid access expires. Upgrading to Business replaces any remaining Pro time. Existing usage counts carry forward. Confirm the account, plan, final amount and applicable tax details before paying.

**Payment taken but access missing?** Do not pay again. Sign into the original account, open Pricing and enter the original Razorpay payment ID under **Check and restore access**. Retain the order and payment references. If access remains pending, contact [verified billing channel] with your account email and reference. Never share your PIN, one-time password, card details or payment signature.

**Refunds.** The current published policy describes activated passes as generally non-refundable and asks for duplicate debits or captured payments without activation to be reported within seven days. Report promptly. We will check the original payment and access history. Where appropriate we will restore the original entitlement or arrange the applicable refund, with duplicate charges reconciled separately. Mandatory rights and commitments made at purchase remain applicable. Refund timing can depend on the payment provider and bank.

## Reconciliation before approval

- Code evidence at 24c1828 in src/lib/billing/constants.ts defines price, 30-day duration and tier limits. Free PDF limit is five logs. CSV, bulk print and integrations are paid features. Confirm actual enforcement through checkout and expiry. Do not promise unlimited access, a permanent link or a second period merely for retrying.
- [FOUNDER TO CONFIRM] Verify tax treatment, merchant descriptor, invoices, support channel, resolution capacity and the existing seven-day eligibility wording, 48-hour review and 5–7 business day bank estimate in src/app/refund-policy/page.tsx. No new timing guarantee. Match the checkout, Terms and policy before release. Preserve prior commitments.
- [ENGINEERING BLOCKER] Demonstrate verified capture, entitlement write, recovery on the same account and payment, blocked repeats, a durable support trail and manual review of refunds, partial refunds, disputes, overlapping plans and unknown outcomes. Never instruct a customer to pay again to resolve pending activation. A payment callback is insufficient evidence of service.
- [COUNSEL REVIEW] Confirm consumer applicability, mandatory remedies, cancellation, unfair terms, taxation, jurisdiction and legacy customer treatment. Do not infer GST registration.

## Proposed acceptance flow

At sign-up and checkout display versioned links to Terms, Privacy Notice and refund terms, in a readable language, with a downloadable copy. Replace the passive text in LoginForm and PricingClient with an unticked agreement control for the authorised buyer. Suggested text “I am authorised to agree to the Terms and refund policy for this organisation. I have received the Privacy Notice.” Keep optional analytics, optional processing permissions, worker notice delivery and any separate worker consent independent. No preselection or receipt of marketing as a condition. Offer decline, back and review paths before launching payment.

[ENGINEERING BLOCKER] Archive immutable document snapshots with version, digest, effective date, language and accessible URL. At the server record authenticated actor, organisation, authority confirmation, event type, document versions and digests, server UTC time, surface, order reference where applicable, and unique event ID. Bind purchases to the displayed offer and prevent stale or missing acceptance creating a new order. Repeat submissions must be idempotent. Never block recovery of a captured payment on a new version. Provide receipts, restricted audit export, retention and correction by appended events. Exclude secrets and raw telemetry. Record withdrawal separately and propagate to vendors. Do not fabricate history for earlier sign-ins or derive it from browser preferences. Test changed terms, refusal, concurrent tabs, provider failure, repeat purchase, account deletion and justified retention.

[COUNSEL REVIEW] Specify evidence retention, version changes requiring fresh acceptance, advance notice, acceptance for OAuth paths, authority checks and privacy grounds independent of contract assent.
