//! Pages registered by name in a table the build step writes, since it sees every page at once.
pub struct PageEntry {
    pub name: &'static str,
    pub render: fn(&mut String),
}

mod users_show {
    pub fn render(out: &mut String) {
        out.push_str("<h1>user</h1>");
    }
}
mod home {
    pub fn render(out: &mut String) {
        out.push_str("<h1>home</h1>");
    }
}

/// Written by the build step, sorted by name.
pub static PAGES: &[PageEntry] = &[
    PageEntry {
        name: "Home",
        render: home::render,
    },
    PageEntry {
        name: "Users/Show",
        render: users_show::render,
    },
];

/// Render the page called `name`.
pub fn render(name: &str) -> Option<String> {
    let entry = PAGES
        .binary_search_by(|e| e.name.cmp(name))
        .ok()
        .map(|i| &PAGES[i])?;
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
