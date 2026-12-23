persistent actor Shop {
  var stock : Nat = 0;

  public shared func add_stock(count : Nat) : async Nat {
    stock += count;
    stock
  };

  public shared func sell(count : Nat) : async Bool {
    if (count > stock) return false;
    stock -= count;
    true
  };
};
