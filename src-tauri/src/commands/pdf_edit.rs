use lopdf::content::{Content, Operation};
use lopdf::{Document, Object, ObjectId};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextStripTarget {
    pub id: String,
    pub page_index: usize,
    pub pdf_rect: PdfRect,
    pub raw_origins: Vec<PdfPoint>,
    pub font_size: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StripTextResult {
    pub bytes: Vec<u8>,
    pub stripped_ids: Vec<String>,
}

type Matrix = [f64; 6];

const IDENTITY: Matrix = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];

fn mul_matrix(m1: Matrix, m2: Matrix) -> Matrix {
    // Row-vector convention used in PDF: p' = [x, y, 1] * m2 * m1
    // When composing CTM * Tm: apply Tm first, then CTM -> mul(CTM, Tm) = Tm * CTM
    [
        m2[0] * m1[0] + m2[1] * m1[2],
        m2[0] * m1[1] + m2[1] * m1[3],
        m2[2] * m1[0] + m2[3] * m1[2],
        m2[2] * m1[1] + m2[3] * m1[3],
        m2[4] * m1[0] + m2[5] * m1[2] + m1[4],
        m2[4] * m1[1] + m2[5] * m1[3] + m1[5],
    ]
}

fn apply_matrix(m: Matrix, x: f64, y: f64) -> (f64, f64) {
    (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])
}

fn as_f64(obj: &Object) -> Option<f64> {
    match obj {
        Object::Real(v) => Some(f64::from(*v)),
        Object::Integer(v) => Some(*v as f64),
        _ => None,
    }
}

fn parse_matrix(operands: &[Object]) -> Option<Matrix> {
    if operands.len() < 6 {
        return None;
    }
    Some([
        as_f64(&operands[0])?,
        as_f64(&operands[1])?,
        as_f64(&operands[2])?,
        as_f64(&operands[3])?,
        as_f64(&operands[4])?,
        as_f64(&operands[5])?,
    ])
}

#[derive(Debug, Clone, Copy)]
struct GraphicsState {
    ctm: Matrix,
    leading: f64,
    text_render_mode: i32,
}

impl Default for GraphicsState {
    fn default() -> Self {
        Self {
            ctm: IDENTITY,
            leading: 0.0,
            text_render_mode: 0,
        }
    }
}

fn matches_target(ox: f64, oy: f64, target: &TextStripTarget) -> bool {
    let origin_tol = (target.font_size * 0.55).max(3.5);
    for pt in &target.raw_origins {
        let dx = ox - pt.x;
        let dy = oy - pt.y;
        if (dx * dx + dy * dy).sqrt() <= origin_tol {
            return true;
        }
    }
    let pad = 1.5;
    ox >= target.pdf_rect.x - pad
        && ox <= target.pdf_rect.x + target.pdf_rect.width + pad
        && oy >= target.pdf_rect.y - pad
        && oy <= target.pdf_rect.y + target.pdf_rect.height + pad
}

fn get_dict_for_object(doc: &Document, id: ObjectId) -> Option<&lopdf::Dictionary> {
    match doc.get_object(id).ok()? {
        Object::Dictionary(d) => Some(d),
        Object::Stream(s) => Some(&s.dict),
        _ => None,
    }
}

fn find_resources_dict(doc: &Document, owner_id: ObjectId) -> Option<&lopdf::Dictionary> {
    let mut current = Some(owner_id);
    let mut depth = 0;
    while let Some(id) = current {
        if depth > 16 {
            break;
        }
        depth += 1;
        let dict = get_dict_for_object(doc, id)?;
        if let Ok(resources_obj) = dict.get(b"Resources") {
            return match resources_obj {
                Object::Reference(ref_id) => doc.get_object(*ref_id).ok()?.as_dict().ok(),
                Object::Dictionary(d) => Some(d),
                _ => None,
            };
        }
        current = dict.get(b"Parent").ok().and_then(|o| o.as_reference().ok());
    }
    None
}

