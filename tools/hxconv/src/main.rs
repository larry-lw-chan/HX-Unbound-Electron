//! hxconv: convert between HX Edit's symbolic `.hlx` JSON and the device's `l6-helix` edit-buffer blob.
//!
//! The conversion itself lives in the MIT-licensed hx-catalog crate (crmne/tonepush); this small command keeps the
//! Python backend free of a Rust runtime. Usage:
//!   hxconv export <blob> <out.hlx> <preset name> <HX Edit resources dir>
//!   hxconv import <in.hlx> <template-blob> <out.blob> <HX Edit resources dir>

use std::{env, fs, path::Path, process::exit};

use hx_catalog::Catalog;
use hx_proto::{preset::Preset, HELIX_FLOOR};

fn fail(message: impl std::fmt::Display) -> ! {
    eprintln!("hxconv: {message}");
    exit(1)
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.len() != 5 {
        fail("usage: hxconv export|import <input> <output or template> <name or output> <resources>");
    }
    let resources = Path::new(&args[4]);
    let catalog = Catalog::load_from(resources).unwrap_or_else(|error| fail(format!("catalog: {error}")));
    match args[0].as_str() {
        "export" => {
            let blob = fs::read(&args[1]).unwrap_or_else(|error| fail(format!("read blob: {error}")));
            let preset = Preset::parse(&blob).unwrap_or_else(|| fail("the blob is not a parseable l6-helix document"));
            let mut written = hx_catalog::to_hlx_for_device(&preset, &catalog, &HELIX_FLOOR, &args[3]);
            if let Some(map) = written.document.as_object_mut() {
                map.insert("schema".into(), serde_json::json!("L6Preset"));
                map.insert("version".into(), serde_json::json!(6));
                map.insert("meta".into(), serde_json::json!({"premium": 0, "pbn": 0, "original": 0}));
            }
            fs::write(&args[2], written.to_pretty_string()).unwrap_or_else(|error| fail(format!("write .hlx: {error}")));
            if !written.skipped.is_empty() {
                eprintln!("hxconv: wrote the .hlx with skipped fields: {}", written.skipped.join("; "));
            }
        }
        "import" => {
            let text = fs::read(&args[1]).unwrap_or_else(|error| fail(format!("read .hlx: {error}")));
            let document: serde_json::Value =
                serde_json::from_slice(&text).unwrap_or_else(|error| fail(format!("parse .hlx: {error}")));
            let template = fs::read(&args[2]).unwrap_or_else(|error| fail(format!("read template: {error}")));
            let mut preset = Preset::parse(&template)
                .unwrap_or_else(|| fail("the live edit buffer is not a parseable l6-helix document"));
            let built = hx_catalog::slots_from_hlx(&mut preset, &document, &catalog);
            fs::write(&args[3], preset.encode()).unwrap_or_else(|error| fail(format!("write blob: {error}")));
            if !built.skipped.is_empty() {
                eprintln!("hxconv: imported {} block(s) with skipped fields: {}", built.blocks, built.skipped.join("; "));
            }
        }
        other => fail(format!("unknown mode {other:?}; use export or import")),
    }
}
