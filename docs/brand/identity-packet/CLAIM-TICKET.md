# Claim Ticket · Carbon Copy

[Exact values and vectors](tokens.json) · [Information design](INFORMATION-DESIGN.md)

Carbon Copy is the recommended R5 candidate. Its receipt and stub retain the R2 construction cues. The physical artifact, the expanded evidence presentation and the detach transition are design proposals. The dossier, verdicts and exports described below are current product behavior.

## Local proofs

| Proof | What it shows | Figma node |
| --- | --- | --- |
| [Carbon Copy master](references/recommended/claim-ticket-default.png) | Collapsed receipt, pending decision and attached stub by themselves | [64:54](https://www.figma.com/design/MHeAgXSQCORjy4fpOlPb7o?node-id=64-54) |
| [Day](references/provisional/claim-ticket-day.png) · [Night](references/provisional/claim-ticket-night.png) | Identical desktop composition on provisional real world imagery | [65:278](https://www.figma.com/design/MHeAgXSQCORjy4fpOlPb7o?node-id=65-278) · [65:375](https://www.figma.com/design/MHeAgXSQCORjy4fpOlPb7o?node-id=65-375) |
| [Mobile](references/recommended/claim-ticket-mobile.png) | Narrow reflow and stacked verdict controls | [65:472](https://www.figma.com/design/MHeAgXSQCORjy4fpOlPb7o?node-id=65-472) |
| [R2 construction](references/historical/r2-construction.png) · [R2 stub outcomes](references/historical/r2-detach-outcomes.png) | Historical proof of the hole, corner cuts, seam and detachment. Carbon Copy supplies the candidate surface treatment and layout. | [R2 page · 37:2](https://www.figma.com/design/MHeAgXSQCORjy4fpOlPb7o?node-id=37-2) |
| [Archive application](references/recommended/applications.png) | Recommended evidence hierarchy and provisional pack cover, alongside the native Carbon Copy instance | [72:275](https://www.figma.com/design/MHeAgXSQCORjy4fpOlPb7o?node-id=72-275) |

## Construction and layout

| Property | Desktop proof | Mobile proof |
| --- | --- | --- |
| Overall artifact | 480 × 772 px | 360 × 747 px within a 390 × 844 px scene proof |
| Attached receipt / stub | 500 / 272 px high | 420 / 327 px high |
| Reading inset | 28 px nominal, with optical heading offsets | 22 px nominal |
| Corner cuts / seam notches | 30 px corner cut and 10 px edge notches | Use the native mobile dies |
| Hole | 15 px open cut centered at (240, 36). Matte 32 px rim and 17.4 px inner lamination. | Rim center (180, 34), using the same rings |
| Project title / slug | 54/63 px Black and 34/40 px Regular | 40/47 px Black and 26/31 px Regular |
| Verdict heading | 22/26 px Bold | 20/24 px Bold |
| Verdict row | Three controls in one row | Three labeled rows |
| Perforation | 3.6 × 1.25 px slit on an 8.5 px pitch | Use the exported reflow perforation |

Start the receipt with the small mark, hole and accession. Follow with Vera’s issuer line, project name, slug and three compact metadata columns. Keep the selected TODO summary above the evidence and re-entry disclosures. Repeat the accession on the stub. Put the verdict and optional note above copy and secondary exports. The primary download is the last printed row, with a dedicated rule and Action glyph.

The native [desktop receipt](assets/ticket/receipt-desktop.svg), [desktop stub](assets/ticket/stub-desktop.svg) and [desktop perforation](assets/ticket/perforation-desktop.svg) include the existing die geometry and fills. The separate [mobile receipt](assets/ticket/receipt-mobile.svg), [mobile stub](assets/ticket/stub-mobile.svg) and [mobile perforation](assets/ticket/perforation-mobile.svg) preserve the narrow shaping. The [outer](assets/ticket/eyelet-outer.svg) and [inner](assets/ticket/eyelet-inner.svg) rings are shared. Preserve the open center in a layered treatment. When content expands or translates beyond the proof height, let the content area grow and keep the die details at their native optical scale.

The exact proof uses a 1.45 px stock-edge offset. The edge layers carry a Figma drop shadow with a 16 px radius, 9 px downward offset and approximately 28% opacity. The 512 × 804 px master PNG includes shadow bounds around the 480 × 772 px artifact. Use the artifact dimensions for layout.

## States and behavior

| State | Layout intent | Existing behavior and constraints |
| --- | --- | --- |
| Collapsed, verdict pending | Show the metadata and chosen TODOs, then the attached decision stub. | Keep the actual selected track indicators and the current pending verdict state. Exports remain accessible. |
| Evidence expanded | Reveal observed facts, provenance, path and line, then marked hypotheses. Keep the source anchored and both categories readable. | Use the populated dossier. The archive record is the packet’s local content reference for the proposed expansion. |
| Re-entry notes open | Show available launch, test and environment hints and the next verifiable step. | Use real dossier values and the current missing-data strings. |
| Verdict selected | Keep the selected label and the same export group. Show the optional local note and current feedback. | **Restore in Kiro** can bring daylight and reopens the line. **Archive** leads to a calm night. **Leave Unfinished** keeps its distinct night outcome. The verdict and optional note persist locally. Selection does not execute Kiro or change download availability. |
| Secondary exports open | Keep the existing file options together in an announced disclosure near the primary export. | Current actions copy or download the full Markdown pack, download individual spec Markdown files, download the optional JSON hook and export the archive card. The v1 hook is disabled by default. |
| Detached stub | The R2 proof shows the receipt and stub as separate objects. Keep evidence and decision legible if a later implementation adopts detachment. | A visual proposal. Selecting a verdict must preserve the current product outcome and access to evidence and exports. |
| Missing data, save failure or clipboard fallback | Use explicit status text and keep usable controls available. Provide a stable place for feedback. | Honor current messages and fallbacks. The Markdown downloads remain the fallback for blocked clipboard access. |
| Mobile and reduced motion | Reflow choices as rows, preserve reading inset, and use a scrollable content region as needed. Keep the Close target visible. Use a direct change or short opacity transition under reduced motion. | Preserve keyboard access, existing close and return behavior, visible focus and native semantics. The proof's 98 × 44 px Close target is a reference measurement. |

## BOUNDARY specimen

- Trading Lab (boundary), bundled repository snapshot at `8437e29`, last commit `2026-08-04`. The proof’s 113 days dormant is specific to the capture. Read date-derived values from the current dossier.
- 909 known files, 40 sampled, 97 local imports. The snapshot includes TODOs at `src/main.py:294` (“Implement report generation”) and `src/main.py:280` (“Implement walk-forward validation”).
- Observed at line 294. The command prints “Report generation not yet implemented” and returns 0. Hypothesis, unconfirmed. A zero return on the unimplemented command may mask missing verification in automated runs.
- Existing re-entry check is `uv run pytest`. The proof uses both TODO tracks as selected. Selection and evidence should come from the actual dossier when implemented.

[BOUNDARY source](../../../src/gardenos/presets.ts) · [Verdicts](../../../src/gardenos/story.ts) · [Current UI and export handlers](../../../src/gardenos/main.ts) · [Export format](../../../src/gardenos/kiro-export.ts)
