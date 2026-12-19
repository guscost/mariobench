## Metatile Rendering

- `RenderAreaGraphics` anchor: `SMBDIS_ASM.txt` around lines `1800-1887`.
- Metatile graphics table anchors: `MetatileGraphics_Low/High` and `Palette0_MTiles` ... `Palette3_MTiles` around lines `2120-2232`.
- Each metatile entry is 4 bytes in column-major order: `top-left`, `bottom-left`, `top-right`, `bottom-right`.
- `RenderAreaGraphics` does not emit all 4 bytes at once. For one metatile column, it emits a vertical pair per pass:
	- odd `AreaParserTaskNum` -> bytes `0-1` -> left column (`top-left`, `bottom-left`)
	- even `AreaParserTaskNum` -> bytes `2-3` -> right column (`top-right`, `bottom-right`)
- The code path is: pick palette table from bits `7-6` of `MetatileBuffer[x]`, compute `(metatileId << 2)` from bits `5-0`, then add `0` or `2` based on `AreaParserTaskNum` parity.
- `CurrentColumnPos & 1` is only used to decide which attribute-table quadrant bits to fill. It is not the selector for the left-vs-right tile pair fetch.

## World 1-1 Startup Header and Position

- `L_GroundArea6` starts with `$50,$21`: entrance control 2, timer setting 1, terrain control 1, background scenery 2, no foreground scenery or background-color override.
- With no background-color override, `SetBGColor` indexes `BackgroundColors` by `AreaType`; ground selects `$22`.
- `PlayerStarting_X_Pos` supplies X=`$28` for this entrance. `PlayerStarting_Y_Pos[2]=$b0`; a visually grounded static Mario instead needs Y=192 with the current 16x16 renderer and ground at Y=208, but this is not a replacement for entrance/fall logic.
- `GameTimerData[1]=4`. Original setup writes display digits 4/0/1 (401), after which the timer pipeline updates them. A static value of 400 is only a startup approximation; the reference PNG has already advanced to 398.

## Player Standing Sprite Attributes

- `PlayerGraphicsTable` stores small standing as `$3a,$37,$4f,$4f`; the repeated lower tile is intentional.
- After `RenderPlayerSub`, `ChkForPlayerAttrib` checks `PlayerGfxOffset` for crouching/standing/intermediate-size offsets (`$50`, `$b8`, `$c0`, `$c8`). For those poses it clears flip bits on the fourth-row left sprite and sets `$40` (horizontal flip) on the fourth-row right sprite.
- Ordinary walking/running graphics offsets do not enter that override. Their distinct lower-right tiles (`$35`, `$39`, `$3c`) must not receive the standing flip.
- Therefore a generic unflipped rendering of `$4f,$4f` is incorrect for standing. Right-facing small standing draws lower-left `$4f` normally and lower-right `$4f` horizontally mirrored.

## Status Bar Tiles and Attributes

- `TopStatusBarLine` writes `$2e` at PPU `$206b` and `$29` at `$206c`. CHR inspection/browser sampling confirms `$2e` is the coin icon and `$29` is the cross.
- `$23c0,$7f,$aa` establishes palette 2 across the status bar attributes.
- `$23c2,$01,$ea` changes the bottom-right quadrant of attribute byte 2 to palette 3 (`$ea = 11 10 10 10` in quadrant order). That quadrant contains tile columns 10-11 and rows 2-3, so it colors the coin at `$206b` without coloring the cross at `$206c` or digits at `$206d-$206e`.
