persistent actor Notify {
  var sent = 0;

  public shared func send_receipt(order : Nat) : async Text {
    sent += 1;
    "receipt for order " # debug_show order;
  };

  public query func count() : async Nat { sent };
};
