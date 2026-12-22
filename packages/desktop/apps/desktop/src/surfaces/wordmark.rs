//! The static new-session `myopenbuild` wordmark, drawn on every platform.
//!
//! Fork design: an 11-glyph `330×42` grid (11 glyphs × 30 pitch, stroke 6, x-height `y6–36`,
//! ascender `y0`, descender `y42`, counters weak in their lower half), laid out on a whole-point
//! pitch grid. Generalized from the browser-only wordmark that stood in for the interactive
//! Easter egg (historical sources: `new-session/view.tsx:105-113` placement,
//! `features/egg/src/view.rs::logo_at` grid convention); the egg itself is gone.

use opencode_ui::palette::Pal;
use rune::{El, el, row};

use crate::App;

/// The flat new-session wordmark (`new-session/view.tsx:105-113` placement parity).
pub fn wordmark(_s: &App, p: &Pal, width: f32, top: Option<f32>, _dark: bool) -> El {
    let width = f64::from(if width > 0.0 { width } else { 1280.0 });
    let span = 0.8 * (width - 48.0).min(720.0);
    let content = (width - 48.0).min(880.0);
    let bx = 24.0 + (width - 48.0 - content) / 2.0 + (content - span) / 2.0;
    let by = f64::from(top.unwrap_or(0.0));
    let bw = span;
    let bh = span * 42.0 / 330.0;
    let pitch = (bw / 110.0).round().max(3.0);
    let sx = (bx + (bw - pitch * 110.0) / 2.0).round();
    let sy = (by + (bh - pitch * 14.0) / 2.0).round();
    let k = (pitch / 3.0) as f32;
    let at = [(sx - bx) as f32, (sy - by) as f32];
    let (stem, weak) = letter_colors(p);
    let (stem, weak) = (stem.alpha(stem.a * 0.16), weak.alpha(weak.a * 0.16));
    let still = logo_at(k, stem, weak).key("wordmark").absolute(at[0], at[1]);
    let boxed =
        el().key("wordmark-box").w(bw as f32).h(bh as f32).instant_changes().child(still);
    row().key("wordmark-row").w_full().justify_center().child(boxed)
}

fn logo_at(k: f32, stem: rune::Color, weak: rune::Color) -> El {
    // (x, y, w, h, counter) in grid units; the fork's authoritative 330×42 glyph geometry.
    const RECTS: [(f32, f32, f32, f32, bool); 48] = [
        // m (0)
        (0., 6., 24., 6., false), (0., 12., 6., 24., false), (9., 12., 6., 24., false),
        (18., 12., 6., 24., false), (6., 18., 3., 18., true), (15., 18., 3., 18., true),
        // y (30)
        (30., 6., 6., 24., false), (48., 6., 6., 36., false), (36., 24., 12., 6., false),
        (36., 36., 12., 6., false), (36., 18., 12., 6., true),
        // o (60)
        (60., 6., 24., 6., false), (60., 12., 6., 24., false), (78., 12., 6., 24., false),
        (66., 30., 12., 6., false), (66., 18., 12., 12., true),
        // p (90)
        (90., 6., 24., 6., false), (90., 12., 6., 30., false), (108., 12., 6., 24., false),
        (96., 30., 12., 6., false), (96., 18., 12., 12., true),
        // e (120)
        (120., 6., 24., 6., false), (120., 12., 6., 24., false), (138., 12., 6., 12., false),
        (126., 18., 12., 6., false), (126., 30., 18., 6., false), (126., 24., 18., 6., true),
        // n (150)
        (150., 6., 18., 6., false), (150., 12., 6., 24., false), (168., 12., 6., 24., false),
        (156., 18., 12., 18., true),
        // b (180)
        (180., 0., 6., 36., false), (186., 6., 18., 6., false), (198., 12., 6., 24., false),
        (186., 30., 12., 6., false), (186., 18., 12., 12., true),
        // u (210)
        (210., 6., 6., 30., false), (228., 6., 6., 30., false), (216., 30., 12., 6., false),
        (216., 18., 12., 12., true),
        // i (240)
        (249., 0., 6., 6., false), (249., 12., 6., 24., false),
        // l (270)
        (279., 0., 6., 36., false),
        // d (300)
        (300., 6., 18., 6., false), (318., 0., 6., 36., false), (300., 12., 6., 24., false),
        (306., 30., 12., 6., false), (306., 18., 12., 12., true),
    ];
    let mut logo = el().size(110.0 * 3.0 * k, 14.0 * 3.0 * k).dir(rune::Direction::Ltr);
    for (x, y, w, h, counter) in RECTS {
        logo = logo.child(
            el().absolute(x * k, y * k).size(w * k, h * k).fill(if counter { weak } else { stem }),
        );
    }
    logo
}

fn letter_colors(p: &Pal) -> (rune::Color, rune::Color) {
    let hex = |h: &str| rune::color::hex(h).unwrap_or(rune::Color::BLACK);
    match (p.theme, p.dark) {
        (0, true) => (hex("#7e7e7e"), hex("#343434")),
        (0, false) => (hex("#8f8f8f"), hex("#8f8f8f").alpha(0.3)),
        (_, _) => (p.standard.icon, p.standard.icon.alpha(0.3)),
    }
}
