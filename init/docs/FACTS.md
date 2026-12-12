## Source-of-Truth Facts

These facts are critical for correctly implementing the behavior of the original NES game.

### PPU Memory Map

- `$0000`-`$0FFF`: external CHR-ROM, Tile Bank 0. SMB uses this for sprite pattern data (256 tiles x 16 bytes each).
- `$1000`-`$1FFF`: external CHR-ROM, Tile Bank 1. SMB uses this for background pattern data (256 tiles x 16 bytes each).
- `$2000`-`$23EF`: Name Table A (32x30 tiles = 960 bytes, but only 32x28 = 896 are visible).
- `$2400`-`$26EF`: Name Table B (mirrored from A with vertical mirroring; enables seamless horizontal scrolling).
- `$23C0`-`$23FF`: Attribute table for Name Table A (64 bytes, each byte controls palette for a 4x4 tile region — 4 quadrants per byte, each quadrant covering a 2x2 tile group, 2 bits per quadrant).
- `$27C0`-`$27FF`: Attribute table for Name Table B (cartridge-hardwired mirror of `$23C0`-`$23FF` via vertical mirroring). `RenderAttributeTables` targets the `$23c0`/`$27c0` range, NOT `$2700`.
- `$2800`-`$2FFF`: cartridge-hardwired mirror of `$2000`-`$27FF` (vertical mirroring via NROM-256 PCB).
- `$3000`-`$3EFF`: PPU hardware mirror of `$2000`-`$2EFF` (accessing these addresses is equivalent to accessing `$2000`-`$2EFF`).
- `$3F00`-`$3FFF`: 32-byte internal palette latch region, mirrored every 32 bytes. First 32 bytes encode: 4 background palettes (4 colors each) + 4 sprite palettes (4 colors each). Palette entry 0 ($3F00) defines color 0 for ALL 8 palettes (shared background/sprite transparent color). The remaining 3 colors of each palette are stored in entries 1-4, 5-8, 9-12, 13-16, 17-20, 21-24, 25-28, 29-32.

### Graphics and PPU Facts

- SMB initializes PPU control with sprites using pattern table 0 (`$0000`-`$0FFF`) and background using pattern table 1 (`$1000`-`$1FFF`).
- The empty background color is dynamically overwritten into the `VRAM_Buffer1+3` address by the `SetBGColor` routine. This is why e.g. the `GroundPaletteData` does not seem to have the correct value for blank tiles.
- Sprites are 8x8 pixels in hardware mode. Bit 5 (SPRSIZ) of `$2000` is never set to 1 in SMB. The initial `%00010000` has bit 5 = 0, and `InitializeNameTables` preserves this. However, the sprite pattern table at `$1000`–`$1FFF` is organized as 128 entries of 16 bytes each — each entry is an 8x16 block (two stacked 8x8 tiles). An OAM tile ID indexes into these 16-byte entries, and the vertical flip bit selects the top or bottom 8x8 half.
- The NES CHR data here is 1 x 8 KB CHR ROM (NROM-256, Mapper 0), as shown in `SMBDIS_INES.txt`. Each tile is 8x8 pixels stored as 16 bytes (8 bytes bitplane 0 + 8 bytes bitplane 1, 2 bits per pixel).
- The name tables are arranged with "Vertical Mirroring" for smooth horizontal scrolling. Name Table B is a mirror of Name Table A, so scrolling past column 31 wraps to the same data seamlessly.
- Name table rendering in SMB is column-oriented and driven through VRAM update buffers, not by directly "painting metatiles to a screen buffer" as the primary mental model.
- `VRAM_Buffer1` is at `$0301` and `VRAM_Buffer2` is at `$0341`, with companion offsets at `$0300` and `$0340`.
- VRAM buffer protocol: each record starts with `[high_addr, low_addr, length_byte, data...]`. The length_byte encoding: bit 7 controls PPU increment mode (1 = +32/column mode, 0 = +1/row mode). Bits 5-2 encode the write count (shifted right by 2). Bit 6, when set, means "repeat the last data byte" — the same byte is written again, consuming an additional write count but not advancing the data pointer (the buffer offset Y is incremented to skip reading the next byte). This is how `WriteBufferToScreen` in the NMI handler uploads data to VRAM.
- Each `PaletteN_MTiles` entry is 4 bytes in column-major order: `[top-left, bottom-left, top-right, bottom-right]`. Do not treat the tables as row-major `[top-left, top-right, bottom-left, bottom-right]`.
- `RenderAreaGraphics` writes one tile column of each metatile per pass, not all 4 constituent tiles at once. It computes `metatileOffset = (metatileId << 2)` from bits `5-0` of `MetatileBuffer[x]`, then adds either `0` or `2` to select the left or right vertical pair from the 4-byte entry.
- The pair selection comes from `AreaParserTaskNum` parity, not from `CurrentColumnPos`. Each `PaletteN_MTiles` entry is 4 bytes in column-major order: `[top-left, bottom-left, top-right, bottom-right]`. The two render passes select the left horizontal column (bytes 0-1) or right horizontal column (bytes 2-3) of tiles within a metatile. Odd `AreaParserTaskNum` selects bytes `0-1` (left column: top-left, bottom-left) and even `AreaParserTaskNum` selects bytes `2-3` (right column: top-right, bottom-right). The code does: `AreaParserTaskNum & 1, eor 1, asl` which yields 0 for odd (left pair) and 2 for even (right pair).
- `CurrentColumnPos & 1` is used for attribute-table nibble placement (left vs right quadrant within the attribute byte), not for choosing which two tile bytes to fetch from the metatile graphics table.
- Attribute table updates are generated separately by `RenderAttributeTables`, which queues the accumulated `AttributeBuffer` bytes as VRAM buffer 2 records targeting the `$23xx`/$`27xx` attribute table address range.
- Sprite OAM starts at `Sprite_Data = $0200` and uses the normal `[Y, tile, attributes, X]` byte layout. 64 sprite slots exist (256 bytes total), but only 8 can be displayed per scanline. SMB uses `SpriteShuffler` to manage sprite priority and `MoveSpritesOffscreen` (offset $04, skipping sprite 0) to hide unused sprites with Y=$f8.
- The NMI handler (`NonMaskableInterrupt`) is the main game loop. After `Start` completes initialization, the CPU enters `EndlessLoop: jmp EndlessLoop`. All game logic, rendering, input, and audio run from the NMI handler each frame.

