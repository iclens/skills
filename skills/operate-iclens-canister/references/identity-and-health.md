# Identity and health

Open the exact canister in the intended environment. Public inspection
needs no sign-in. Use visible code, controller and subnet information.
Private cycles, memory, logs or snapshots can be hidden. Distinguish an
explicit access denial from an unavailable read or an observed zero.

| Context | Evidence required for a proposed change |
| --- | --- |
| **This browser** | The actual signed-in principal controls the target. An Internet Identity principal for icLens can differ from the CLI identity. |
| **Astelon** | That Astelon controls the target, the requester has the appropriate current role and the installed workspace permits the operation. |
| **You** inside a workspace | The option is available for this action and the selected person controls the target. Recheck workspace restrictions. |

The following roles apply to workspace actions. In **This browser**, check
direct authority instead. **Viewer** can read permitted workspace records. Live management reads and
changes have their own permissions. **Editor** can normally deploy, take
and restore snapshots or start and stop a controlled canister. Editors
can also spend workspace funds to top up registered canisters. If spending
is forbidden, no operator role fits. Keep the existing access limits and
refer the operation to an authorized person. **Admin** or Owner is
required for controller changes, code removal, deletion and reading
snapshot contents. Managed reinstall also requires snapshot
verification. A sender grant or observed status confers no control.

## Triage

- Compare **Overview**, recent **Timeline** changes, module version and
  permitted logs over the same period. Distinguish running, stopping and
  stopped. A stopped canister rejects calls. Look for an intended maintenance
  stop or unfinished job before recommending any action.
- Check used memory against the applicable limit and include snapshot storage.
  On ordinary subnets compare balance and burn history in **Cycles** with
  the freezing threshold in **Settings**. Prefer the latest runway reading.
  To estimate it, subtract reserved cycles from the idle cost over the
  threshold, with a minimum of zero. Subtract that reserve from the balance,
  again flooring at zero. Divide by positive daily burn to estimate days.
  Missing inputs leave the estimate unknown. A Cloud Engine pays for its
  canisters, so zero own cycles alone cannot establish an outage.
- If the read is stale or refused, state the last known time and what an
  authorized operator needs to verify. Request no credentials or private keys.
