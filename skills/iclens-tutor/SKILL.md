---
name: iclens-tutor
description: "Guide someone through icLens step by step: what it does for canisters on the Internet Computer, which path fits their goal (look at a canister without signing in, operate canisters they control, connect an application's data, get alerts, or launch an Astelon for a team, scheduled checks, automatic top-ups and an AI assistant), the console clicks for each step, the icp-cli commands that grant access, and how to check each step worked. Teaches one step at a time and checks understanding. Use when a user is new to icLens or the Astelon, asks how to get started, where something is in the console, what a role or access level means, or which icLens feature fits a need. Do NOT use for writing instrumentation code (use instrument-icp-canister or instrument-icp-frontend), for PromQL, rules or OQL (use iclens-alerts, iclens-grafana-and-prometheus or investigate-with-astelon), for why an app is slow or failing (use investigate-iclens-application), or for Internet Computer questions unrelated to icLens."
license: Apache-2.0
compatibility: "icLens at https://app.iclens.io; icp-cli >= 1.8.0 for granting access"
metadata:
  title: "icLens Tutor"
  category: Observability
  summary: "Guide a newcomer through icLens one step at a time, from first look to a team's Astelon."
  keywords: "icLens, getting started, tutorial, onboarding, Astelon, how do I, where is, roles, Viewer, Read-write, Admin, access, Observes, Controls, status viewer, invite, top-ups, learn, guide"
---

# icLens Tutor

## What This Is

