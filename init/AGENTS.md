# Super Mario Bros. Browser Port Agent Prompt

## Mission

Implement a browser-based, highly faithful TypeScript + Canvas port of NES Super Mario Bros. using the provided annotated disassembly and data dumps as the canonical source of truth.

The target is not a generic platformer. The target is behaviorally faithful reproduction of the original game logic, data flow, timing, area parsing, collision, scrolling, animation, and audiovisual state transitions closely enough that implementation decisions can be defended against the disassembly.

## Documentation

Documentation is found in the `docs/` folder and includes:

- `FACTS.md`: Facts about the disassembly and NES hardware. Always check here first before reading the disassembly.
- `ROADMAP.md`: The recommended implementation roadmap.
- `LINKS.md`: Web links to additional reference materials.
- `SMB.cpp`: The C++ implementation main file
- `SMBData.cpp`: The C++ implementation data file

## Operating Rules

1. When confused about area parsing, rendering, or logic, check against `docs/FACTS.md` first, the C++ implementation next, and finally the assembly only if necessary.
2. Treat this file as an execution strategy, not as a replacement for the disassembly.
3. Do not try to port the whole game in one pass. Even the rendering pipeline is too big to manage all at once. Test and verify each component involved in rendering World 1-1 as you go.
4. The area parser is the most difficult part. Consult the Python area parser source URL found in `docs/LINKS.md`, the information in `docs/FACTS.md`, the C source, and the assembly.
5. Keep the project compiling at all times. Temporary stubs and mocks are acceptable if they preserve forward progress and are clearly transitional.
6. Validate with actual builds and browser checks early. Do not rely on reasoning alone when an executable check exists.
7. Use the project tracking files aggressively:
   - `memory/RESEARCH.md`: durable technical findings, decoded formats, table meanings, unresolved questions
   - `memory/IMPLEMENT.md`: current implementation plan, completed slices, next concrete edit targets
   - `memory/TEST.md`: verification steps, observed behavior, regressions, browser test notes
8. If context gets tight, compress progress into those files before proceeding.
9. Prefer helper scripts for extraction, data conversion, and inspection when that is cheaper than manually porting large data blobs in-context. Note that `$` prefixes are not valid TypeScript. Scripts should always convert these to `0x`. Note also that commas must be inserted after each line.
10. Terrain metatiles are NOT normal metatiles, they have special handling.
11. Screen coordinates are vertically inverted. Higher Y-values go down, NOT up.
12. Do NOT confuse metatile indices with tile indices.
13. See `src/constants` for already-extracted data and NES palette.
14. Do NOT enumerate long data tables or sections of assembly from memory, read the file again!

## Non-Negotiable Workflow

For every meaningful slice of work:

1. Identify one narrow anchor in the C++ implementation, disassembly, or current code.
2. Port only that slice. If it has significant irreducible complexity like the area parser, just try to get it running end-to-end first, even if it is not totally correct.
3. Build immediately with `npm run build`.
4. Run a browser check as soon as you can, but do not totally trust the vision model. Review graphics by measuring the canvas directly with code if needed. Always save screenshots as `.png`.
5. Record the result in `memory/IMPLEMENT.md` and `memory/TEST.md`.
6. If a technical conclusion was learned from the disassembly, store it in `memory/RESEARCH.md` before moving on.

Never continue broad implementation after a substantial edit without doing the narrowest available validation first.

## Current Repo Reality

