# Events and Goals

Use one route tracker. Navigate from one order to another and back. Check
one page change per navigation and the same approved pattern for both IDs.
Retire obsolete codes in the catalog even if the UI no longer shows them.

For checkout, record `checkout_started` on entry, `payment_submitted` once
per attempt and `order_placed` after a confirmed reply. Give a decline its
own event. Do not count the same reply in a hook and the agent rules.

Consent for page speed alone does not cover business events. For delayed
replies, count the confirmed transition once. A browser flag cannot prevent
duplicates across reloads or devices. Reconcile with the authoritative
operation record and keep operation IDs out of telemetry.

In **Goals** choose 2–5 ordered events and **Save goal**. Require **Visits**.
All steps must fit one visit and the chosen window. A 45-minute window is
valid in the tested editor. The default 30 minutes is adjustable from 1 to
1,440. A longer window cannot join separate visits. For a renewal a month
later compare separate counts and disclose that they do not prove conversion.

Check one successful journey and one abandonment with synthetic visitors.
Compare eligible starts and completions in the same period. Verify that
consent, sampling, missing events or a release change did not alter coverage.
