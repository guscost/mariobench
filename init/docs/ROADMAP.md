## Recommended Roadmap

Build in layers that preserve faithfulness without blocking the entire project on full completeness.

### Phase 1: Data Extraction and Durable Reference Material

Before broad implementation, extract and document:

- important RAM symbols
- object/state enums actually used by the current slice
- graphics / metatile / palette tables
- area header semantics
- area and enemy pointer resolution
- physics tables

Write concise decoded notes into `memory/RESEARCH.md`. The purpose is to survive context compaction without needing to rediscover the same facts.

### Phase 2: Rendering Foundation

Implement the smallest truthful graphics stack that can support later work:

- CHR decode from the provided data dump into bitplanes
- palette representation suitable for NES-style indexed rendering
- background tile rendering at native 256x240, scaled to a 512x480 CSS display size with smoothing disabled
- an internal representation for nametable state and VRAM-buffer-driven updates
- sprite rendering from OAM-style data

Keep the renderer structured so later code can preserve the original concepts: nametables, attribute bytes, buffered VRAM writes, OAM bytes, scroll registers.

Do not prematurely optimize. But do not bake in abstractions that make faithful scrolling or attribute updates impossible later.

### Phase 3: Area Header, Pointer Resolution, and Column Rendering

Implement:

- area pointer lookup from world/area tables
- area header decoding exactly enough to support initial areas
- a first-pass faithful translation of `ProcessAreaData` / `DecodeAreaData` for the initial target area
- renderer plumbing from `MetatileBuffer` and attribute buffers into the nametable model

This is one of the highest-risk systems. When you learn something subtle about special rows, page control, object lengths, or loopback behavior, store it in `memory/RESEARCH.md` immediately.

### Phase 4: Player Core

Implement:

- player state and mode/task integration
- horizontal and vertical physics using the real tables and byte-oriented rules
- collision bits and metatile collision probes
- minimal player animation selection only after motion/collision is trustworthy

Do not "tune until it feels right". Port the rules.

### Phase 5: Enemy Pipeline

Implement:

- enemy pointer resolution and decode
- slot/buffer structure
- first set of common enemy behaviors needed for World 1-1
- player/enemy collision

Start with the smallest closed set needed to make World 1-1 believable.

### Phase 6: Scrolling, Objects, and End-of-Level Flow

Implement:

- horizontal scroll control
- block interactions
- question/brick behavior
- flagpole flow
- score/time/HUD update plumbing

### Phase 7: Audio and Broader Content

Only after core gameplay works:

- sound queues and music sequencing
- more worlds / area types
- special cases like warp zones, castles, water, Bowser, and fireworks
