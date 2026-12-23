#[ic_cdk::update]
fn place_order(items: u32) -> String {
    format!("{items} items ordered")
}

#[ic_cdk::update]
fn ping() -> String {
    "ok".into()
}
