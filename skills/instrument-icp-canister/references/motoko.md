# Motoko instrumentation

In the canister's Mops dependencies, point `iclens-report` to the local
`node_modules/@iclens/cli/sdk/packages/motoko-thin` directory relative to
the manifest. Refresh the lock and check that the actual compiler sees the
package. This local example uses moc 2.3.1 and a synthetic balance.
Use the application’s existing authorization and accounting logic in production.

```motoko
import IcLens "mo:iclens-report/IcLens";

actor Shop {
  var balance : Nat64 = 10_000;
  include IcLens<system>("shop", Shop);
  public shared func pay(n : Nat64) : async Nat64 {
    await* measure<system, Nat64>("pay", func() : async* Nat64 {
      if (n > balance) {
        telemetry.increment<system>("shop.declines", 1);
        return balance
      };
      balance -= n;
      telemetry.increment<system>("shop.settled_cents", n);
      balance
    })
  }
}
```

Keep stable application data in the application. Measure the update once.
If a returned variant represents a business refusal, count that decision
explicitly. A trap can roll back measurements. Compare the caller's result
with receiver evidence and local canister logs.

For linked updates import `Trace` from `mo:iclens-report/Trace`. Decode
the optional incoming `Trace.Carrier` with `Trace.extract` and create
the server context with `telemetry.context<system>`. Make a child client
context for each outbound call and pass `Trace.inject(client)`. Complete
each measured RPC once with `finishWithContext` and its immediate parent ID.
Keep an explicit completion outside the automatic measurement wrapper.
