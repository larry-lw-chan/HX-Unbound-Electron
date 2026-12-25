//! hxconv: convert between HX Edit's symbolic `.hlx` JSON and the device's `l6-helix` edit-buffer blob.
//!
//! The conversion itself lives in the MIT-licensed hx-catalog crate (crmne/tonepush); this small command keeps the
//! Python backend free of a Rust runtime. Usage:
//!   hxconv export <blob> <out.hlx> <preset name> <HX Edit resources dir>
//!   hxconv plan <in.hlx> <template-blob> <out.json> <HX Edit resources dir>

use std::{env, fs, path::Path, process::exit};

use hx_catalog::Catalog;
use hx_proto::{
    preset::{Kind as SlotKind, Preset},
    HELIX_FLOOR,
};

fn fail(message: impl std::fmt::Display) -> ! {
    eprintln!("hxconv: {message}");
    exit(1)
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.len() != 5 {
        fail("usage: hxconv export|plan <input> <output or template> <name or output> <resources>");
    }
    let resources = Path::new(&args[4]);
    let catalog =
        Catalog::load_from(resources).unwrap_or_else(|error| fail(format!("catalog: {error}")));
    match args[0].as_str() {
        "export" => {
            let blob =
                fs::read(&args[1]).unwrap_or_else(|error| fail(format!("read blob: {error}")));
            let preset = Preset::parse(&blob)
                .unwrap_or_else(|| fail("the blob is not a parseable l6-helix document"));
            let mut written =
                hx_catalog::to_hlx_for_device(&preset, &catalog, &HELIX_FLOOR, &args[3]);
            if let Some(map) = written.document.as_object_mut() {
                map.insert("schema".into(), serde_json::json!("L6Preset"));
                map.insert("version".into(), serde_json::json!(6));
                // to_hlx_for_device writes the symbolic document without the envelope fields that make it an HX
                // Edit preset.  The device id is the Helix Floor profile; a zero device_version is the value HX
                // Edit's own factory "empty preset" carries.
                if let Some(data) = map
                    .get_mut("data")
                    .and_then(serde_json::Value::as_object_mut)
                {
                    data.insert("device".into(), serde_json::json!(HELIX_FLOOR.device_id));
                    data.insert("device_version".into(), serde_json::json!(0));
                }
            }
            fs::write(&args[2], written.to_pretty_string())
                .unwrap_or_else(|error| fail(format!("write .hlx: {error}")));
            if !written.skipped.is_empty() {
                eprintln!(
                    "hxconv: wrote the .hlx with skipped fields: {}",
                    written.skipped.join("; ")
                );
            }
        }
        "plan" => {
            let text =
                fs::read(&args[1]).unwrap_or_else(|error| fail(format!("read .hlx: {error}")));
            let document: serde_json::Value = serde_json::from_slice(&text)
                .unwrap_or_else(|error| fail(format!("parse .hlx: {error}")));
            let template =
                fs::read(&args[2]).unwrap_or_else(|error| fail(format!("read template: {error}")));
            let mut preset = Preset::parse(&template).unwrap_or_else(|| {
                fail("the live edit buffer is not a parseable l6-helix document")
            });
            hx_catalog::empty_the_chain(&mut preset);
            let built = hx_catalog::slots_from_hlx(&mut preset, &document, &catalog);
            let mut steps = Vec::new();
            let mut warnings = Vec::new();
            for (block, slot) in preset.slots.iter().enumerate() {
                let Some(model) = slot.model else {
                    continue;
                };
                if slot.kind != SlotKind::Block {
                    continue;
                }
                let mut params = Vec::new();
                for (index, value) in slot.values.iter().enumerate() {
                    let kind = catalog.param(model, index).map(|param| match param.kind {
                        hx_catalog::Kind::Switch => "bool",
                        hx_catalog::Kind::Enum => "int",
                        _ => "float",
                    });
                    params.push(serde_json::json!({
                        "index": index,
                        "value": value,
                        "kind": kind,
                    }));
                }
                if slot.paired.is_some() {
                    warnings.push(format!(
                        "block {block}: its paired cab is placed, but the cab's own settings are not applied"
                    ));
                }
                steps.push(serde_json::json!({
                    "block": block,
                    "model": model,
                    "paired": slot.paired,
                    "enabled": slot.enabled,
                    "params": params,
                }));
            }
            let result = serde_json::json!({
                "name": document
                    .pointer("/data/meta/name")
                    .and_then(serde_json::Value::as_str)
                    .unwrap_or("(unnamed)"),
                "steps": steps,
                "skipped": built.skipped,
                "warnings": warnings,
            });
            fs::write(
                &args[3],
                serde_json::to_string_pretty(&result).unwrap_or_else(|error| fail(error)),
            )
            .unwrap_or_else(|error| fail(format!("write plan: {error}")));
        }
        other => fail(format!("unknown mode {other:?}; use export or plan")),
    }
}
