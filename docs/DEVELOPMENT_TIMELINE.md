# Silicon Dreams — Verified Development Timeline & Asset Provenance

**Submission Window:** Kiroween 2026 (October 30 – December 4, 2026)  
**Verified Release Repository:** <https://github.com/PA-Analytics/silicon-dreams-archive>  
**Source Historical Repositories Audited:** `silicon-dreams-3d` (branches `main`, `exp/threert-ab`, `exp/motions`, `prod-web`, `prod-web2`; tag `pre-reorg-20261114`), `silicon-dreams-gardenos` (`main`, `island-visual-overhaul`), `silicon-dreams` (`main`), and published GitHub history under `PA-Analytics`.

All Silicon Dreams 3D scenes, characters, shaders, GardenOS web application code, `.kiro/` artifacts, and film motion assets shipped in this release were built **within the Kiroween 2026 submission window** (verified from November 10, 2026 CST / November 11, 2026 UTC through December 4, 2026). Only the external sample repository snapshots (`BOUNDARY` and `TRAZO`), standard open-source libraries/decoders, and SIL OFL fonts predate the hackathon.

---

## 1. Chronological Milestone & Asset Creation Timeline

Original commit hashes and author/commit timestamps below are preserved verbatim from the historical repositories without rewriting history:

| Date (Local CST / UTC) | Commit / Ref | Repository | Verified Deliverable / Asset Provenance |
| :--- | :--- | :--- | :--- |
| **2026-11-10 22:26:21 -0600** *(2026-11-11 04:26:21 UTC)* | `76d0063f5f` (`76d0063`) | `silicon-dreams-3d` *(private archive)* | Initial workspace scaffold (`chore(workspace): scaffold silicon-dreams-3d benchmark lane`). Copied 8 non-runtime art-direction reference stills (`references/01`–`08`) and prompt notes (`higgsfield-prompts.md`, dated `2026-11-10`). Note: references were strictly art-direction only (`shipBinaryFiles: false`). |
| **2026-11-11 00:43 – 22:57 CST** | Local `.blend` authoring (`office-set/`, `experiments/`) | `silicon-dreams-3d` | Earliest on-disk Blender files authored (`blockout.blend`, `scene.blend`, `SILICON_V1.0.blend`, `SILICON_NIGHT_V1.blend`, `silicon_dreams_office_day.blend`). No `.blend` file on disk predates `2026-11-11`. |
| **2026-11-12 19:43:30 -0600** | `c90997a` | `silicon-dreams-3d` | First Blender `.glb` exports and core WebGPU/TSL shaders committed: `public/models/clouds-v1.glb`, `public/models/silicon-dreams-v1.glb`, `src/shaders/materials.ts`, `src/shaders/noise.ts`, `src/shaders/sky.ts`. |
| **2026-11-12 21:44:16 -0600** | `ce4bce6` | `silicon-dreams-3d` | Night lighting extras model exported and committed: `public/models/night-extras-v1.glb`. |
| **2026-11-13 14:46:06 -0600** *(2026-11-13 20:46:06 UTC)* | [`eee07f59f2`](https://github.com/PA-Analytics/silicon-dreams) (`eee07f5` / `ae4cea7`) | `silicon-dreams-3d` & `silicon-dreams` | Weirdcore Win95 Three.js web prototype packaged with mobile HUD layout, Open Graph cards, and Vercel caching headers (`experiments/fable-assisted/threejs/`). Matches earliest commit in `PA-Analytics/silicon-dreams`. |
| **2026-11-14 12:44:20 – 16:39:52 -0600** | `40c65a8851`, `58e71d6`, `fa66cd3`, tag `pre-reorg-20261114`, `856b73f` | `silicon-dreams-3d` | WebP CRT screen textures and lighter `silicon-dreams-v1.glb` (`2.35 MB -> 1.51 MB`); single-pass day/night lighting uniform flip (`14.6 s -> ~1 s`); monorepo refactor moving the Three.js WebGPU app to `apps/web-three`. |
| **2026-11-16 – 2026-11-18 18:03:38 -0600** | `249ad15` | `silicon-dreams-3d` | Character `.blend` builds (`TELEPHONE_OPERATOR*.blend`, `2026-11-16`) exported to runtime GLBs: `public/models/characters/ArchiveSeraph.glb`, `TelephoneOperator.glb`, `Witness.glb`. |
| **2026-11-19 12:56:20 & 14:29:43 -0600** | `e3db13d`, `d7fd401` | `silicon-dreams-3d` | Authored and exported cabin & corridor environments: `public/models/gardenos-v03.glb` and `public/models/reception-v01.glb`. |
| **2026-11-21 13:38 – 19:45 -0600** | `20b0941`, `0b84c63`, `12a7c05` | `silicon-dreams-3d` & `silicon-dreams-gardenos` | GardenOS repository-ingestion architecture, Direct Dossier, bundled `BOUNDARY`/`TRAZO` read-only presets (`src/gardenos/presets.ts`), and initial `.kiro/` steering/spec scaffolding. |
| **2026-11-24 – 2026-11-25** | `d415071`, `0b84c63`..`14de8ea` | `silicon-dreams-3d` & `silicon-dreams-gardenos` | Kiro CLI V3 specs (`sess_4d7a4008`, `sess_d4fe2e85`), `PostTaskExec` hook repair, `revival-auditor` V3 agent, `fast-check` persistence checks, T1 Tratteggio Claim Ticket, and island visual overhaul (Batches A–F). |
| **2026-12-01** | Kiro CLI `sess_1d531978` | `apps/web-three` | Trace Loupe, Channel B, and Closing Record workstation flow implementation (`holo-layout.ts`, `hologram-desk.ts`, `crt-canvas.ts`, `finale.ts`) — verified byte-for-byte via SHA-256. |
| **2026-12-03 – 2026-12-04** | Final release engineering, `9b63333`, `ea7676c` | `silicon-dreams-archive` | Secret redaction & shell-inert hook hardening, `134/134` passing tests, clean public repository release, custom domain deployment (`silicon-dreams.comandu.tech`), read-only Kiro CLI 3.8.0 Revival Pack session (`K01–K04`), Kiro Crew After Effects motion (`MG01–MG03`, `MG07` + Non-Zero fill fix), published YouTube film, and DEV Community article. |

---

## 2. Earlier In-Hackathon Prototypes vs. Pre-Existing Material

To avoid conflating iterative hackathon prototypes with pre-hackathon work:

### Built Entirely During Kiroween 2026 (Oct 30 – Dec 4, 2026)
- **3D Scene & Character Models (`public/models/*.glb`, `public/models/characters/*.glb`):** All five environment GLBs (`clouds-v1.glb`, `silicon-dreams-v1.glb`, `night-extras-v1.glb`, `gardenos-v03.glb`, `reception-v01.glb`) and all three character GLBs (`ArchiveSeraph.glb`, `TelephoneOperator.glb`, `Witness.glb`) were modeled, exported, and committed between **November 11 and November 19, 2026** across earlier in-hackathon Silicon Dreams prototypes.
- **Core WebGPU/TSL Shaders (`src/shaders/*.ts`):** `materials.ts`, `noise.ts`, and `sky.ts` were authored and committed during the **November 12–14, 2026** Three.js WebGPU prototype (`eee07f59f2` / `40c65a8851`), then carried forward into `apps/web-three`.
- **GardenOS Application, Epistemic Pipeline, Tests & Film Motion:** All browser repository scanning (`ingest.ts`, `repo-graph.ts`), T1 Tratteggio UI, Claim Ticket, Direct Dossier, Kiro Revival Pack exporter, `.kiro/` governance artifacts, `134` tests, and film motion compositions (`MG01–MG03`, `MG07`, `SD_MASTER_V06_EDITORIAL.aep`) were developed between **November 19 and December 4, 2026**.

### Genuinely Pre-Existing Material (Reused Only as Demo Fixtures or Standard Tooling)
- **`BOUNDARY` Demo Preset (`src/gardenos/presets.ts`):** Read-only static metadata snapshot (`37` commits, `909` files, `96` Python modules, `97` import edges, commits dated `2026-07-29` to `2026-08-04`) extracted from the independent `Trading Lab` (`boundary`) repository strictly as a offline sample target inside GardenOS.
- **`TRAZO` Demo Preset (`src/gardenos/presets.ts`, `public/demos/trazo/*`):** Read-only static metadata snapshot (`20` commits, `1,406` files, `39` mapped modules, Playwright screenshot dated `2026-08-31`) extracted from the older August 2026 `quest-map-prototype` (`trazo-programs` / `trazo-quest-webmcp`) codebase strictly as an offline sample target inside GardenOS.
- **Open-Source Dependencies & Fonts (`THIRD_PARTY_NOTICES.md`):** `three` (`@types/three`), Google Draco WebAssembly decoder (`public/draco/*`), `vite`, `typescript`, and SIL OFL 1.1 fonts (`Schibsted Grotesk`, `Fragment Mono` in `public/fonts/`).

*(Note: The `sentinel-lab` preset in `src/gardenos/presets.ts` is a synthetic fixture written during GardenOS development and does not come from a prior repository.)*

---

## 3. Unresolved Provenance Gaps (Reported Honestly)

- **`references/01`–`08` Origin Folder Absent on Disk:** Commit `76d0063f5f` (`2026-11-10 22:26:21 -0600`) records that non-runtime art-direction reference stills (`references/01`–`08`) were copied on `2026-11-11` from an earlier sibling directory (`../silicon-dreams/references/`), alongside Higgsfield free-tier prompt rules dated `2026-11-10`. That sibling local directory is no longer present on disk, and public repository `PA-Analytics/silicon-dreams` starts at `2026-11-13T20:46:06Z`. While the owner attests that all Silicon Dreams prototype work began within the Kiroween submission window (October 30 – December 4, 2026) and none of those reference stills ever shipped in the runtime application (`shipBinaryFiles: false`), local disk artifacts prior to `2026-11-10` cannot be independently verified from `silicon-dreams-3d` git history alone.
- **Standalone Public Release Commit History:** `PA-Analytics/silicon-dreams-archive` was published as a clean standalone public release from `apps/web-three` after security sanitization so private workspace orchestration logs and unrelated experiments remain private; complete historical prototype commits reside in the preserved repositories (`silicon-dreams-3d`, `silicon-dreams-gardenos`, `silicon-dreams`).
