persistent actor Shop {
  type Stock = actor { reserve : shared (Nat) -> async Bool };
  public type Receipt = { total_cents : Nat64 };
  public type CheckoutReply = { #accepted : Receipt; #declined : Text; #out_of_stock };

  let stock : Stock = actor ("g5yf6-ryaaa-aaad7-qaaba-cai");

  public shared func checkout(items : Nat, total_cents : Nat64) : async CheckoutReply {
    var left = items;
    while (left > 0) {
      let held = await stock.reserve(1);
      if (not held) return #out_of_stock;
      left -= 1;
    };
    if (total_cents > 50_000) return #declined("Over the limit");
    #accepted({ total_cents })
  };
};
