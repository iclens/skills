#[ic_cdk::update]
fn import_catalog(rows: Vec<String>) -> usize {
    rows.len()
}
