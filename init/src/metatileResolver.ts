/**
 * Resolves a raw metatile byte (bits 7-6 = palette group, bits 5-0 = metatile id
 * within that group's PaletteN_MTiles table) into a placeable Metatile4 + palette
 * index, per docs/FACTS.md "Object Layout and Palette Facts".
 */
import { BG_TILE_BANK_OFFSET } from './chrDecoder'
import { Metatile4 } from './nametableModel'
import { Palette0_MTiles, Palette1_MTiles, Palette2_MTiles, Palette3_MTiles } from './constants/metatileGraphics'

const PALETTE_TABLES = [Palette0_MTiles, Palette1_MTiles, Palette2_MTiles, Palette3_MTiles]

export interface ResolvedMetatile {
  tiles: Metatile4
  paletteIndex: number
}

export function resolveMetatileByte(byte: number): ResolvedMetatile {
  const paletteIndex = (byte & 0xc0) >> 6
  const id = byte & 0x3f
  const table = PALETTE_TABLES[paletteIndex]
  const off = id * 4
  const tiles: Metatile4 = [
    BG_TILE_BANK_OFFSET + (table[off] ?? 0),
    BG_TILE_BANK_OFFSET + (table[off + 1] ?? 0),
    BG_TILE_BANK_OFFSET + (table[off + 2] ?? 0),
    BG_TILE_BANK_OFFSET + (table[off + 3] ?? 0),
  ]
  return { tiles, paletteIndex }
}

/**
 * Minimum metatile byte value (inclusive) per palette group that counts as a
 * solid/collidable block, ported from `RenderAreaGraphics`'s `BlockBuffLowBounds`
 * table (docs/SMBDIS_ASM.txt, see the `ChkMTLow`/`BlockBuffLowBounds` comments
 * already captured in memory/RESEARCH.md). The comparison is done on the FULL
 * metatile byte (palette bits included), not just the low 6 bits.
 */
const BlockBuffLowBounds = [0x10, 0x51, 0x88, 0xc0]

/** True if this metatile byte represents a solid/collidable block in the real game's "block buffer". */
export function isSolidMetatileByte(byte: number): boolean {
  // Flagpole ball ($24), shaft ($25), and vine ($26) are climbing metatiles handled
  // by a separate collision path (HandleClimbing/ChkForFlagpole in the real game,
  // docs/SMBDIS_ASM.txt ~12374-12405) rather than the generic solid-block buffer -
  // they must NOT block normal horizontal/vertical movement (see index.ts's
  // flagpole-touch handling, and memory/RESEARCH.md).
  if (byte === 0x24 || byte === 0x25 || byte === 0x26) return false
  const paletteGroup = (byte & 0xc0) >> 6
  return byte >= BlockBuffLowBounds[paletteGroup]
}

