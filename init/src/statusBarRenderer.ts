/**
 * Status bar (top HUD) rendering: ports the static text layout from `GameText`'s
 * `TopStatusBarLine` / `WriteBottomStatusLine` / `PrintStatusBarNumbers` (see
 * docs/SMBDIS_ASM.txt ~line 1678-1740, ~2585-2635), using nametable tile
 * coordinates computed from the original's PPU addresses ($2000 + offset ->
 * tileX = offset & 31, tileY = offset >> 5).
 *
 * Scope/simplifications for this slice:
 * - Only draws the static level-start HUD: "MARIO", "WORLD x-x", "TIME",
 *   score/coin/timer digits at their starting values (all zero, except the
 *   timer which starts at the value derived from GameTimerSetting).
 * - The attribute-table writes that clear the status bar to palette 2 (and the
 *   one-tile override for the coin icon's quadrant) are approximated by simply
 *   forcing palette 2 across nametable tile rows 0-3 for all columns, rather
 *   than replaying the exact VRAM-buffer attribute byte writes (see
 *   memory/IMPLEMENT.md Risks). The coin icon's single-quadrant palette 3
 *   override is not reproduced.
 * - `colOffset` repositions the whole HUD by that many tile columns. This is how
 *   the status bar stays screen-fixed while the world nametable scrolls
 *   underneath it (see index.ts): the caller passes the current camera's
 *   scroll-tile position each frame so the HUD is always redrawn at the
 *   currently-visible screen columns, approximating the real hardware's
 *   split-scroll trick (status bar rows aren't affected by the PPU's main
 *   horizontal scroll register) without actually implementing split-scroll.
 */
import { Nametable } from './nametableModel'
import { BG_TILE_BANK_OFFSET } from './chrDecoder'

const SPACE_TILE = 0x24
const DASH_TILE = 0x28
const COIN_X_TILE = 0x2e
const COIN_ICON_TILE = 0x29
const STATUS_BAR_PALETTE = 2

function charTile(ch: string): number {
  if (ch === ' ') return SPACE_TILE
  if (ch >= '0' && ch <= '9') return ch.charCodeAt(0) - '0'.charCodeAt(0)
  if (ch >= 'A' && ch <= 'Z') return 0x0a + (ch.charCodeAt(0) - 'A'.charCodeAt(0))
  return SPACE_TILE
}

function offsetToTileXY(offset: number, colOffset: number): { tileX: number; tileY: number } {
  return { tileX: (offset & 31) + colOffset, tileY: offset >> 5 }
}

function writeText(nametable: Nametable, offset: number, text: string, colOffset: number): void {
  const { tileX, tileY } = offsetToTileXY(offset, colOffset)
  for (let i = 0; i < text.length; i++) {
    nametable.setTile(tileX + i, tileY, BG_TILE_BANK_OFFSET + charTile(text[i]))
  }
}

function writeTile(nametable: Nametable, offset: number, tile: number, colOffset: number): void {
  const { tileX, tileY } = offsetToTileXY(offset, colOffset)
  nametable.setTile(tileX, tileY, BG_TILE_BANK_OFFSET + tile)
}

function writeDigits(nametable: Nametable, offset: number, value: number, digitCount: number, colOffset: number): void {
  const { tileX, tileY } = offsetToTileXY(offset, colOffset)
  const str = value.toString().padStart(digitCount, '0').slice(-digitCount)
  for (let i = 0; i < digitCount; i++) {
    nametable.setTile(tileX + i, tileY, BG_TILE_BANK_OFFSET + charTile(str[i]))
  }
}

export interface StatusBarValues {
  worldNumber: number // 0-based
  levelNumber: number // 0-based
  score: number
  coins: number
  time: number
}

export function renderStatusBar(nametable: Nametable, values: StatusBarValues, colOffset = 0): void {
  // Force palette 2 across the status bar's tile rows (see simplification note above).
  for (let tileY = 0; tileY < 4; tileY++) {
    for (let tileX = 0; tileX < 32; tileX++) {
      nametable.setPalette(tileX + colOffset, tileY, STATUS_BAR_PALETTE)
    }
  }

  writeText(nametable, 0x43, 'MARIO', colOffset)
  writeText(nametable, 0x52, 'WORLD  TIME', colOffset)

  // StatusBarData ($62, len 6): the score field is 6 real digits total, not 5
  // + a hardcoded trailing zero -- the displayed ones digit is always "0"
  // simply because every real scoring event awards a multiple of 10, not
  // because the HUD hardcodes an extra tile. A prior version of this code
  // wrote an extra fixed "0" tile at 0x68 (just past the 6-digit field),
  // producing 7 visible digits instead of the real game's 6 (see
  // docs/World_1-1_Start.png). Fixed by removing that extra write.
  writeDigits(nametable, 0x62, values.score, 6, colOffset)
  writeTile(nametable, 0x6b, COIN_X_TILE, colOffset)
  writeTile(nametable, 0x6c, COIN_ICON_TILE, colOffset)
  writeDigits(nametable, 0x6d, values.coins, 2, colOffset)

  // The coin icon's own attribute quadrant differs from the surrounding white
  // text (the "$23c2,01,$ea" attribute record in TopStatusBarLine); palette 0
  // (which contains a gold color, GroundPaletteData color 1 = $29) gives the
  // coin icon its gold color instead of plain white/black.
  {
    const { tileX, tileY } = offsetToTileXY(0x6c, colOffset)
    nametable.setPalette(tileX, tileY, 0)
  }

  writeDigits(nametable, 0x73, values.worldNumber + 1, 1, colOffset)
  writeTile(nametable, 0x74, DASH_TILE, colOffset)
  writeDigits(nametable, 0x75, values.levelNumber + 1, 1, colOffset)

  writeDigits(nametable, 0x7a, values.time, 3, colOffset)
}
