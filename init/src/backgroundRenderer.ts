/**
 * Background renderer: composites a Nametable + resolved palettes into a 256x240
 * ImageData, matching the native NES PPU framebuffer resolution (see AGENTS.md).
 */
import { decodeTile } from './chrDecoder'
import { Nametable, NAMETABLE_WIDTH_TILES, NAMETABLE_HEIGHT_TILES } from './nametableModel'
import { ResolvedPalettes, paletteColorToRGB } from './paletteModel'

export const CANVAS_WIDTH = 256
export const CANVAS_HEIGHT = 240
const VISIBLE_WIDTH_TILES = NAMETABLE_WIDTH_TILES // one screen's worth of tile columns

/**
 * `scrollPixelX` selects which PIXEL column of a (possibly wider, world-sized)
 * `nametable` maps to screen column 0 — true per-pixel fine horizontal
 * scrolling (matching real NES PPU fine-scroll behavior), NOT the tile-
 * granularity (8px-step) camera this function used to implement (see
 * memory/RESEARCH.md's now-fixed "jumpy scrolling" note). Internally this
 * renders one extra tile column (`VISIBLE_WIDTH_TILES + 1`) starting at
 * `floor(scrollPixelX / 8)`, then samples that wider strip with a per-pixel
 * offset of `scrollPixelX % 8` so the visible image shifts smoothly instead
 * of snapping in 8px increments.
 *
 * `overlay`, if given, is composited on top at a FIXED screen position
 * (unaffected by `scrollPixelX`) for its first `overlay.tileRows` tile rows —
 * used for the status bar HUD, which must stay screen-fixed while the world
 * scrolls underneath it (see statusBar.ts). This approximates the real
 * hardware's split-scroll trick without implementing split-scroll, and avoids
 * needing to re-bake the HUD into the (persistent, non-cleared) world
 * nametable at a new position every frame — an earlier version did that and
 * left visible "trails" of stale HUD tiles behind as the camera moved (see
 * memory/RESEARCH.md).
 */
export function renderBackground(
  ctx: CanvasRenderingContext2D,
  nametable: Nametable,
  palettes: ResolvedPalettes,
  scrollPixelX = 0,
  overlay?: { nametable: Nametable; tileRows: number },
): void {
  const imageData = ctx.createImageData(CANVAS_WIDTH, CANVAS_HEIGHT)
  const data = imageData.data

  const putPixel = (screenX: number, screenY: number, colorIndex: number): void => {
    if (screenX < 0 || screenX >= CANVAS_WIDTH || screenY < 0 || screenY >= CANVAS_HEIGHT) return
    const [r, g, b] = paletteColorToRGB(colorIndex)
    const offset = (screenY * CANVAS_WIDTH + screenX) * 4
    data[offset] = r
    data[offset + 1] = g
    data[offset + 2] = b
    data[offset + 3] = 255
  }

  // Fixed-position draw (no scroll) — used for the status bar overlay, and
  // reused for the main nametable when scrollPixelX is a whole number of
  // tiles (the common case at rest), avoiding unnecessary sub-pixel work.
  const drawTileGridFixed = (source: Nametable, tileRowStart: number, tileRowEnd: number, tileOffsetX: number): void => {
    for (let ty = tileRowStart; ty < tileRowEnd; ty++) {
      for (let screenTx = 0; screenTx < VISIBLE_WIDTH_TILES; screenTx++) {
        const tx = screenTx + tileOffsetX
        const tileIndex = source.getTile(tx, ty)
        const paletteIndex = source.getPalette(tx, ty)
        const pixels = decodeTile(tileIndex)
        const palette = palettes.bg[paletteIndex]
        for (let py = 0; py < 8; py++) {
          const screenY = ty * 8 + py
          for (let px = 0; px < 8; px++) {
            putPixel(screenTx * 8 + px, screenY, palette[pixels[py * 8 + px]])
          }
        }
      }
    }
  }

  // Fine (sub-tile) scroll draw: renders one extra tile column so that
  // shifting the sampled strip left by `fracX` pixels still has real tile
  // data to draw at the right edge of the screen.
  const drawTileGridScrolled = (source: Nametable, tileRowStart: number, tileRowEnd: number, pixelOffsetX: number): void => {
    const tileBase = Math.floor(pixelOffsetX / 8)
    const fracX = pixelOffsetX - tileBase * 8
    for (let ty = tileRowStart; ty < tileRowEnd; ty++) {
      for (let strip = 0; strip < VISIBLE_WIDTH_TILES + 1; strip++) {
        const tx = tileBase + strip
        const tileIndex = source.getTile(tx, ty)
        const paletteIndex = source.getPalette(tx, ty)
        const pixels = decodeTile(tileIndex)
        const palette = palettes.bg[paletteIndex]
        for (let py = 0; py < 8; py++) {
          const screenY = ty * 8 + py
          for (let px = 0; px < 8; px++) {
            const screenX = strip * 8 + px - fracX
            putPixel(screenX, screenY, palette[pixels[py * 8 + px]])
          }
        }
      }
    }
  }

  const overlayRows = overlay?.tileRows ?? 0
  if (Number.isInteger(scrollPixelX) && scrollPixelX % 8 === 0) {
    drawTileGridFixed(nametable, overlayRows, NAMETABLE_HEIGHT_TILES, scrollPixelX / 8)
  } else {
    drawTileGridScrolled(nametable, overlayRows, NAMETABLE_HEIGHT_TILES, scrollPixelX)
  }
  if (overlay) drawTileGridFixed(overlay.nametable, 0, overlayRows, 0)

  ctx.putImageData(imageData, 0, 0)
}

/**
 * Draws a single 16x16 metatile (2x2 background tiles, `[tl, bl, tr, br]` per
 * `Metatile4`'s doc comment) as a floating overlay at an arbitrary pixel
 * position, using BG palettes (not sprite palettes) since it represents a
 * background block. Used for the question-block bump-bounce animation
 * (see index.ts) — drawn with `ctx.fillRect` directly on top of the canvas
 * already populated by `renderBackground`'s `putImageData` call, the same way
 * `sprite.ts`'s player/enemy rendering works.
 */
export function renderMetatileSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tiles: [number, number, number, number],
  palettes: ResolvedPalettes,
  paletteIndex: number,
): void {
  const [tl, bl, tr, br] = tiles
  const palette = palettes.bg[paletteIndex]
  const positions: [number, number, number][] = [
    [tl, x, y],
    [tr, x + 8, y],
    [bl, x, y + 8],
    [br, x + 8, y + 8],
  ]
  for (const [tileIndex, tx, ty] of positions) {
    const pixels = decodeTile(tileIndex)
    for (let py = 0; py < 8; py++) {
      for (let px = 0; px < 8; px++) {
        const colorIndex = pixels[py * 8 + px]
        if (colorIndex === 0) continue // transparent (backdrop)
        const [r, g, b] = paletteColorToRGB(palette[colorIndex])
        ctx.fillStyle = `rgb(${r},${g},${b})`
        ctx.fillRect(tx + px, ty + py, 1, 1)
      }
    }
  }
}
