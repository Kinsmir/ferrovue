//! Pages registered by name with `linkme`'s distributed slices.
pub struct PageEntry {
    pub name: &'static str,
    pub render: fn(&mut String),
}
#[linkme::distributed_slice]
pub static PAGES: [PageEntry];

mod users_show {
    fn render(out: &mut String) {
        out.push_str("<h1>user</h1>");
    }
    #[linkme::distributed_slice(crate::PAGES)]
    static ENTRY: crate::PageEntry = crate::PageEntry {
        name: "Users/Show",
        render,
    };
}
mod home {
    fn render(out: &mut String) {
        out.push_str("<h1>home</h1>");
    }
    #[linkme::distributed_slice(crate::PAGES)]
    static ENTRY: crate::PageEntry = crate::PageEntry {
        name: "Home",
        render,
    };
}

/// Render the page called `name`.
pub fn render(name: &str) -> Option<String> {
    let entry = PAGES.iter().find(|e| e.name == name)?;
    let mut out = String::new();
    (entry.render)(&mut out);
    Some(out)
}
pub fn count() -> usize {
    PAGES.len()
}

#[cfg(target_arch = "wasm32")]
#[allow(unsafe_code)]
#[unsafe(no_mangle)]
pub extern "C" fn registered() -> u32 {
    count() as u32 + if render("Home").is_some() { 100 } else { 0 }
}

#[cfg(test)]
mod tests {
    #[test]
    fn finds_pages() {
        assert_eq!(super::count(), 2);
        assert_eq!(
            super::render("Users/Show").as_deref(),
            Some("<h1>user</h1>")
        );
    }
}
