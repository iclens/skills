mod admin;

#[ic_cdk::update]
fn place_order(items: u32) -> String {
    format!("{items} items ordered")
}

#[ic_cdk::update]
fn cancel_order(id: u64) -> bool {
    id > 0
}
