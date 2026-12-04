<p align="left">
  <img src="./docs/brand/identity-packet/assets/wordmark/silicon-dreams-horizontal.svg" alt="Silicon Dreams" width="420" />
</p>

# Archive of Unfinished Things

> **Recovered, not repaired.**  
> **A place for things you almost made.**
>
> Kiroween 2026 · **Costume Contest**  
> **Live App:** <https://silicon-dreams.comandu.tech/> (fallback: <https://silicon-dreams-six.vercel.app/>)  
> **Direct Dossier:** `https://silicon-dreams.comandu.tech/?repo=owner/name` · **Repository:** <https://github.com/PA-Analytics/silicon-dreams-archive>

Abandoned repositories rarely die because the code was bad. They die because **re-entry hurts**: months later you forget which module sits at the center, how the project was meant to start, and which unfinished `TODO` or stub stopped the work.

**Silicon Dreams** turns any forgotten project—a public GitHub repository, a local folder read strictly inside your browser, or one of three bundled repository snapshots—into an interactive 1997 WebGPU/Three.js terminal and floating-island archive, then exports a concrete **Kiro Revival Pack** (`requirements.md` in EARS format, `design.md`, `tasks.md`, and a disabled-by-default `v1` hook) so you can decide whether to resume, archive, or leave the work open.

Silicon Dreams **never repairs repositories automatically** and **never fabricates memories**. It recovers observable traces, labels interpretations as unconfirmed hypotheses, and hands the investigation to you and Kiro.

---

## The Archive Experience

| 1. Cabin & GardenOS Terminal | 2. Reception & Vera |
| :---: | :---: |
| ![Cabin wide establishing shot with GardenOS CRT](./docs/images/cabin-wide.png) | ![Vera in the fluorescent Reception corridor](./docs/images/vera-corridor.png) |
| Connect via a public GitHub URL, a local folder, or the `BOUNDARY` / `TRAZO` / `Sentinel [DEMO]` presets. | Step through the CRT glass into an office corridor where Vera cites your repository's latest commit or open line. |

| 3. Floating Island & Trace Loupe | 4. Channel B & Nightfall |
| :---: | :---: |
| ![Floating island desk with repository map, Trace Loupe, and CRT import graph](./docs/images/trace-loupe.png) | ![Channel B television showing recovered TODO track and next steps](./docs/images/channel-b.png) |
| Inspect the live import graph, sampled metrics, and the active `file:line` trace before the signal diverts across the lawn. | Tune Channel B on the television to step through real `TODO`/`FIXME` tracks and toggle which ones enter your Kiro spec (`R`). |

| 5. Lit Tower Tunnel & Verdicts | 6. Dawn & Closing Record |
| :---: | :---: |
| ![Night island with Vera waiting inside the lit tower tunnel](./docs/images/night-island.png) | ![Closing record over dawn island reading Recovered, not repaired](./docs/images/closing-record.png) |
| Meet Vera at the illuminated tower threshold when night falls over the island and Archive Seraph appears. | File your verdict—**Restore in Kiro**, **Archive**, or **Leave Unfinished**—and export the Revival Pack or Archive Card. |

---

## Quick Dossier (Zero-GPU / Direct Access)

![Quick Dossier Claim Ticket for sindresorhus/slugify showing Observed vs Hypothesis rails](./docs/images/quick-dossier.png)

WebGPU is never required to inspect a repository. Press `Tab`, click **Quick Dossier (No 3D)**, or open `?repo=owner/name` directly to mount the **Claim Ticket** dossier immediately—even in headless environments or browsers without WebGPU.

- Inspect repository inventory, dormancy, commits, import links, and `TODO`/`FIXME` tracks.
- Toggle individual tracks for Kiro triage, write a local **Creator Note**, choose a verdict, and download the full **Kiro Revival Pack** or **Archive Card**.

---

## How Repository Evidence Is Collected & Represented

Silicon Dreams parses repositories read-only inside the browser (via the GitHub REST API + `raw.githubusercontent.com`, or the browser File API for local folders):

