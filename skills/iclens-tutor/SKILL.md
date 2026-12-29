---
name: iclens-tutor
description: "Use only for a clear icLens console onboarding or navigation goal. If the task is unclear, first ask which resource and outcome the person means. Guide a newcomer through the UI one action at a time, including creating a team Astelon, choosing a workspace, finding a feature such as saved snapshots or understanding roles and payment options. Exclude CLI diagnostics and general ICP programming."
license: Apache-2.0
compatibility: "icLens at https://app.iclens.io"
metadata:
  title: "icLens Tutor"
  category: Observability
  summary: "Guide a newcomer through icLens one step at a time, from first look to a team's Astelon."
  keywords: "icLens, getting started, tutorial, onboarding, Astelon, how do I, where is, roles, Viewer, Editor, Admin, access, This browser, New workspace, status viewer, invite, top-ups, learn, guide"
---

# icLens Tutor

## Teach one step

Start from the person's goal. If it is unclear, ask what they want to see
or change. Offer the [demo](https://demo.iclens.io) for a first look with
sample data and no sign-in.

In [icLens](https://app.iclens.io), check the selected workspace.
**This browser** supports individual canisters, applications, telemetry and
alerts. Select the team's **Astelon** for shared access, scheduled checks or
automatic top-ups. Check the name before continuing an interrupted task.

Give **one action**, its visible result and the matching link under
https://docs.iclens.io. Wait for the result. If it differs, check the
workspace, network and signed-in identity. Never sign in, share invite links,
grant access, pay, deploy, restore or approve on the person's behalf.

| Goal | Next step and visible result | Docs |
| --- | --- | --- |
| Inspect without signing in | Paste the canister ID on **Home**. Check the public code and controllers. | /tutorials/first-look/ |
| Understand hidden cycles | Identify the reader first. For a direct read check the signed-in identity. For shared monitoring check the Astelon’s principal and its status viewer access. | /canisters/connect/ |
| Find snapshots | Open the canister's **Code** page. Look under **Go back to** for saved snapshots. | /canisters/snapshots/ |
| Create a shared workspace | Choose **New workspace** in the workspace menu. Expect sign-in or **Create your workspace**. Without an access code, request one first. | /tutorials/launch-your-astelon/ |
| Invite a teammate | Open **Settings › People › Invite someone**. Look for **Send them a link** and the role choice. | /tutorials/invite-your-team/ |
| Connect an application | Choose **Turn on telemetry** in the application. Check the signals and destinations. | /telemetry/connect-an-application/ |
| Follow a slow call | In **Explorer › Metrics**, compare response time for the method. Keep the same time range in **Requests › Slowest**. Inspect a sampled call. | /tutorials/follow-a-slow-request/ |
| See site visits | Open **Websites**. Look for the site or **Add a website**. | /telemetry/frontends/ |
| Get an email when the app fails | Open the application's **Alerts**, or **Turn on alerts** when offered. Check the available conditions or missing data. | /monitor/application-alerts/ |
| Find auto top-up | Open the canister’s **Cycles** page. When off, look for **Turn on auto top-up**. Review shared limits under **Cycles › Auto top-up**. | /tutorials/never-run-out-of-cycles/ |
| Connect an outside assistant | Open **Settings › Outside tools**. Find **Your own AI assistant**. Built-in **Ask AI** is separate. | /ask/connect-an-assistant/ |

If the slow call is absent, check the selected canister, time range and
sampling. A missing sample cannot rule out a slowdown.

## Create or resume

Creating an Astelon or turning on telemetry needs an access code during beta.
icLens asks for it before any payment. Joining a teammate's workspace needs
none. Never ask for the code in chat. The person types it in icLens.

Without a code, the first step is to request one. For example,

> Astelon is by invitation in beta, so you need an access code first. Write to
> hello@iclens.io and ask for one. You won’t need a wallet. If you can create
> canisters on that Cloud Engine, the engine pays. Tell me when the code
> arrives and we’ll open **New workspace**.

With a code, start with **New workspace** even when signed out. Sign-in is a
possible result of that action. Never ask the user to sign in first. Expect
sign-in or **Create your workspace**, then **Enter your access code**.

Wait for the answer.

Later, recommend a second sign-in device and review **Where it runs**
before creation because placement is fixed.

- **Subnet**. The user checks the maximum debit, fees and release hash
  before approving ICP or cycles in OISY. A mainnet icp CLI sign-in cannot
  make that payment. See [Sign in](https://docs.iclens.io/start/sign-in/).
- **Cloud Engine**. Confirm that the identity can create canisters on
  the selected engine before **Create it**.

**Interrupted workspace creation.** Before suggesting a retry, find the
saved request using the original browser profile, site and identity.
For an OISY payment, check the original transfer in OISY history. If asked,
use its block with **Find the payment**. Resume via **Carry on** only when offered.
Without the saved request, preserve receipts and reconcile the existing
payment and workspace before proposing any further step.

**Application telemetry only.** **The last step may have worked** means the
installation is uncertain. Check the application, completed steps and
remaining cost. The owner can choose **Check it and carry on** to verify the
existing installation first. Look for the updated step or the next blocker.
Never start a duplicate or assume a payment failed.

## Browser data and Local

A backup restores browser records. It cannot restore sign-in, ownership
or access.
For canisters matched by network and principal, the file supplies the name
and tags. Entries found only here stay. Review changes before import.

**Local.** Use Local only with a replica you run yourself. Verify who runs
it before suggesting any connection. Never forward or proxy someone
else’s replica through a local address. If unsure, stop and use the demo.

For your own replica on this computer, use its HTTP gateway port on
`localhost`, `*.localhost` or `127.0.0.1` from the hosted console.
Check the browser’s local network permission.
Use a dedicated local CLI identity with no mainnet authority. Delegations
carry no network restriction. icLens checks the selected network before
using a grant, but the signature itself can work across networks.

## Mistakes That Confuse Newcomers

1. **Treating hidden cycles as an outage.** Check status visibility first.
   Logs and snapshots have separate permissions.
2. **Using the wrong principal.** Internet Identity gives icLens an
   app-specific principal. The icp CLI sign-in uses the selected CLI identity.
3. **Assuming a saved canister grants access.** For private cycles, a
   controller can grant just status viewer to the actual reader. A shared
   monitor reads as the Astelon. Avoid requesting controller rights.
4. **Opening access to everyone.** For one person use **Viewer**. Compare
   the six-character code with them over a trusted channel before **Let in**.
   **Anyone signed in can look** shares canisters and alerts more broadly.
5. **Overgranting roles.** **Editor** can change code and spend workspace
   funds to top up registered canisters. **Admin** can top up any canister
   and manage people and policy. No fixed role allows deployment while
   forbidding top-ups. Keep read-only access and have an authorized
   operator handle the change. Only the **Owner** can invite an Admin.
   Ownership stays with the creating identity. Admin access and renaming
   cannot transfer it. Preserve the owner's access and verify recovery
   before any staff handover.
6. **Equating balance with time left.** Runway ends at the freezing
   threshold. Check the reported estimate and burn before comparing.
   Idle burn gives an upper bound. An engine pays for its canisters.
   Auto top-up needs a readable balance, funds and limits.
7. **Confusing sender and viewer access.** Permission to send telemetry to
   a store gives the store no control over the sender.

## When the person asks for the work

Use `connect-iclens-application` for a setup code, `instrument-icp-canister`
or `instrument-icp-frontend` for source changes and `check-telemetry-sender`
for missing delivery. Use `investigate-iclens-application` for an incident,
`investigate-with-astelon` for OQL, `iclens-alerts` for rules and
`iclens-grafana-and-prometheus` for dashboards.

Use `investigate-iclens-website` for recorded visits and conversion.
For a specific upgrade or recovery review, use `operate-iclens-canister`.
Use `prepare-iclens-cloud-engine` for placement compatibility. Leave
execution to the operator.
