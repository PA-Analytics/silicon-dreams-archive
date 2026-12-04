<p align="left">
  <img src="./docs/brand/identity-packet/assets/wordmark/silicon-dreams-horizontal.svg" alt="Silicon Dreams" width="420" />
</p>

# Archive of Unfinished Things

> **Recovered, not repaired.**  
> **A place for things you almost made.**  
> Kiroween 2026 · **Costume Contest**

**Live Demo (WebGPU 3D):** <https://silicon-dreams.comandu.tech/> *(Vercel fallback: <https://silicon-dreams-six.vercel.app/>)*  
**Quick Dossier (Zero-GPU / Direct Access):** <https://silicon-dreams.comandu.tech/?repo=sindresorhus/slugify> *(any public repo via `?repo=owner/name`)*  
**Demo Film:** <https://youtu.be/nV1VrwPq7SI> · **Development Article:** [Building a World for Unfinished Software with Kiro](https://dev.to/pablo_cesar_35bbabe78ce40/building-a-world-for-unfinished-software-with-kiro-1mg9)  
**Public Repository:** <https://github.com/PA-Analytics/silicon-dreams-archive>

![Silicon Dreams floating island with GardenOS desk, rainbow, and tower doorway](./docs/images/island-hero.png)

Abandoned repositories rarely die because the code was bad. They die because **re-entry hurts**: months later you forget which module sits at the center, how the project was meant to start, and which unfinished `TODO` or stub stopped the work.

**Silicon Dreams** turns any forgotten project—a public GitHub repository, a local folder read strictly inside your browser, or one of three bundled repository snapshots—into an interactive 1997 WebGPU/Three.js terminal and floating-island archive, then exports a concrete **Kiro Revival Pack** (`requirements.md` in EARS format, `design.md`, `tasks.md`, and a disabled-by-default `v1` hook) so you can decide whether to resume, archive, or leave the work open.

Silicon Dreams **never repairs repositories automatically** and **never fabricates memories**. It recovers observable traces, labels interpretations as unconfirmed hypotheses, and hands the investigation to you and Kiro.

### Demo Video