### Area Data and Parsing Facts

- Area data begins with a 2-byte header. `GetAreaDataAddrs` decodes those bytes into `ForegroundScenery` or `BackgroundColorCtrl`, `PlayerEntranceCtrl`, `GameTimerSetting`, `TerrainControl`, `BackgroundScenery`, `CloudTypeOverride`, and `AreaStyle`, then advances the area pointer by 2.
- Header byte 0 layout: bits 2-0 = foreground scenery (or background color control if >= 4), bits 5-3 = player entrance type (shifted right 3), bits 7-6 = game timer setting (rotated left 3 times, logically equivalent to a shift right by 6). Header byte 1 layout: bits 3-0 = terrain control, bits 5-4 = background scenery (shifted right 4), bits 7-6 = area style (rotated left 1, unless value is 3 which means cloud type override instead).
- Therefore, the level object stream does not begin at the label start; it begins after the 2-byte header.
- Area pointers are resolved through a multi-level indirection chain: `FindAreaPointer` uses `WorldAddrOffsets[WorldNumber] + AreaNumber` to index into `AreaAddrOffsets`, yielding a packed pointer byte. `GetAreaDataAddrs` then extracts bits 6-5 as `AreaType` (0=water, 1=ground, 2=underground, 3=castle), uses bits 4-0 as a low offset, combines with `AreaDataHOffsets[AreaType]` / `EnemyAddrHOffsets[AreaType]` to index into `AreaDataAddrLow/High` / `EnemyDataAddrLow/High`. Do not replace this with a simplistic "map area number directly to arrays" model.
- The area parser runs through `AreaParserTaskHandler`, which drives an 8-step cycle. The jump table in the disassembly lists entries index 0-7 as `[IncrementColumnPos, RenderAreaGraphics, RenderAreaGraphics, AreaParserCore, IncrementColumnPos, RenderAreaGraphics, RenderAreaGraphics, AreaParserCore]`, but execution counts DOWN from index 7 to 0. The actual execution order is: `[AreaParserCore, RenderAreaGraphics, RenderAreaGraphics, IncrementColumnPos, AreaParserCore, RenderAreaGraphics, RenderAreaGraphics, IncrementColumnPos]`. After all 8 steps complete, `RenderAttributeTables` is called. This means parsing (`AreaParserCore`) happens BEFORE rendering — it populates `MetatileBuffer` for the current column, then two consecutive `RenderAreaGraphics` calls render the left pair then right pair of that same column, then `IncrementColumnPos` advances to the next column. The left/right pair is NOT separated by parsing.
- `ProcessAreaData` does not just read one 2-byte object and emit a column. It maintains object buffers, page selection state, behind-renderer behavior, backloading behavior, object lengths, and loop handling.
- The low nibble of byte 1 is not just "metatile row" in a simple sense. Values `$0c`-`$0f` dispatch into special handling paths. Row `$0d` includes page-control and loop-command related behavior depending on bits in byte 2. Row `$0e` is also special. Do not flatten this into an overconfident summary.
- The page-select bit (bit 7 of byte 2) and the `AreaObjectPageSel` / `AreaObjectPageLoc` flow matter for correct object placement.
- The blank metatile `$00` is composed of four "blank" tiles (`$24`). Do not assume the "blank" tile is the same as the blank metatile.
- The metatile buffer is `MetatileBuffer = $06a1` (13 bytes, one per row of the visible play area) and is consumed by the renderer, but area parsing is broader than "populate 13 bytes and draw them".
- Terrain generation (`AreaParserCore` terrain path) fills `MetatileBuffer` with ground/ceiling metatiles based on `TerrainControl` and `TerrainRenderBits`, then `ProcessAreaData` overwrites specific positions with explicit level objects.

