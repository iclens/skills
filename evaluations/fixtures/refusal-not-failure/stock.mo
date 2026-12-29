persistent actor Stock {
  public shared func reserve(items : Nat) : async Bool { items > 0 };
};