[![Silicon Dreams — The Line Went Quiet | Kiroween 2026](https://img.youtube.com/vi/nV1VrwPq7SI/maxresdefault.jpg)](https://youtu.be/nV1VrwPq7SI)

Watch **Silicon Dreams — The Line Went Quiet (2:40)** on YouTube: <https://youtu.be/nV1VrwPq7SI>

---

## Try It in 90 Seconds

1. **Open the live app:** Visit <https://silicon-dreams.comandu.tech/> (no account required; if your environment lacks WebGPU, press **`Tab`** or open [**Quick Dossier**](https://silicon-dreams.comandu.tech/?repo=sindresorhus/slugify) immediately).
2. **Connect `BOUNDARY`:** On the cabin Login CRT, select the **`BOUNDARY`** preset (`909` files, `40` sampled modules, `97` import edges) and choose **Connect**.
3. **Follow the trace to the island:** Walk past **Vera** in the Reception corridor onto the floating island, inspect the **Trace Loupe** at the CRT desk (`src/main.py:294` — `# TODO: Implement report generation`), and flip **Channel B** on the television (`R` toggles tracks for your Kiro spec).
4. **File a verdict & export:** When night falls and **Archive Seraph** appears, meet Vera at the lit tower tunnel, choose **Restore in Kiro**, and download the **Kiro Revival Pack**—ready to drop into `.kiro/specs/revive-<slug>/`.

---

## How Kiro Built Silicon Dreams

Silicon Dreams was built, governed, and verified using Kiro CLI, steering rules, EARS specs, a read-only auditor agent, and automated tests (`134` passing):

- **Trace Loupe & Workstation Modules (`sess_1d531978`):** In recorded Kiro CLI session `sess_1d531978-a0ee-4077-b5d1-e4e864d4bfad`, Kiro authored the island workstation's Trace Loupe, Channel B, and Closing Record flows across `holo-layout.ts`, `hologram-desk.ts`, `crt-canvas.ts`, and `finale.ts`. Independent SHA-256 checks in [`docs/KIRO_DEVELOPMENT_EVIDENCE.md`](./docs/KIRO_DEVELOPMENT_EVIDENCE.md) match the shipped files byte for byte.
- **Steering & EARS Specifications:** [`.kiro/steering/silicon-dreams-v12.md`](./.kiro/steering/silicon-dreams-v12.md) and [`.kiro/specs/revival-dossier/`](./.kiro/specs/revival-dossier/) enforce Observed vs. Hypothesis vs. Creator Note boundaries, fixed Three.js day/night light rigs, zero-GPU Direct Dossier priority, honest `localStorage` error reporting, and shell-inert exports.
- **Custom Auditor & Read-Only Kiro CLI 3.8.0 Session:** [`.kiro/agents/revival-auditor.json`](./.kiro/agents/revival-auditor.json) audits epistemic honesty, and a recorded read-only `kiro-cli` 3.8.0 run (`--trust-tools=fs_read,grep,glob`) opened an exported `BOUNDARY` Revival Pack, accurately summarized `src/main.py:294`, noted that it had not opened `src/main.py` itself, and left exported hooks disabled.
- **Configured Hooks vs. Executed Hooks:**
  - *Configured in repository:* [`.kiro/hooks/gardenos-regression.json`](./.kiro/hooks/gardenos-regression.json) defines two official Kiro `v1` hooks—`PostTaskExec` (`npm test`) and `PostFileSave` (`npx tsc --noEmit` on `src/gardenos/*.ts`). Every exported Revival Pack also generates `revival-check.json` (`PostTaskExec`, **`enabled: false`** by default).
  - *Actually executed during development and release:* During release engineering, an invalid earlier `PostTaskExecution` trigger name was corrected to `PostTaskExec`. The recorded Kiro CLI 3.8.0 sessions ran in read-only mode (`--trust-tools=fs_read,grep,glob`) without triggering hooks automatically, so the **`134` passing tests** (`npm test`) and clean TypeScript/Vite build (`npm run build`) were executed and verified directly from the shell rather than claimed as automatic hook runs.
- **Kiro Crew Film Motion Graphics & Write-Up:** Kiro Crew generated and refined After Effects ExtendScript motion graphics (`MG01`, `MG02`, `MG03`, `MG07` in isolated headless builds, including the Tratteggio SVG Non-Zero fill rule fix) and editorial compositing into the final 1080p60 film and editable master project—documented with production log evidence in [`docs/KIRO_DEVELOPMENT_EVIDENCE.md`](./docs/KIRO_DEVELOPMENT_EVIDENCE.md) and the DEV Community article [*Building a World for Unfinished Software with Kiro*](https://dev.to/pablo_cesar_35bbabe78ce40/building-a-world-for-unfinished-software-with-kiro-1mg9).

![Kiro development session Trace Loupe SHA256 verification](./docs/images/kiro-session-evidence.png)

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

### Verification (`134` Passing Tests & Production Build)

```bash
npm test      # Runs 134 unit & integration tests (last verified: 134/134 pass)
npm run build # Runs tsc --noEmit && vite build
npm run preview
```

---

## Limitations & Scope

- **Recovered, not repaired:** Silicon Dreams inspects repositories read-only and drafts Kiro investigation specs; it never runs your build/tests, never edits your files, and never verifies whether a declared manifest command succeeds on your machine.
- **Unauthenticated GitHub API limits:** Public GitHub scans from the browser are subject to GitHub's unauthenticated rate limit (`60` requests/hour per IP) and sample up to `4` manifests and `10` ranked source files per repository.
- **Private repositories:** Private repositories cannot be read without authentication; use **Local Folder** mode in the Claim Ticket or Login CRT to inspect private codebases strictly in-browser without uploading anything.
- **WebGPU fallback:** Environments without WebGPU support fall back gracefully to the pre-3D Direct Dossier (`bootFallback` / `Quick Dossier`), preserving full repository ingestion and Kiro Revival Pack export.

---

## Pre-Existing Work & Development Timeline Disclosure

All Silicon Dreams application code, shaders, Blender `.glb` scenes, characters, `.kiro/` artifacts, and film motion assets shipped in this repository were developed **during the Kiroween 2026 submission window (October 30 – December 4, 2026)**—verified in historical commit records from November 10/11 (`76d0063f5f`), November 12–14 (`eee07f59f2`, `40c65a8851`), November 18–25 (`249ad15`, `e3db13d`, `d7fd401`, `0b84c63`), and December 1–4 (`sess_1d531978` through final release). See [`docs/DEVELOPMENT_TIMELINE.md`](./docs/DEVELOPMENT_TIMELINE.md) for full commit dates, milestones, and provenance audit notes.

To distinguish earlier in-hackathon prototypes from genuinely pre-existing material:

- **Built During Kiroween 2026 (Including Earlier In-Hackathon Prototypes):**
  - Core WebGPU/Three.js scenes and shaders (`clouds-v1.glb`, `silicon-dreams-v1.glb`, `night-extras-v1.glb`, `src/shaders/materials.ts`, `noise.ts`, `sky.ts`) authored during the November 11–14 prototype phases, followed by character GLBs (`ArchiveSeraph.glb`, `TelephoneOperator.glb`, `Witness.glb` on November 18) and `gardenos-v03.glb` / `reception-v01.glb` on November 19.
  - The GardenOS browser ingestion & secret-excluding scanner, JS/TS/Py/Go/Rust local import graph, Observed vs. Hypothesis epistemic model, Trace Loupe, Channel B, Claim Ticket, Closing Record, zero-GPU Direct Dossier, Kiro Revival Pack exporter with secret redaction and shell-inert hooks, `.kiro/` specs/steering/hooks/auditor, and the `134`-test suite (November 21 – December 4).
- **Genuinely Pre-Existing Material (Reused Strictly as Sample Data or Open-Source Tooling):**
  - **`BOUNDARY` & `TRAZO` Bundled Repository Snapshots (`src/gardenos/presets.ts`, `public/demos/trazo/*`):** Static read-only metadata snapshots extracted from two older independent projects—`Trading Lab` (`boundary`, snapshot commits `2026-07-29` to `2026-08-04`) and `quest-map-prototype` (`trazo`, August 2026 screenshot/metadata)—reused strictly as offline demonstration inputs inside GardenOS (`Sentinel [DEMO]` is synthetic).
  - **Third-Party Open-Source Dependencies & Fonts:** `three`, `@types/three`, Google Draco (`public/draco/*`), `vite`, `typescript`, `Schibsted Grotesk`, and `Fragment Mono` (`public/fonts/`), itemized in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

---

## License & Third-Party Notices

- Code: [MIT License](./LICENSE)
- Dependencies, Draco decoder, and SIL OFL 1.1 fonts: [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)

---

*A place for things you almost made.*