### Level Generation and Rendering Facts

- Terrain generation initializes the column buffer with continuous ground or ceiling based on variables like TerrainControl.
- Level data processing routines then parse explicit objects and overwrite the underlying terrain in the buffer.
- This buffer stream is subsequently decoded and pushed to the PPU nametables during VRAM updates.

### Object Layout and Palette Facts

- Small objects are rendered directly using the row value from their command bytes, while large objects use hardcoded loops to render structurally over the terrain.
- Metatile byte format: bits 7-6 encode the palette/attribute table index (0-3), bits 5-0 encode the metatile ID (0-63). The upper two bits are NOT part of the tile identity; they select which of the four `PaletteN_MTiles` tables to use.
- To look up graphic tiles: extract bits 7-6 by `and #%11000000` then `asl, rol, rol` to rotate them to bits 1-0, then use as index into `MetatileGraphics_Low/High` (which point to `Palette0_MTiles` through `Palette3_MTiles`). Then compute `(bits_5_0 << 2)` as offset into the selected palette table.
- The NES hardware attribute table stores 2 bits per 2x2 tile quadrant (8 quadrants per attribute byte = 16 bits packed into 8 bits). SMB's `RenderAreaGraphics` takes the palette bits from the metatile byte (already in bits 1-0 after rotation) and then rotates them to the correct position within the attribute byte depending on which quadrant is being filled (top-left -> bits 1-0, bottom-left -> bits 5-4, top-right -> bits 3-2, bottom-right -> bits 7-6). The internal metatile storage uses bits 7-6 for palette selection; the rotated bits 1-0 are an intermediate lookup offset, not the canonical storage location.

### Collision and Climbing Facts

- `Player_CollisionBits = $0490` is central to physics and control flow.
- `SideCollisionTimer = $0785`, `BlockBounceTimer = $0784`, `RunningTimer = $0783`, and `DiffToHaltJump = $0706` are important control variables and should be mirrored faithfully.
- Climbing is not described correctly by claiming ladder tiles. The disassembly slice here shows flagpole ball `$24`, flagpole shaft `$25`, and vine `$26` as climbing-related metatiles in `HandleClimbing`. Preserve those facts and avoid introducing unsupported tile semantics.

### Physics Facts

- The movement tables in the disassembly are authoritative. In particular:
  - `JumpMForceData = $20, $20, $1e, $28, $28, $0d, $04`
  - `FallMForceData = $70, $70, $60, $90, $90, $0a, $09`
  - `PlayerYSpdData = $fc, $fc, $fc, $fb, $fb, $fe, $ff`
  - `InitMForceData = $00, $00, $00, $00, $00, $80, $00`
  - `MaxLeftXSpdData = $d8, $e8, $f0`
  - `MaxRightXSpdData = $28, $18, $10, $0c` (the 4th entry `$0c` is used by the player entrance routine including pipe intro cases, not regular rightward movement)
  - `FrictionData = $e4, $98, $d0`
- Reproduce the byte-level behavior of force accumulation, carry, and capped speeds. Do not replace these with floating-point approximations unless the resulting state transitions remain byte-faithful.

### Game Flow Facts

