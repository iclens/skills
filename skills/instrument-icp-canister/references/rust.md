# Rust instrumentation

Use `ic-cdk` 0.20 and add `iclens-report` from
`node_modules/@iclens/cli/sdk/crates/iclens-report` to Cargo dependencies.
Make the path relative to the canister's Cargo manifest. Refresh the lock
and use the same features and target as the deployment build. Fold the
start calls into existing hooks. Keep one discovery query.

```rust
iclens_report::destinations!();

#[ic_cdk::init]
fn init() { iclens_report::start("shop"); }

#[ic_cdk::post_upgrade]
fn upgrade() { iclens_report::start("shop"); }

#[iclens_report::update(count_errors)]
fn pay(n: u64) -> Result<u64, String> {
    if n == 0 { return Err("zero".into()); }
    iclens_report::increment("shop.orders", 1);
    Ok(n)
}
```

The attribute replaces the update attribute on this method. Apply
`count_errors` only to a `Result`. An `Err` marks the call failed. A
successful return containing a decline needs its own counter. If a business
outcome has already been counted, returning it again must leave totals
unchanged.

Accept an optional `iclens_report::Carrier` only on methods reviewed for
propagation. Use `carrier.as_ref().and_then(iclens_report::Context::extract)`
and `iclens_report::context`. Keep client and server contexts local across
awaits. Pass `client.inject()` to the next service. Record each completion
once with `finish_with_context` and the immediate parent span ID.
