## World 1-1 Start Analysis

The NES renders the screen at a resolution of 256 x 240 pixels. In Super Mario Bros., the background is built using a structural hierarchy to save memory: Tiles (8x8 pixels) -> Metatiles (16x16 pixels) -> Page Columns/Viewports.

### Architectural Hierarchy

Pixel resolution: 256 pixels wide by 240 pixels high. The base unit of graphics is the 8x8 tile (CHR-ROM), and the screen grid is 32x30 tiles. The game engine uses 16x16 metatiles (2x2 group of four tiles) as logical terrain blocks, giving a screen grid of 16 metatiles wide by 15 metatiles high.

### Vertical Screen Grid (Y-Axis)

The 15 vertical metatile rows (0 to 14) are managed by the rendering engine:

- Rows 0-1: Top status bar area (Score, Coins, World, Time)
- Rows 2-12: Active play area (Sky, Clouds, Hills, Bricks, Pipes)
- Rows 13-14: Ground (Floor) blocks

### Status Bar (Top 32 Pixels)

The status bar doesn't use standard 16x16 metatiles; it is rendered using direct 8x8 background tiles mapped onto the NES Name Table.

### Terrain and Objects (Metatile Grid)

The gameplay screen is rendered using 16x16 pixel metatiles. The status bar is drawn on top of empty background metatiles. There are two ground metatile rows at the bottom, a pyramid of "hill" metatiles above the ground at the left, a line of "bush" metatiles just above the ground at the right, and some "cloud" metatiles to the left of the bush, but high up in the sky.

### A. Background Sky (The Base Layer)

- **Metatile:** The first metatile in Palette0_MTiles
- **Tile Compilation:** Composed of 4 identical 8x8 solid color tiles (`$24` or blank space mapped to the background palette index `$00` which holds NES global color `$22` - Sky Blue).

### B. The Ground Floor (Solid Terrain)

- **Metatile Composition:** The classic brown, cracked bedrock structure.
  - Byte: `$54` (`0b01010100`)
  - Palette Index: `1`
  - Metatile Index: `20`
- **Tile Compilation:** Built using 4 unique CHR-ROM tiles to create a seamless tiling surface:
  - Top-Left: `$b4` | Bottom-Left: `$b6`
  - Top-Right: `$b5` | Bottom-Right: `$b7`

### C. Mountains and Bushes (Above Ground)

- **Mountain Metatile Composition:** A green sloping structure with black decorative spots, made of several distinct metatiles.
  - Area header is decoded by `GetAreaDataAddrs` to select background scenery bank
  - Mountain Crest Metatile Column: `$07 $06 $0a`
  - Mountain Top Metatile Index: `$07`

- **Bush Metatile Composition:** A light-green shrub structure.
  - Bush Left Edge Metatile Column: `$02 00 00`
  - Bush Left Edge Metatile Index: `$02`

### E. The Hanging Cloud

- **Metatile Composition:** A puffy white structure with a blue shadow outline.
  - Cloud Left Side Metatile Column: `$80 $83 $00`

## The Player Object (Mario Sprite Data)

Unlike the background terrain, Mario is not bound to the background name table grid. He is handled by the **Object Attribute Memory (OAM)** as moving hardware sprites.

- **Sprite Size:** 16x16 pixels (Small Mario).
- **Composition:** Built out of four 8x8 hardware sprite units flipped/arranged by the engine.
- **Sprite Tiles utilized (CHR-RAM):** `$00, $01, $02, $03` (Small Mario standing/spawn frame facing right).