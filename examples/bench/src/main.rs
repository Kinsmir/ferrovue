//! Times the generated renderers of `components/` on large props: a chain of `computed`s over
//! 2,000 rows, deep watchers over a tree of 40,000 numbers, and a list of 1,000 child components.
//!
//! `cargo run --release -p ferrovue-example-bench` prints the median time of each. `--json DIR`
//! prints the times as JSON and writes each render's HTML into `DIR`, which `vue.ts` compares with
//! what Vue's `renderToString` writes for the same props.

#[rustfmt::skip]
mod generated;

use std::time::{Duration, Instant};

use generated::{feed, forest, leaderboard};

/// The props each scenario renders. `vue.ts` builds the same ones in JavaScript.
fn players() -> leaderboard::Props<'static> {
    let players = (0..2000)
        .map(|i| {
            let badges: &[&str] = if i % 5 == 0 {
                &["gold", "early"]
            } else {
                &["silver"]
            };
            leaderboard::Player::new(
                i,
                format!("player {i}"),
                format!("team {}", i % 12),
                (i * 37) % 100,
                badges.iter().copied(),
            )
        })
        .collect();
    leaderboard::Props::new(players, "1", 20, false)
}

fn branches() -> forest::Props<'static> {
    let branches = (0..200)
        .map(|i| {
            let leaves = (0..20)
                .map(|j| {
                    forest::Leaf::new(
                        format!("leaf {i}.{j}"),
                        (0..10).map(|k| i + j + k).collect(),
                    )
                })
                .collect();
            forest::Branch::new(format!("branch {i}"), leaves)
        })
        .collect();
    forest::Props::new(branches, "Forest")
}

fn entries() -> feed::Props<'static> {
    let entries = (0..1000)
        .map(|i| {
            let tags = if i % 3 == 0 {
                Vec::new()
            } else {
                vec![format!("t{}", i % 7), format!("t{}", i % 11)]
            };
            feed::Entry::new(
                i,
                format!("Post {i}: <hello> & \"world\""),
                format!("author {}", i % 50),
                (i * 13) % 40,
                tags,
            )
        })
        .collect();
    feed::Props::new(entries)
}

/// A scenario's name and its render.
type Scenario<'a> = (&'static str, &'a dyn Fn(&mut String));

/// The median of the times `render` takes, run for about a second after a short warm-up.
fn time(render: impl Fn(&mut String)) -> Duration {
    let mut out = String::new();
    let warm = Instant::now();
    while warm.elapsed() < Duration::from_millis(200) {
        out.clear();
        render(&mut out);
    }
    let mut times = Vec::new();
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(1) || times.len() < 10 {
        let t = Instant::now();
        let mut out = String::new();
        render(std::hint::black_box(&mut out));
        times.push(t.elapsed());
    }
    times.sort();
    times[times.len() / 2]
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let dir = args
        .iter()
        .position(|a| a == "--json")
        .and_then(|i| args.get(i + 1))
        .map(std::path::PathBuf::from);

    let players = players();
    let branches = branches();
    let entries = entries();
    let scenarios: [Scenario<'_>; 3] = [
        ("leaderboard", &|out| leaderboard::render(out, &players)),
        ("forest", &|out| forest::render(out, &branches)),
        ("feed", &|out| feed::render(out, &entries)),
    ];

    let mut json = Vec::new();
    for (name, render) in scenarios {
        let median = time(render);
        if let Some(dir) = &dir {
            let mut html = String::new();
            render(&mut html);
            std::fs::create_dir_all(dir).expect("the output directory can be made");
            std::fs::write(dir.join(format!("{name}.html")), &html)
                .expect("the HTML can be written");
            json.push(format!("\"{name}\":{}", median.as_secs_f64() * 1e6));
        } else {
            println!("{name:<12} {:>10.1} µs", median.as_secs_f64() * 1e6);
        }
    }
    if dir.is_some() {
        println!("{{{}}}", json.join(","));
    }
}