1. **Inventory & Ranking:** Scans eligible text/code/manifest files while excluding `.env` secrets, key files (`.pem`, `.key`, `.p12`, `.pfx`), and build folders (`node_modules`, `.git`, `dist`, `target`). Source-code `TODO`, `FIXME`, `HACK`, `XXX`, and stub markers (`todo!()`, `unimplemented!()`, `NotImplementedError`) are ranked above documentation notes.
2. **Import Graph (`src/gardenos/repo-graph.ts`):** Parses local `import`/`require`/`from`/Go package edges across JS/TS, Python, Rust, and Go, strictly separating **derived local import links** from structural folder fallback links and keeping `knownTotalFiles` distinct from `sampledFiles`.
3. **Re-Entry Notes (`src/gardenos/ingest.ts`):** Reads `package.json`, `Cargo.toml`, `go.mod`, `pyproject.toml`, `requirements.txt`, `Makefile`, `Dockerfile`, and `.env.example` to extract declared launch/test commands and environment variable names—explicitly labeled **unverified** because Silicon Dreams never executes target code.

### Observed vs. Hypothesis (Epistemic Discipline)

Every surface—the Trace Loupe, Channel B, the Claim Ticket, the Closing Record, and every exported Markdown file—maintains a strict visual and structural boundary:

- **Observed (solid rail):** Exact file paths, `file:line` markers, verbatim code excerpts, git commit hashes, and manifest scripts actually read. Missing history or context is declared explicitly rather than guessed.
- **Hypothesis (unconfirmed) (hatched rail):** Tentative re-entry framing derived from observations, explicitly prefixed `Hypothesis (unconfirmed)`.
- **Creator Note (Bone paper block):** Optional note written by the visitor, persisted strictly locally in `localStorage` (`sd_memory_v1:<projectId>`) and never styled as repository evidence or turned into synthetic tasks.

---

## The Kiro Revival Pack & Continuing in Kiro

When you export from the Claim Ticket or Closing Record, Silicon Dreams generates a ready-to-save investigation kit targeting `.kiro/specs/revive-<slug>/`:

| Export File | Contents |
| :--- | :--- |
| `kiro-revival-<slug>.md` | Complete combined Revival Pack (Observed facts, unconfirmed Hypothesis, Creator Note, EARS criteria, Architecture, Tasks, and disabled Hook). |
| `requirements.md` | EARS acceptance criteria (`WHEN ... THE SYSTEM SHALL ...`) scoped to the `TODO`/`FIXME` tracks you selected, plus clearly labeled unverified manifest commands. |
| `design.md` | Hub module, graph coupling counts, top connected modules, redacted environment hints, inspected commits, and code context snippets. |
| `tasks.md` | Actionable first-step checklist starting from the selected `file:line` markers. |
| `revival-check.json` | Optional Kiro `v1` hook (`PostTaskExec`, **`enabled: false` by default**, shell-inert checked) so nothing runs automatically before you review it. |
| `ARCHIVE_CARD-<slug>.md` | Non-destructive preservation record when archiving a project without reactivation tasks. |

### Continuing the Investigation in Kiro

1. Save the downloaded files into `.kiro/specs/revive-<slug>/` (and optionally `.kiro/hooks/revival-check.json`) inside your target repository.
2. Open the repository in **Kiro IDE** or **Kiro CLI**.
3. Ask Kiro in read-only mode to inspect the Revival Pack and confirm the cited `file:line` markers against the actual source files before running or editing anything.

---

## How Kiro Contributed to Building Silicon Dreams

Every `.kiro/` artifact used to build and govern Silicon Dreams ships in this repository:

- **Steering ([`.kiro/steering/silicon-dreams-v12.md`](./.kiro/steering/silicon-dreams-v12.md)):** Standing rules enforcing Observed vs. Hypothesis vs. Creator Note separation, fixed Three.js day/night light rigs, non-blocking Direct Dossier access, honest `localStorage` failure reporting, and safe Markdown/hook escaping.
- **Spec-Driven Development ([`.kiro/specs/revival-dossier/`](./.kiro/specs/revival-dossier/)):** EARS requirements, architecture design, and implementation tasks governing ingestion, graph fidelity, and Revival Pack generation.
- **Agent Hooks ([`.kiro/hooks/gardenos-regression.json`](./.kiro/hooks/gardenos-regression.json)):** Kiro `v1` hooks running `npm test` on `PostTaskExec` and `npx tsc --noEmit` on `PostFileSave`.
- **Custom Agent ([`.kiro/agents/revival-auditor.json`](./.kiro/agents/revival-auditor.json)):** Read-only auditor verifying epistemic honesty and zero-GPU compliance.
- **Verified Kiro CLI Evidence ([`docs/KIRO_DEVELOPMENT_EVIDENCE.md`](./docs/KIRO_DEVELOPMENT_EVIDENCE.md)):** Includes SHA-256 verification of the Trace Loupe modules (`holo-layout.ts`, `hologram-desk.ts`, `crt-canvas.ts`, `finale.ts`) from Kiro session `sess_1d531978` and a real read-only Kiro CLI 3.8.0 inspection of an exported `BOUNDARY` Revival Pack.

![Kiro development session Trace Loupe SHA256 verification](./docs/images/kiro-session-evidence.png)

---

## Architecture Overview

```text
gardenos.html / index.html
  └─ src/gardenos/main.ts        Zero-GPU Claim Ticket + Direct Dossier mount FIRST, then WebGPU 3D loop
       ├─ ingest.ts              GitHub REST + raw sampling, local Folder File API, manifest & TODO extraction
       ├─ repo-graph.ts          Local import parser (JS/TS/Py/Go/Rust) vs folder fallback graph
       ├─ presets.ts             Bundled SNAPSHOT (boundary, trazo) & DEMO (sentinel-lab) fixtures
       ├─ kiro-export.ts         Secret redaction, Markdown/JSON escaping, EARS/Design/Tasks/Hook/Archive export
       ├─ claim-ticket.ts        T1 Tratteggio Claim Ticket receipt/stub renderer & live dormancy math
       ├─ dossier-evidence.ts    Observed / Hypothesis / Creator Note DOM slot renderer
       ├─ story.ts               State machine: Reception -> Island Day -> Trace Loupe -> Channel B -> Night -> Verdict
       ├─ crt-canvas.ts          512x384 procedural CRT graph, Trace Loupe, Repo Map plate, & TV Channel B textures
       ├─ hologram-desk.ts       Desk hologram meshes, signal diversion beam, and dial station animations
       ├─ reception.ts           Fluorescent corridor & Vera encounter choreography
       ├─ island.ts              Floating island scene, Archive Seraph, tunnel Vera, Day <-> Night rig
       └─ finale.ts              Closing record ("Recovered, not repaired.") & Kiro Revival Pack handoff
```

---

## Installation & Local Development

### Requirements

- **Node.js 22+** (uses native `--experimental-strip-types` for `npm test`)
- **Modern browser** (Chrome/Edge recommended for WebGPU 3D; **Direct Dossier works in any modern browser without WebGPU**)

### Install & Run

```bash
npm ci
npm run dev
```

Open `http://localhost:5186/` (serves GardenOS directly) or jump straight to a public GitHub repository's Direct Dossier:

```text
http://localhost:5186/?repo=owner/name
```

### Tests & Production Build

```bash
npm test
npm run build
npm run preview
```

---

## Limitations & Scope

- **Recovered, not repaired:** Silicon Dreams inspects repositories read-only and drafts Kiro investigation specs; it never runs your build/tests, never edits your files, and never verifies whether a declared manifest command succeeds on your machine.
- **Unauthenticated GitHub API limits:** Public GitHub scans from the browser are subject to GitHub's unauthenticated rate limit (`60` requests/hour per IP) and sample up to `4` manifests and `10` ranked source files per repository.
- **Private repositories:** Private repositories cannot be read without authentication; use **Local Folder** mode in the Claim Ticket or Login CRT to inspect private codebases strictly in-browser without uploading anything.
- **WebGPU fallback:** Environments without WebGPU support fall back gracefully to the pre-3D Direct Dossier (`bootFallback` / `Quick Dossier`), preserving full repository ingestion and Kiro Revival Pack export.

---

## License & Third-Party Notices

- Code: [MIT License](./LICENSE)
- Dependencies, Draco decoder, and SIL OFL 1.1 fonts: [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)

---

*A place for things you almost made.*
