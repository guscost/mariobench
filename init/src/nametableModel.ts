/**
 * Internal nametable state model: a grid of background tile indices plus an
 * attribute table (2 bits per 2x2-tile quadrant, packed 4 quadrants per byte),
 * matching the real PPU nametable/attribute-table layout described in docs/FACTS.md.
 *
 * The width is configurable (default 32, one screen) so the same model can also
 * represent a wider "world" buffer spanning multiple screens for horizontal
 * scrolling (see src/index.ts), unlike the real PPU's fixed 32-tile nametable +
 * hardware scroll registers. This is a simplification: real SMB re-parses and
 * streams in new columns via VRAM buffers as the screen scrolls, rather than
 * pre-building the whole level's tiles up front.
 */

export const NAMETABLE_WIDTH_TILES = 32
export const NAMETABLE_HEIGHT_TILES = 30

export type Metatile4 = [number, number, number, number]

export class Nametable {
  tiles: Uint16Array
  attribute: Uint8Array
  widthTiles: number
  heightTiles: number

  constructor(widthTiles: number = NAMETABLE_WIDTH_TILES, heightTiles: number = NAMETABLE_HEIGHT_TILES) {
    this.widthTiles = widthTiles
    this.heightTiles = heightTiles
    this.tiles = new Uint16Array(widthTiles * heightTiles)
    this.attribute = new Uint8Array((widthTiles >> 2) * (heightTiles >> 2))
  }

  setTile(tileX: number, tileY: number, tileIndex: number): void {
    this.tiles[tileY * this.widthTiles + tileX] = tileIndex
  }

  getTile(tileX: number, tileY: number): number {
    return this.tiles[tileY * this.widthTiles + tileX]
  }

  /** Sets the 2-bit palette index for the 2x2-tile quadrant containing (tileX, tileY). */
  setPalette(tileX: number, tileY: number, paletteIndex: number): void {
    const attrCols = this.widthTiles >> 2
    const attrIndex = (tileY >> 2) * attrCols + (tileX >> 2)
    const quadCol = (tileX >> 1) & 1
    const quadRow = (tileY >> 1) & 1
    const shift = (quadRow * 2 + quadCol) * 2
    const mask = 0b11 << shift
    this.attribute[attrIndex] = (this.attribute[attrIndex] & ~mask) | ((paletteIndex & 0b11) << shift)
  }

  getPalette(tileX: number, tileY: number): number {
    const attrCols = this.widthTiles >> 2
    const attrIndex = (tileY >> 2) * attrCols + (tileX >> 2)
    const quadCol = (tileX >> 1) & 1
    const quadRow = (tileY >> 1) & 1
    const shift = (quadRow * 2 + quadCol) * 2
    return (this.attribute[attrIndex] >> shift) & 0b11
  }

  /**
   * Places a 16x16 metatile (2x2 tiles) at metatile grid coordinates.
   * `tiles` is column-major [top-left, bottom-left, top-right, bottom-right],
   * matching the PaletteN_MTiles table layout (see docs/FACTS.md).
   */
  setMetatile(metatileCol: number, metatileRow: number, tiles: Metatile4, paletteIndex: number): void {
    const tx = metatileCol * 2
    const ty = metatileRow * 2
    const [tl, bl, tr, br] = tiles
    this.setTile(tx, ty, tl)
    this.setTile(tx, ty + 1, bl)
    this.setTile(tx + 1, ty, tr)
    this.setTile(tx + 1, ty + 1, br)
    this.setPalette(tx, ty, paletteIndex)
    this.setPalette(tx + 1, ty, paletteIndex)
    this.setPalette(tx, ty + 1, paletteIndex)
    this.setPalette(tx + 1, ty + 1, paletteIndex)
  }
}
