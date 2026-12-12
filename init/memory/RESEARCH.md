## Metatile Rendering

- `RenderAreaGraphics` anchor: `SMBDIS_ASM.txt` around lines `1800-1887`.
- Metatile graphics table anchors: `MetatileGraphics_Low/High` and `Palette0_MTiles` ... `Palette3_MTiles` around lines `2120-2232`.
- Each metatile entry is 4 bytes in column-major order: `top-left`, `bottom-left`, `top-right`, `bottom-right`.
- `RenderAreaGraphics` does not emit all 4 bytes at once. For one metatile column, it emits a vertical pair per pass:
	- odd `AreaParserTaskNum` -> bytes `0-1` -> left column (`top-left`, `bottom-left`)
	- even `AreaParserTaskNum` -> bytes `2-3` -> right column (`top-right`, `bottom-right`)
- The code path is: pick palette table from bits `7-6` of `MetatileBuffer[x]`, compute `(metatileId << 2)` from bits `5-0`, then add `0` or `2` based on `AreaParserTaskNum` parity.
- `CurrentColumnPos & 1` is only used to decide which attribute-table quadrant bits to fill. It is not the selector for the left-vs-right tile pair fetch.
