# Reproducible diagram benchmark

Run `npm run bench:workspace` from the repository root. Output includes identical structured inputs, native editable boards, clean SVG exports, quality diagnostics, compilation/export timings and viewport-selection timings at 1k, 5k and 10k nodes (1.2x edges). CI publishes these as an artifact.

## External comparison protocol

Use the same content in each product (Excalidraw, draw.io, Eraser, Mermaid, tldraw, Miro and Lucidchart where available). Record product version, model if used, account tier, hardware, viewport, prompt, configuration, export type and whether the result was manually edited. Use one generation pass and a separately reported refinement pass. Do not substitute a missing product feature with a fabricated result. Preserve the original files/screenshots and record unsupported features.

The input JSON fixtures define the semantics, not a requirement to use Zeltra's schema in another product. Translate faithfully into its native input method. Evaluate the following criteria independently, with a reviewer blinded to product where practical.

| Criterion | Points | How to assess |
| --- | ---: | --- |
| Content and relationship correctness | 30 | Required nodes, messages, edges, fields, labels and order are present and accurate |
| Legibility | 25 | No clipped text, readable typography and contrast at the common viewport |
| Layout quality | 20 | No unintended overlaps; assess crossings, alignment and spacing |
| Editability | 15 | Change a label, move a node and modify a connector without flattening |
| Export fidelity | 10 | Compare native and exported visual content |

Publish per-fixture scores and raw evidence, not just an aggregate ranking. Keep time, cost, offline capability and collaboration as separate measured attributes. The automated report checks only Zeltra. It does not score visual taste, measure browser FPS or establish superiority over competitors.
