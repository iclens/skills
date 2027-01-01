import IcLens "mo:iclens-report/IcLens";

actor Shop {
  include IcLens<system>("shop", Shop);
  type Stock = actor { reserve : shared (Nat) -> async Bool };
  public type Receipt = { total_cents : Nat64 };
  public type CheckoutReply = { #accepted : Receipt; #declined : Text; #out_of_stock };

  let stock : Stock = actor ("g5yf6-ryaaa-aaad7-qaaba-cai");

  public shared func checkout(items : Nat, total_cents : Nat64, note : Text) : async CheckoutReply {
    await* measure<system, CheckoutReply>("checkout", func() : async* CheckoutReply {
      if (note != "") telemetry.log<system>(13, "order.note " # note, "");
      let held = await stock.reserve(items);
      if (not held) return #out_of_stock;
      if (total_cents > 50_000) return #declined("Over the limit");
      #accepted({ total_cents })
    })
  };
};
