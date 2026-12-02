//! A crate of pages that only registers them: nothing in it is named by the app.
mod about {
    fn render(out: &mut String) {
        out.push_str("<h1>about</h1>");
    }
    inventory::submit! { registry_inventory::PageEntry { name: "About", render } }
}
