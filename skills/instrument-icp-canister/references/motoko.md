# Motoko

The steps are in [SKILL.md](../SKILL.md). This file holds what is specific to
Motoko.

## Shape the project

`iclens doctor` names what is missing, one problem at a time:

| `doctor` says | Do |
| --- | --- |
| `needs moc 2.0.0, and this project uses …` | Set `moc = "2.0.0"` under `[toolchain]` in `mops.toml`. A new compiler can change more than this build, so ask first. |
| `moc 2.0.0 rejects --default-persistent-actors` | Remove it from `[moc] args` in `mops.toml`, and from `moc_args` in `iclens.yaml` if it is there. |
| `requires a named persistent actor` | Write `persistent actor Shop { … }`. See the warning below. |
| `use a named Motoko result type for METHOD` | Give the reply a name: `type Reply = { #ok; #failed : Text }`, then `async Reply`. Callers see no difference. |
| `no supported public shared Motoko updates found` | Write updates as `public shared func`. A plain `public func` is not covered. |

**Warning:** in an older actor without `persistent` or that flag, an upgrade
resets a `var` that is not `stable`. A persistent actor keeps it, unless it is
marked `transient`. Go through every `var` with the user before you change a deployed
actor, and test the upgrade locally with real state.

The compiler prints warnings about lines past the end of your file. They come
from the generated copy.

## What is recorded

`public shared func` updates of the entry actor. Queries and timers are never
recorded.

## Reply rules

The method must return a named variant type. `field` names a `Nat64` in the
variant's record. A rule for `#insufficient_funds` is
`"variant": "insufficient_funds"`.

## Hooks

`iclens build` supplies `__iclensContext` inside every update it instruments.
It stays with its request across an `await`, and you can pass it to a helper.
Other compilers do not know it, so tell the user before adding the first hook.

```motoko
persistent actor Ledger {
  public type Transfer = { amount : Nat64 };
  public type TransferReply = { #accepted : Transfer; #insufficient_funds; #failed : Text };

  var balance : Nat64 = 1_000;

  func debit(telemetry : { increment : (Text, Nat) -> () }, amount : Nat64) {
    balance -= amount;
    telemetry.increment("debits_committed", 1);
  };

  func audit() : async* () {};

  public shared func transfer(amount : Nat64) : async TransferReply {
    let span = __iclensContext.startSpan("transfer.audit");
    span.tag("transfer.size", if (amount < 100) "small" else "large");
    try { await* audit() } catch (_) {
      span.end(true);
      return #failed("audit");
    };
    span.end(false);
    if (amount > balance) return #insufficient_funds;
    debit(__iclensContext, amount);
    #accepted({ amount })
  };
};
```

| Call | Records |
| --- | --- |
| `increment(name, Nat)` | A counter, stored with `_total` at the end |
| `gauge(name, Int)` | A level now |
| `observe(name, Float, [Nat64])` | A distribution, with at most 64 bounds |
| `emit(name, severity)` | A log entry |
| `startSpan(name)` | A step, with `tag(key, value)`, `emit` and `end(rejected)` |

End every span on every path. These counters take no labels. Put a short list
of outcomes in the names.

## Before a local upgrade

Test with synthetic state and queued sends. Let outstanding callbacks finish.
For enhanced orthogonal persistence keep Wasm memory across the upgrade.
Check the balance or another application invariant afterwards. Stopping a
live canister interrupts traffic and needs separate operational approval.

## Upgrades that change where data goes

The actor keeps its senders and what they have not sent. An upgrade that
changes a destination, or turns a signal on or off, stops with
`icLens sender configuration changed`. First check that nothing is waiting:

```bash
icp canister call NAME __iclens_drained '()' --query -n ic --identity CONTROLLER
```

Use the intended network and an authorized controller. A negative answer
is never clearance. Pause new traffic where authorized and wait for pending
sends. At `(true)`, or if the user explicitly accepts the identified loss, set
`"motoko_replace_senders": true` in the canister's entry for that one release,
then remove it.