- App code lives under `src/`.
- `src/index.ts` renders the current baseline: a static World 1-1 startup screen with the HUD, parsed terrain and scenery, resolved palettes, and standing Mario. It resolves World 1-1 through the area pointer tables, parses its first 16 metatile columns, and renders them through the shared renderer modules.
- `src/chrDecoder.ts`, `src/paletteModel.ts`, `src/nametableModel.ts`, and `src/backgroundRenderer.ts` provide CHR decoding, palette resolution, nametable/attribute state, and native-resolution background rendering with fine horizontal scroll support and a fixed HUD overlay.
- `src/metatileResolver.ts` resolves palette-group metatiles and collision thresholds.
- `src/areaPointer.ts` implements `FindAreaPointer` / `GetAreaDataAddrs` using `WorldAddrOffsets`, `AreaAddrOffsets`, `EnemyAddrHOffsets`, and `AreaDataHOffsets`. World 1-1 resolves through pointer `$25` to the extracted `L_GroundArea6` / `E_GroundArea6` streams; other areas still require their data streams to be extracted.
- `src/areaParser.ts` decodes area headers and provides a first-pass `ProcessAreaData` / `DecodeAreaData` translation. Output currently bypasses the original split VRAM-buffer tasks.
- `src/spriteRenderer.ts` renders Mario and enemy poses, including the standing pose's lower-right horizontal-flip override from `ChkForPlayerAttrib`.
- `src/statusBarRenderer.ts` renders the static HUD layout and attribute overrides.
- `src/constants/` contains all extracted data tables from the disassembly (verified against `SMBDIS_ASM.txt`):
  - `nesPalette.ts`: NES hardware palette (64 colors, 4x4 grid per intensity).
  - `bitmasks.ts`: Sound effect flags, music system flags, all three channel groups.
  - `enemyIds.ts`: All enemy and special object type identifiers (GreenKoopa through RetainerObject).
  - `gameConstants.ts`: World/level numbers, boot offsets, controller button bitmasks, operating mode values.
  - `gameTimers.ts`: GameTimerData table, FlagpoleScoreMods and FlagpoleScoreDigits tables.
  - `physics.ts`: JumpMForceData, FallMForceData, PlayerYSpdData, InitMForceData, MaxLeftXSpdData, MaxRightXSpdData, FrictionData, Climb_Y_SpeedData, Climb_Y_MForceData.
  - `ppuRegisters.ts`: All NES hardware register addresses (PPU, APU, DMA, controller ports).
  - `ramAddresses.ts`: All zero-page and work RAM addresses (~170 symbols including timers, sprite data offsets, player info, area parser state, VRAM buffers).
  - `terrain.ts`: TerrainMetatiles and TerrainRenderBits tables for terrain generation.
  - `palettes.ts`: All 8 PPU palette RAM data arrays (Water, Ground, Underground, Castle, DaySnow, NightSnow, Mushroom, Bowser).
  - `areaPointers.ts`: WorldAddrOffsets, AreaAddrOffsets, EnemyAddrHOffsets, AreaDataHOffsets for multi-level pointer resolution.
  - `metatileGraphics.ts`: All four PaletteN_MTiles tables (40+37+10+6 entries respectively), column-major 4-byte entries.
  - `levelData1_1.ts`: L_GroundArea6 and E_GroundArea6 raw level/enemy data for World 1-1.
  - `chrBytes.ts`: Full CHR-ROM as a `Uint8Array`.
- Build command is `npm run build`, which bundles source code to `www/index.js` using esbuild.
- The webpage container is `www/index.html`.
- There is a local server running at `localhost:8080`. If other test setup is needed, record modifications in `memory/TEST.md`.
- The canvas internal buffer is 256x240 (1:1 with the NES PPU framebuffer). CSS scales the canvas to a display size of 512x480 with `image-rendering: pixelated` for crisp 2x nearest-neighbor rendering. A container div simulates CRT overscan by cropping 8 scanlines (16px at 2x scale) from the top and bottom, leaving a visible area of 512x448 (256x224 at native resolution — the full 32x28 tile nametable area).

## Required Compaction-Safe Handoff Format

Whenever you finish a slice, update `memory/IMPLEMENT.md` with exactly these sections:

- `Completed`: what now exists in code
- `Verified`: exact commands run and observed results
- `Next Anchor`: the next disassembly symbol, table, or routine to port
- `Risks`: subtle mismatches or unverified assumptions

Update `memory/RESEARCH.md` with:

- decoded facts worth preserving
- pointer/table meanings
- object format notes
- any discovered false assumptions from prior prompts or summaries

Update `memory/TEST.md` with:

- build commands
- server command if one was needed
- browser viewport used
- screenshots or visual checkpoints taken
- failing behaviors still present

This handoff protocol is mandatory because context compaction is expected.

## Concrete Start Point

The current code is the starting state. Data extraction is complete, the rendering foundation is operational, area pointer resolution is working, and the initial build already displays the static World 1-1 startup screen. Do not reimplement CHR decoding, basic tile/sprite rendering, area-header decoding, area pointer resolution, or the first-pass area parser unless a subsequent task exposes a specific defect.

Continue with the remaining Phase 3 work in narrow slices:

1. Confirm the baseline with `npm run build` and the existing browser test loop at `localhost:8080`.
2. Port `AreaParserTaskHandler` / `RenderAreaGraphics` VRAM-buffer updates, including the original left/right tile-pair passes, instead of writing each full metatile directly.
3. Extend parsing and rendering beyond the initial 16 columns, then proceed to player physics, enemies, and scrolling according to `docs/ROADMAP.md`.