- `OperMode = $0770` and `OperMode_Task = $0772` drive the main execution tree.
- `OperModeExecutionTree` dispatches via `JumpEngine` to: 0=TitleScreenMode, 1=GameMode, 2=VictoryMode, 3=GameOverMode. Each mode has its own `OperMode_Task` sub-state machine. Preserve mode/task separation instead of collapsing everything into one coarse scene enum.
- `GameEngineSubroutine = $0e` dispatches the game-mode inner loop via `GameRoutines` (line 5603) to: 0=Entrance_GameTimerSetup, 1=Vine_AutoClimb, 2=SideExitPipeEntry, 3=VerticalPipeEntry, 4=FlagpoleSlide, 5=PlayerEndLevel, 6=PlayerLoseLife, 7=PlayerEntrance, 8=PlayerCtrlRoutine, 9=PlayerChangeSize, 10=PlayerInjuryBlink, 11=PlayerDeath, 12=PlayerFireFlower. The area parser task handler is NOT dispatched through GameEngineSubroutine — it is called directly from the game engine flow. This is a separate dispatch layer from `OperMode`.
- `GameTimerSetting = $0715` and `GameTimerCtrlTimer = $0787` are populated directly from the area header and timer logic; they are core engine variables, not arbitrary UI states. The `GameTimerData` table starts with a dummy `$20` byte at index 0 (reused elsewhere as background priority data), with indices 1–3 mapping to the hex values `$04`, `$03`, and `$02`.
- During `Entrance_GameTimerSetup`, the engine uses `GameTimerSetting` as an index to load one of these values from `GameTimerData` and stores it into `GameTimerDisplay` (the hundreds digit). To clear the remaining digits, the accumulator is simply loaded with zero (`LDA #$00`) and stored directly into `GameTimerDisplay+1` (tens) and `GameTimerDisplay+2` (ones). Therefore, timer setting 1 initializes to **400**, setting 2 to **300**, and setting 3 to **200**. A setting of 0 skips timer initialization entirely.
- The player state variable, `Player_State = $1d`, does not track granular physics actions like falling, jumping, running, or crouching. Those moment-to-moment actions are governed by independent physics variables (like `Player_Y_Speed`) and controller-reading routines.
Instead, `$1d` acts as a macro-level environmental control brancher. Its actual values are:
  - `0`: Normal player controls
  - `1`: Vine climbing (`Vine_AutoClimb`)
  - `2`: Entering a reverse-L / side pipe (`SideExitPipeEntry`)
  - `3`: Entering a vertical pipe (`VerticalPipeEntry`)
- Major transitions like "small-to-big growth" or "death" are handled entirely outside of the `Player_State` variable, driven instead by the higher-level `GameEngineSubroutine = $0e`.
- The audio system does not use event-specific queues (there is no `FlagpoleSoundQueue`). Instead, it relies on hardware-channel-specific queues mapped directly to the NES Audio Processing Unit (APU).
- Sound effects are identified by bit flags (e.g., `Sfx_Flagpole = %01000000`, `Sfx_GrowVine = %00000100`). When an event occurs, the game loads the corresponding bit flag into one of the four APU channel queues located at `$00fa` through `$00fd`:
  - `Square1SoundQueue`
  - `Square2SoundQueue`
  - `TriangleSoundQueue`
  - `NoiseSoundQueue`
- The `SoundEngine` routine, which runs during the NMI (Non-Maskable Interrupt) handler, consumes the flags from these four queues and translates them into the pitch, duty cycle, and volume data required to synthesize the sound.

### Level and Enemy Anchors

- `L_GroundArea6` (line 5073) is the level data for World 1-1. Its 2-byte header is `$50, $21`. Decoding via `GetAreaDataAddrs`: byte 0 ($50 = %01010000): bits 2-0 = 0 (foreground scenery=0, since < 4), bits 5-3 = %00010000 then 3x lsr = 2 (entrance type=2), bits 7-6 = %01 -> after clc + 3x rol = 1 (timer setting=1). Byte 1 ($21 = %00100001): bits 3-0 = 1 (terrain control=1), bits 5-4 = %00100000 then 4x lsr = 2 (background scenery=2), bits 7-6 = %00 -> after clc + 3x rol = 0 (area style=0, not cloud override). Correct decoding: foreground scenery=0, entrance type=2, timer setting=1, terrain control=1, background scenery=2, area style=0.
- `E_GroundArea1` (line 4729) is the enemy data for the first ground area, NOT World 1-1's enemies. World 1-1's enemy data is resolved through the full pointer chain: `WorldAddrOffsets[0]` -> `AreaAddrOffsets[$25]` -> `EnemyAddrHOffsets[AreaType]` + low offset -> `EnemyDataAddrLow/High`. The exact enemy area for World 1-1 depends on the packed pointer's area type bits and low offset.
- `AreaDataAddrLow/High` and `EnemyDataAddrLow/High` are the canonical pointer tables. Note that the ordering of area types within these tables differs between area data (water, ground, underground, castle) and enemy data (castle, ground, underground, water).
