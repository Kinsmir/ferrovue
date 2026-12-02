//! Does a page registered in a crate the app never names reach the registry?
use registry_inv_pages as _;

fn main() {
    println!(
        "pages: {}, About: {:?}",
        registry_inventory::count(),
        registry_inventory::render("About")
    );
}