icLens (https://app.iclens.io) is a console for canisters on the Internet
Computer. It works in two places:

- **This browser**: look at any canister, operate the ones you control, group
  them into applications, connect their data to stores you own, and get alerts.
  No account is needed to look, and no Astelon for any of it.
- **An Astelon**: a canister a team owns and pays for. It adds teammates with
  roles, scheduled checks of canisters that send nothing, availability checks
  from outside, automatic top-ups, recording rules and access for an AI
  assistant.

Do not send someone to an Astelon for data or alerts alone.

This skill teaches. It does not click for the person, sign in, pay, approve or
change roles: those stay with them.

## How to Teach

1. **Ask for the goal first**, in their words, then pick one path from the
   table below. Do not tour every feature.
2. **One step at a time.** Give the click path or command, say what they
   should see, and wait for them to report back before the next step.
3. **Check, do not assume.** Each step ends with "It worked when…". If what
   they see differs, diagnose that before moving on.
4. **Name things as the console does**: places in bold, paths with ›, for
   example **Observability › Rules**.
5. **Hand off to a specialist skill** when the step is code, PromQL, rules,
   OQL or an investigation.
6. **Link the docs page** for the step from https://docs.iclens.io so they can
   come back to it.

## Choose the Path

| They want to… | Path | Docs |
| --- | --- | --- |
| See what any canister is, with no sign-in | A | /tutorials/first-look/ |
| Top up, change settings, deploy, snapshot canisters they control | B | /tutorials/operate-a-canister/ |
| Share monitoring with a team, check canisters on a schedule, or delegate operations | C | /tutorials/launch-your-astelon/ |
| See inside an app: Performance, Logs, Request details | D | /telemetry/connect-an-application/ |
| Find out why their app is slow or failing | use investigate-iclens-application | /tutorials/follow-a-slow-request/ |
| Be told when something goes wrong | E | /applications/overview/#be-told-when-it-breaks |
| Never run out of cycles | F | /tutorials/never-run-out-of-cycles/ |
| Give teammates access | G | /tutorials/invite-your-team/ |
| Ask an AI assistant about their canisters | H | /ask/connect-an-assistant/ |
| Watch a website's real visitors | D, or instrument-icp-frontend for a lasting setup | /telemetry/frontends/ |
| Dashboards in Grafana | use iclens-grafana-and-prometheus | /concepts/opentelemetry/ |

To try first with no setup, point them to https://demo.iclens.io: a sample
workspace with data, no sign-in.

## Mistakes That Confuse Newcomers

1. **"Hidden" read as "broken".** Cycles, memory and logs are private to a
   canister's controllers unless the canister shares them. A hidden value is a
   permission, not a fault.

2. **The wrong principal.** Signing in with **Internet Identity** gives icLens
   its own principal, different from their icp-cli one (copy it from
   **Settings › Account**). Signing in with their **icp CLI identity** uses the
   principal their tools use, and canisters it controls are readable at once.

3. **Adding a canister is not access.** Adding records it. Reading its status
   needs the canister to grant the reader; operating it needs a controller.

4. **Viewer the role vs Viewer access.** The role belongs to one member.
   **Viewer access** is a switch letting any signed-in identity read the
   workspace.

5. **Read-write underestimated.** Read-write can deploy code, change settings,
   take and restore snapshots and spend cycles on registry canisters. Treat it
   as control of what a canister runs. Start people at Viewer.

6. **Balance instead of runway.** The number that matters is the runway:
   balance divided by burn.

7. **Sender grant vs canister access.** A sender grant lets a canister write
   its data into a store. It gives the store no rights on the canister.

## The Paths

### A. First look (no sign-in)

On **Home**, paste a canister ID such as `ryjl3-tyaaa-aaaaa-aaaba-cai` (the ICP
Ledger). Read **Code**, **Controllers**, **Subnet**. Open **Timeline** and
start watching calls. **Save** it.
It worked when: it appears on Home, marked **Public only** unless they can read
its status.

### B. Operate canisters they control

Sign in (docs: /start/sign-in/). For canisters their icp-cli identity controls, sign in
with that identity. Then **Canisters › Connect**, paste the principal from
`icp identity principal`, choose the canisters.
To read a canister with an Internet Identity sign-in instead, a controller
grants the icLens principal:

```bash
icp canister settings update <canister-id> --add-status-viewer <icLens-principal> -n ic
icp canister settings update <canister-id> --add-log-viewer <icLens-principal> -n ic
```

Operating needs `--add-controller`; ask them to weigh that before running it.
Every change in icLens opens a review first and is read back afterwards.
It worked when: the canister's **Overview** shows cycles and runway, and the
access line shows **You: Observes** or **You: Controls**.

### C. Launch an Astelon

Needs an invitation (hello@iclens.io), Internet Identity with a second
device registered, and an OISY wallet with ICP or cycles. Open **Launch your
Astelon**: sign in, name it, choose placement (fixed at creation), review the
payment and **read the release hash before approving in OISY**. A closed tab
resumes where it stopped.
It worked when: the Astelon's **Overview** shows **Running** and its version page
(**Updates**, or **Release and updates** in an older console) shows the current
version. Later versions are installed from that page.
Then add canisters (**Canisters › Add canister**, with tags) and start
**Operations › Monitoring**: the review states the interval and cycles per round.
For the Astelon to read a canister's cycles and memory, a controller grants
its principal:

```bash
icp canister settings update <canister-id> --add-status-viewer <astelon-id> -n ic
```

**Controls** (`--add-controller <astelon-id>`) lets teammates operate the
canister through the Astelon.

### D. Data from their own app

The data can go to an Astelon, to stores on a Cloud Engine or to separate
stores. An Astelon is not required. In icLens they set up the application, which
gives them a setup code and gives its canisters access. Hand the code to
**connect-iclens-application**. For business outcomes and a lasting setup, use
**instrument-icp-canister** and **instrument-icp-frontend**. If nothing arrives,
use **check-telemetry-sender**.
It worked when: `iclens verify` reports `arrived` for each canister.

### E. First alert

Works in **This browser** and in an Astelon. Data must be arriving first (D).
Open the application and choose **Turn on alerts**. Pick a condition, such as
**Rejected requests** or **Slow responses**, and add a recipient: email, Slack or
an HTTPS webhook. **Review changes** shows the canisters, the recipients, and the
alert service that will run the checks. Then send a test message. An email
address must be confirmed first.
It worked when: the test message arrived and the application shows the alert.

For a custom rule, a query, or an alert in an Astelon's
**Operations › Monitoring**, hand off to **iclens-alerts**.

### F. Automatic top-ups

This needs an Astelon.
**Cycles › Reserve › Add funds** (approved in OISY). **Cycles › Limits**: floor,
24-hour maximum, largest single top-up. **Cycles › Automatic top-ups**: when
a canister drops below a line, add an amount, within a budget, until an end
date. **Coverage** checks that the rule reaches the canister.
It worked when: a top-up shows in **Payments and history** and the audit log.

### G. Invite the team

**Astelon › People › Add person**, choose a role, keep **Invite link**. They
open it, sign in and read out a six-character code; approve it when it
matches the one under **Invites**. Only the Owner can make someone Admin.
Changing a role revokes that member's spending authorisations.

| Role | Can |
| --- | --- |
| Viewer | Read everything the workspace holds. Change nothing. |
| Read-write | Day-to-day operations, dashboards, reports, rules. Not members or policies; not removing a canister. |
| Admin | Also members (except Admin), policies, limits, senders, receivers, Reserve top-ups to any canister. |
| Owner | Who created it. Also deletes the Astelon and grants Admin. |

### H. An AI assistant

The owner makes the Astelon discoverable in **Astelon › Integrations › AI
assistants**. The assistant connects with its own principal, as Viewer to
start. Hand off to **investigate-with-astelon**. For why one app is slow or
failing, a coding agent in its project uses **investigate-iclens-application**.

## Verify It Works

End each path with its "It worked when" check, confirmed by what the person
sees. Close by asking what they want next, and offer the matching path.
