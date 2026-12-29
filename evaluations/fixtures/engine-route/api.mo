persistent actor Api {
  let inventory = actor ("g5yf6-ryaaa-aaad7-qaaba-cai") : actor { available : shared () -> async Nat };
  public shared func check() : async Nat { await inventory.available() };
}
