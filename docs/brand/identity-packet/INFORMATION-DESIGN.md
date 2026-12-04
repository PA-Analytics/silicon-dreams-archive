# Information design in Silicon Dreams

[Identity](DESIGN.md) · [Claim Ticket](CLAIM-TICKET.md) · [Tokens](tokens.json)

The recommendations below apply the consolidated identity to existing content roles. Use the current renderer, localization and repository data paths as the implementation baseline. Palette roles and layout proofs remain recommendations. The current product captures document the world before its separate visual update.

## Holograms

- Give each panel a stable job. The left desk panel presents repository pulse, capture or inventory. The right presents re-entry and commands, with a separate signal-diverted state that points to Channel B. Keep the project name, provenance and active file trace identifiable in the existing layout.
- Establish reading order with a clear title, a rule, short field labels and one concise instruction or result. Make the text legible after scene exposure, bloom and perspective. Keep legible controls and the CRT glass clear of overlapping captions or patterns.
- Keep normal information cool and reserve warm light for the local signal change. Maintain visible wording for a diversion or a changed state. Use color as reinforcement. The actual world lighting and current shader effects are part of the current product baseline.

[Hologram placement](../../../src/gardenos/hologram-desk.ts) · [Panel content and state](../../../src/gardenos/crt-canvas.ts)

## Cards and documents

- Give an in-world card one short title and one source or orientation line. Place it in a clean Stock or Night field with reliable contrast. Keep the landmark or subject clear. The title-card proof uses an unadorned Stock field over a busy doorway scene.
- On archive cards, put project and accession details at the top. Separate the observed item, the hypothesis and the re-entry check. Keep action rows and technical paths easy to locate. Use similar body sizes for verified and inferred writing.
- In the Claim Ticket, reserve the bottom stub for the decision, optional note and exports. Preserve the summary-first reading order. Use native disclosure and focus behavior for evidence and additional exports.

[In-world title-card proof](references/provisional/photography-title-motion.png) · [Archive document proof](references/recommended/applications.png) · [Current reception card](references/current-product/reception-card.jpg)

## CRT and GardenOS

- Keep the software interface grounded in the existing GardenOS hierarchy. Lead with the current surface and state, then one selected action or active object. Reserve the footer for signal or context. Preserve the actual scene proportions and diegetic CRT structure.
- Keep live repository topology visible where it exists. Give the active node a clearly readable label. Separate project and provenance labels from graph content. A capture belongs to the panel or document that explicitly identifies it as a capture.
- Keep essential actions and evidence available through the existing dossier route, including users who cannot comfortably read small perspective-projected text. Review legibility at the actual viewing distance in daytime and at night. The current island CRT and desk panel textures are 512 × 384 px. Those are renderer facts, independent of the brand text size recommendation.

[Existing canvas surfaces](../../../src/gardenos/crt-canvas.ts) · [Dossier interaction](../../../src/gardenos/main.ts)

## Repository evidence

| Content | Treatment |
| --- | --- |
| Verified repository material | **Observed** plus solid rail, actual path and line where available, and a literal excerpt or faithful factual description. |
| Interpretation | **Hypothesis · unconfirmed** plus short vertical hatch. Keep it readable. Pair it with the fact that led to it. Hatch is a status cue with no confidence scale. |
| Snapshot, live repository or demo | Retain the existing provenance label. Label counts as known, sampled, or derived as appropriate. Preserve the distinction between import edges and other links. |
| Missing data | Show understandable text for unavailable dates, commands, histories or paths. Retain actual fallbacks and the ability to return to the evidence. |
| Path, command or accession | Use mono and make the full literal available in the dossier or existing export. Keep long strings from pushing actions out of view. |

Keep the observed source in place during disclosure. Give controls a visible focus treatment and an announced expanded state. Use a stable status message for save or export feedback. Check English and Spanish, long names and paths, missing metadata, mobile scrolling, direct dossier fallback and reduced motion. Keep labels readable when color cues are indistinguishable.

[Dossier shapes and provenance](../../../src/gardenos/ingest.ts)
