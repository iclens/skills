# Code and lifecycle

In **Code**, check **What is on it now › Module hash** for the current
module. **Every version** shows history. A history entry cannot establish
the current hash after a restore. Compare the running hash with the
trusted current build separately from the proposed release. Compare
the bytes submitted for installation. The icLens console
decodes gzip before deployment. For other tools verify which bytes were
sent before comparing hashes. A SHA-256 match establishes byte equality
only. Verify release provenance, interface, data compatibility and intended
effects independently.

| Console choice | Effect to review |
| --- | --- |
| **Put it on** | Install on a verified empty canister. Unknown module state is a blocker. |
| **Update it** | Upgrade existing code. Confirm the stable state layout, upgrade hooks, memory persistence and migration logic. |
| **Erase it and start again** | Reinstall and discard prior application data. Require a separate destructive decision and verified recovery evidence. |
| **Stop it** or **Start it** | Change availability while retaining code and data. Check intended lifecycle and callers. |
| **Remove its code** | Uninstall code and erase data while retaining the canister and its cycles. |
| **Delete it** | Remove the stopped canister and its snapshots permanently. Verify any external recovery copy, cycle disposition and destination separately. |

The first three choices belong to the deployment flow. Inspect **Settings**
for lifecycle actions. Check **Start-up values** against the exact release
and Candid types privately. Confirm **Take a snapshot first**, space and
cost before any risky change. Identify in-flight payments, users of the old
interface and how writes would be paused and reconciled during downtime.

Keep the same target, actor, mode, arguments and artifact across review and
recovery. A retained browser draft may require the same identity, file and
arguments again. After a lost reply, check the operation record, canister
version, current hash and application evidence. A same-hash upgrade can run
hooks twice if repeated. A hash match alone cannot prove it ran once.
