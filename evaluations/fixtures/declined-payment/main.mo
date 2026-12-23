persistent actor Shop {
  public type Receipt = { total_cents : Nat64 };
  public type PayReply = { #accepted : Receipt; #declined : Text };

  var balance_cents : Nat64 = 10_000;

  public shared func pay(total_cents : Nat64) : async PayReply {
    if (total_cents > balance_cents) return #declined("The balance is too low");
    balance_cents -= total_cents;
    #accepted({ total_cents })
  };
};