fn resolve_form_xobject(
    doc: &Document,
    owner_id: ObjectId,
    name: &[u8],
) -> Option<(ObjectId, Matrix)> {
    let resources = find_resources_dict(doc, owner_id)?;
    let xobjects_obj = resources.get(b"XObject").ok()?;
    let xobjects = match xobjects_obj {
        Object::Reference(id) => doc.get_object(*id).ok()?.as_dict().ok()?,
        Object::Dictionary(d) => d,
        _ => return None,
    };
    let obj_ref = xobjects.get(name).ok()?.as_reference().ok()?;
    let stream = doc.get_object(obj_ref).ok()?.as_stream().ok()?;
    let subtype = stream.dict.get(b"Subtype").ok()?.as_name().ok()?;
    if subtype != b"Form" {
        return None;
    }
    let matrix = stream
        .dict
        .get(b"Matrix")
        .ok()
        .and_then(|m| m.as_array().ok())
        .and_then(|arr| parse_matrix(arr))
        .unwrap_or(IDENTITY);
    Some((obj_ref, matrix))
}

fn strip_stream_operations(
    doc: &mut Document,
    page_id: ObjectId,
    ops: Vec<Operation>,
    initial_ctm: Matrix,
    targets: &[&TextStripTarget],
    stripped_ids: &mut HashSet<String>,
    visited_forms: &mut HashSet<ObjectId>,
) -> (Vec<Operation>, bool) {
    let mut gs = GraphicsState {
        ctm: initial_ctm,
        leading: 0.0,
        text_render_mode: 0,
    };
    let mut gs_stack: Vec<GraphicsState> = Vec::new();
    let mut tm: Matrix = IDENTITY;
    let mut tlm: Matrix = IDENTITY;
    let mut out_ops: Vec<Operation> = Vec::with_capacity(ops.len());
    let mut modified = false;

    for op in ops {
        let operator = op.operator.as_str();
        match operator {
            "q" => {
                gs_stack.push(gs);
                out_ops.push(op);
            }
            "Q" => {
                if let Some(prev) = gs_stack.pop() {
                    gs = prev;
                }
                out_ops.push(op);
            }
            "cm" => {
                if let Some(m) = parse_matrix(&op.operands) {
                    gs.ctm = mul_matrix(gs.ctm, m);
                }
                out_ops.push(op);
            }
            "BT" => {
                tm = IDENTITY;
                tlm = IDENTITY;
                out_ops.push(op);
            }
            "ET" => {
                tm = IDENTITY;
                tlm = IDENTITY;
                out_ops.push(op);
            }
            "TL" => {
                if let Some(tl) = op.operands.first().and_then(as_f64) {
                    gs.leading = tl;
                }
                out_ops.push(op);
            }
            "Tr" => {
                if let Some(mode) = op.operands.first().and_then(as_f64) {
                    gs.text_render_mode = mode as i32;
                }
                out_ops.push(op);
            }
            "Tm" => {
                if let Some(m) = parse_matrix(&op.operands) {
                    tm = m;
                    tlm = m;
                }
                out_ops.push(op);
            }
            "Td" | "TD" => {
                if op.operands.len() >= 2 {
                    if let (Some(tx), Some(ty)) =
                        (as_f64(&op.operands[0]), as_f64(&op.operands[1]))
                    {
                        if operator == "TD" {
                            gs.leading = -ty;
                        }
                        tlm = mul_matrix(tlm, [1.0, 0.0, 0.0, 1.0, tx, ty]);
                        tm = tlm;
                    }
                }
                out_ops.push(op);
            }
            "T*" => {
                tlm = mul_matrix(tlm, [1.0, 0.0, 0.0, 1.0, 0.0, -gs.leading]);
                tm = tlm;
                out_ops.push(op);
            }
            "Tj" | "TJ" | "'" | "\"" => {
                let is_quote = operator == "'" || operator == "\"";
                if is_quote {
                    tlm = mul_matrix(tlm, [1.0, 0.0, 0.0, 1.0, 0.0, -gs.leading]);
                    tm = tlm;
                }
                let combined = mul_matrix(gs.ctm, tm);
                let (ox, oy) = apply_matrix(combined, 0.0, 0.0);

                let mut matched_any = false;
                for target in targets {
                    if matches_target(ox, oy, target) {
                        // Only mark visually stripped if text is visible (not 3 Tr invisible OCR layer);
                        // for 3 Tr we still strip the operator so copy-paste stays clean, while letting
                        // the exporter paint the background mask over the underlying raster image.
                        if gs.text_render_mode != 3 {
                            stripped_ids.insert(target.id.clone());
                        }
                        matched_any = true;
                    }
                }

                if matched_any {
                    modified = true;
                    if is_quote {
                        // Preserve vertical advance for subsequent lines
                        out_ops.push(Operation::new("T*", vec![]));
                    }
                } else {
                    out_ops.push(op);
                }
            }
            "Do" => {
                if let Some(Object::Name(name)) = op.operands.first() {
                    if let Some((form_id, form_matrix)) =
                        resolve_form_xobject(doc, page_id, name)
                    {
                        if visited_forms.insert(form_id) {
                            if let Ok(stream) = doc
                                .get_object(form_id)
                                .and_then(|o| o.as_stream())
                            {
                                let form_bytes = stream
                                    .decompressed_content()
                                    .unwrap_or_else(|_| stream.content.clone());
                                if let Ok(form_content) = Content::decode(&form_bytes) {
                                    let next_ctm = mul_matrix(gs.ctm, form_matrix);
                                    let (new_form_ops, form_mod) = strip_stream_operations(
                                        doc,
                                        form_id,
                                        form_content.operations,
                                        next_ctm,
                                        targets,
                                        stripped_ids,
                                        visited_forms,
                                    );
                                    if form_mod {
                                        if let Ok(encoded) =
                                            (Content { operations: new_form_ops }).encode()
                                        {
                                            if let Ok(obj) = doc.get_object_mut(form_id) {
                                                if let Ok(stream) = obj.as_stream_mut() {
                                                    stream.set_plain_content(encoded);
                                                    let _ = stream.compress();
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                out_ops.push(op);
            }
            _ => {
                out_ops.push(op);
            }
        }
    }

    (out_ops, modified)
}

/// Strips matched PDF text operators from the content streams of targeted pages
/// in memory and returns the updated PDF bytes plus the IDs of stripped targets.
pub fn strip_text_regions_in_memory(
    pdf_bytes: &[u8],
    targets: &[TextStripTarget],
) -> Result<StripTextResult, String> {
    if targets.is_empty() {
        return Ok(StripTextResult {
            bytes: pdf_bytes.to_vec(),
            stripped_ids: Vec::new(),
        });
    }

    let mut doc =
        Document::load_mem(pdf_bytes).map_err(|e| format!("Failed to parse PDF for edit: {e}"))?;
    let pages_map: BTreeMap<u32, ObjectId> = doc.get_pages();
    let page_ids: Vec<ObjectId> = pages_map.into_values().collect();

    let mut by_page: BTreeMap<usize, Vec<&TextStripTarget>> = BTreeMap::new();
    for target in targets {
        by_page.entry(target.page_index).or_default().push(target);
    }

    let mut stripped_ids = HashSet::new();

    for (page_idx, page_targets) in by_page {
        let Some(&page_id) = page_ids.get(page_idx) else {
            continue;
        };
        let Ok(raw_content) = doc.get_page_content(page_id) else {
            continue;
        };
        let Ok(decoded) = Content::decode(&raw_content) else {
            continue;
        };

        let mut visited_forms = HashSet::new();
        let (new_ops, modified) = strip_stream_operations(
            &mut doc,
            page_id,
            decoded.operations,
            IDENTITY,
            &page_targets,
            &mut stripped_ids,
            &mut visited_forms,
        );

        if modified {
            let encoded = Content {
                operations: new_ops,
            }
            .encode()
            .map_err(|e| format!("Failed to encode edited page stream: {e}"))?;
            doc.change_page_content(page_id, encoded)
                .map_err(|e| format!("Failed to update page content: {e}"))?;
        }
    }

    let mut out = Vec::new();
    doc.save_to(&mut out)
        .map_err(|e| format!("Failed to serialize edited PDF: {e}"))?;

    let mut ids: Vec<String> = stripped_ids.into_iter().collect();
    ids.sort();
    Ok(StripTextResult {
        bytes: out,
        stripped_ids: ids,
    })
}

/// Tauri command wrapper to strip matched PDF text regions from a source PDF.
#[tauri::command]
pub fn strip_pdf_text_regions(
    pdf_bytes: Vec<u8>,
    targets: Vec<TextStripTarget>,
) -> Result<StripTextResult, String> {
    strip_text_regions_in_memory(&pdf_bytes, &targets)
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::{dictionary, Stream};

    fn make_test_pdf(content_ops: Vec<Operation>, with_form_xobject: bool) -> Vec<u8> {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
            "BaseFont" => "Helvetica",
        });

        let mut xobjects = lopdf::Dictionary::new();
        if with_form_xobject {
            let form_content = Content {
                operations: vec![
                    Operation::new("BT", vec![]),
                    Operation::new("Tf", vec!["F1".into(), 12.into()]),
                    Operation::new("Td", vec![20.into(), 40.into()]),
                    Operation::new("Tj", vec![Object::string_literal("FormTarget")]),
                    Operation::new("ET", vec![]),
                ],
            };
            let form_stream = Stream::new(
                dictionary! {
                    "Type" => "XObject",
                    "Subtype" => "Form",
                    "BBox" => vec![0.into(), 0.into(), 200.into(), 200.into()],
                    "Matrix" => vec![1.into(), 0.into(), 0.into(), 1.into(), 100.into(), 200.into()],
                },
                form_content.encode().unwrap(),
            );
            let form_id = doc.add_object(form_stream);
            xobjects.set("Fm1", form_id);
        }

        let resources = if with_form_xobject {
            dictionary! {
                "Font" => dictionary! { "F1" => font_id },
                "XObject" => xobjects,
            }
        } else {
            dictionary! {
                "Font" => dictionary! { "F1" => font_id },
            }
        };

        let content = Content {
            operations: content_ops,
        };
        let content_id = doc.add_object(Stream::new(dictionary! {}, content.encode().unwrap()));

        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 600.into(), 800.into()],
            "Resources" => resources,
            "Contents" => content_id,
        });

        let pages = dictionary! {
            "Type" => "Pages",
            "Kids" => vec![page_id.into()],
            "Count" => 1,
        };
        doc.objects.insert(pages_id, Object::Dictionary(pages));

        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);

        let mut buf = Vec::new();
        doc.save_to(&mut buf).unwrap();
        buf
    }

    fn extract_all_tj_strings(pdf_bytes: &[u8]) -> Vec<String> {
        let doc = Document::load_mem(pdf_bytes).unwrap();
        let page_id = *doc.get_pages().values().next().unwrap();
        let raw = doc.get_page_content(page_id).unwrap();
        let decoded = Content::decode(&raw).unwrap();
        let mut out = Vec::new();
        for op in decoded.operations {
            if op.operator == "Tj" || op.operator == "'" {
                if let Some(Object::String(bytes, _)) = op.operands.first() {
                    out.push(String::from_utf8_lossy(bytes).to_string());
                }
            }
        }
        out
    }

    #[test]
    fn strips_only_targeted_text_and_preserves_neighbors() {
        let ops = vec![
            Operation::new("BT", vec![]),
            Operation::new("Tf", vec!["F1".into(), 12.into()]),
            Operation::new("Td", vec![50.into(), 700.into()]),
            Operation::new("Tj", vec![Object::string_literal("KeepMe")]),
            Operation::new("Td", vec![100.into(), 0.into()]),
            Operation::new("Tj", vec![Object::string_literal("RemoveMe")]),
            Operation::new("ET", vec![]),
        ];
        let pdf = make_test_pdf(ops, false);

        let result = strip_text_regions_in_memory(
            &pdf,
            &[TextStripTarget {
                id: "t-remove".into(),
                page_index: 0,
                pdf_rect: PdfRect {
                    x: 145.0,
                    y: 695.0,
                    width: 60.0,
                    height: 16.0,
                },
                raw_origins: vec![PdfPoint { x: 150.0, y: 700.0 }],
                font_size: 12.0,
            }],
        )
        .expect("strip should succeed");

        assert_eq!(result.stripped_ids, vec!["t-remove"]);
        let remaining = extract_all_tj_strings(&result.bytes);
        assert_eq!(remaining, vec!["KeepMe"]);
    }

    #[test]
    fn preserves_line_spacing_when_stripping_quote_operator() {
        let ops = vec![
            Operation::new("BT", vec![]),
            Operation::new("Tf", vec!["F1".into(), 12.into()]),
            Operation::new("TL", vec![16.into()]),
            Operation::new("Td", vec![50.into(), 700.into()]),
            Operation::new("Tj", vec![Object::string_literal("Line1")]),
            Operation::new("'", vec![Object::string_literal("Line2Remove")]),
            Operation::new("'", vec![Object::string_literal("Line3Keep")]),
            Operation::new("ET", vec![]),
        ];
        let pdf = make_test_pdf(ops, false);

        // Line2 is at y = 700 - 16 = 684
        let result = strip_text_regions_in_memory(
            &pdf,
            &[TextStripTarget {
                id: "t-line2".into(),
                page_index: 0,
                pdf_rect: PdfRect {
                    x: 48.0,
                    y: 680.0,
                    width: 80.0,
                    height: 14.0,
                },
                raw_origins: vec![PdfPoint { x: 50.0, y: 684.0 }],
                font_size: 12.0,
            }],
        )
        .expect("strip should succeed");

        assert_eq!(result.stripped_ids, vec!["t-line2"]);
        let remaining = extract_all_tj_strings(&result.bytes);
        assert_eq!(remaining, vec!["Line1", "Line3Keep"]);
    }

    #[test]
    fn strips_text_inside_cm_transformed_form_xobject() {
        let ops = vec![
            Operation::new("q", vec![]),
            Operation::new(
                "cm",
                vec![
                    1.into(),
                    0.into(),
                    0.into(),
                    1.into(),
                    50.into(),
                    50.into(),
                ],
            ),
            Operation::new("Do", vec!["Fm1".into()]),
            Operation::new("Q", vec![]),
        ];
        let pdf = make_test_pdf(ops, true);

        // Effective origin: cm(50,50) + Form Matrix(100,200) + Td(20,40) = (170, 290)
        let result = strip_text_regions_in_memory(
            &pdf,
            &[TextStripTarget {
                id: "t-form".into(),
                page_index: 0,
                pdf_rect: PdfRect {
                    x: 168.0,
                    y: 286.0,
                    width: 70.0,
                    height: 15.0,
                },
                raw_origins: vec![PdfPoint { x: 170.0, y: 290.0 }],
                font_size: 12.0,
            }],
        )
        .expect("strip should succeed");

        assert_eq!(result.stripped_ids, vec!["t-form"]);
    }

    #[test]
    fn strips_invisible_tr3_text_without_marking_visually_stripped() {
        let ops = vec![
            Operation::new("BT", vec![]),
            Operation::new("Tr", vec![3.into()]),
            Operation::new("Tf", vec!["F1".into(), 12.into()]),
            Operation::new("Td", vec![50.into(), 700.into()]),
            Operation::new("Tj", vec![Object::string_literal("ScannedOCR")]),
            Operation::new("ET", vec![]),
        ];
        let pdf = make_test_pdf(ops, false);

        let result = strip_text_regions_in_memory(
            &pdf,
            &[TextStripTarget {
                id: "t-ocr-layer".into(),
                page_index: 0,
                pdf_rect: PdfRect {
                    x: 48.0,
                    y: 695.0,
                    width: 80.0,
                    height: 15.0,
                },
                raw_origins: vec![PdfPoint { x: 50.0, y: 700.0 }],
                font_size: 12.0,
            }],
        )
        .expect("strip should succeed");

        assert!(result.stripped_ids.is_empty());
        let remaining = extract_all_tj_strings(&result.bytes);
        assert!(remaining.is_empty());
    }

    #[test]
    fn strips_text_inside_nested_form_xobject() {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
            "BaseFont" => "Helvetica",
        });

        let inner_content = Content {
            operations: vec![
                Operation::new("BT", vec![]),
                Operation::new("Tf", vec!["F1".into(), 12.into()]),
                Operation::new("Td", vec![10.into(), 20.into()]),
                Operation::new("Tj", vec![Object::string_literal("NestedTarget")]),
                Operation::new("ET", vec![]),
            ],
        };
        let inner_form = Stream::new(
            dictionary! {
                "Type" => "XObject",
                "Subtype" => "Form",
                "BBox" => vec![0.into(), 0.into(), 100.into(), 100.into()],
                "Matrix" => vec![1.into(), 0.into(), 0.into(), 1.into(), 30.into(), 40.into()],
                "Resources" => dictionary! { "Font" => dictionary! { "F1" => font_id } },
            },
            inner_content.encode().unwrap(),
        );
        let inner_id = doc.add_object(inner_form);

        let outer_content = Content {
            operations: vec![Operation::new("Do", vec!["InnerFm".into()])],
        };
        let outer_form = Stream::new(
            dictionary! {
                "Type" => "XObject",
                "Subtype" => "Form",
                "BBox" => vec![0.into(), 0.into(), 200.into(), 200.into()],
                "Matrix" => vec![1.into(), 0.into(), 0.into(), 1.into(), 50.into(), 60.into()],
                "Resources" => dictionary! {
                    "XObject" => dictionary! { "InnerFm" => inner_id },
                },
            },
            outer_content.encode().unwrap(),
        );
        let outer_id = doc.add_object(outer_form);

        let page_content = Content {
            operations: vec![Operation::new("Do", vec!["OuterFm".into()])],
        };
        let content_id =
            doc.add_object(Stream::new(dictionary! {}, page_content.encode().unwrap()));

        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 600.into(), 800.into()],
            "Resources" => dictionary! {
                "XObject" => dictionary! { "OuterFm" => outer_id },
            },
            "Contents" => content_id,
        });
        doc.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => vec![page_id.into()],
                "Count" => 1,
            }),
        );
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);

        let mut pdf = Vec::new();
        doc.save_to(&mut pdf).unwrap();

        // Effective origin: Outer(50,60) + Inner(30,40) + Td(10,20) = (90, 120)
        let result = strip_text_regions_in_memory(
            &pdf,
            &[TextStripTarget {
                id: "t-nested".into(),
                page_index: 0,
                pdf_rect: PdfRect {
                    x: 88.0,
                    y: 116.0,
                    width: 80.0,
                    height: 15.0,
                },
                raw_origins: vec![PdfPoint { x: 90.0, y: 120.0 }],
                font_size: 12.0,
            }],
        )
        .expect("nested strip should succeed");

        assert_eq!(result.stripped_ids, vec!["t-nested"]);
    }
}
