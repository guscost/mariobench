/**
 * CHR-ROM tile decoding.
 *
 * Each 8x8 tile is stored as 16 bytes: 8 bytes of bitplane 0 (low bit) followed by
 * 8 bytes of bitplane 1 (high bit). The MSB of each byte is the leftmost pixel.
 * Combining the two bitplanes yields a 2-bit palette index (0-3) per pixel.
 *
 * The full CHR-ROM is 8192 bytes = 512 tiles, organized as two 256-tile banks:
 *   - Bank 0 (flat tile index 0-255):   PPU pattern table 0, $0000-$0FFF (sprites in SMB)
 *   - Bank 1 (flat tile index 256-511): PPU pattern table 1, $1000-$1FFF (background in SMB)
 *
 * Background metatile graphics tables (Palette0_MTiles etc.) store raw tile IDs
 * relative to bank 1, so callers must add BG_TILE_BANK_OFFSET to get the flat index.
 */
import { chrBytes } from './constants/chrBytes'

const TILE_SIZE_BYTES = 16
const TILE_W = 8
const TILE_H = 8

export const BG_TILE_BANK_OFFSET = 256

const tileCache = new Map<number, Uint8Array>()

/** Decodes a tile (by flat index 0-511) into a 64-byte array of 2-bit palette indices (row-major). */
export function decodeTile(tileIndex: number): Uint8Array {
  const cached = tileCache.get(tileIndex)
  if (cached) return cached

  const pixels = new Uint8Array(TILE_W * TILE_H)
  const base = tileIndex * TILE_SIZE_BYTES
  for (let row = 0; row < TILE_H; row++) {
    const plane0 = chrBytes[base + row]
    const plane1 = chrBytes[base + TILE_H + row]
    for (let x = 0; x < TILE_W; x++) {
      const bit = 7 - x
      const lo = (plane0 >> bit) & 1
      const hi = (plane1 >> bit) & 1
      pixels[row * TILE_W + x] = lo | (hi << 1)
    }
  }
  tileCache.set(tileIndex, pixels)
  return pixels
}
