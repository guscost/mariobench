/**
 * Sprite (OAM) rendering for the player object. Ports the tile-composition idea
 * from `DrawSpriteObject`/`RenderPlayerSub` (docs/SMBDIS_ASM.txt ~14962-15436):
 * a 16x16 player sprite is drawn as a 2x2 grid of 8x8 hardware sprites, using CHR
 * bank 0 (flat tile index 0-255; see docs/FACTS.md "sprites using pattern table
 * 0 ($0000-$0FFF)").
 *
 * Poses are taken from `PlayerGraphicsTable`'s small-player entries
 * (docs/SMBDIS_ASM.txt ~14796-14830; only the bottom 2 rows are used — small
 * Mario only occupies the lower half of the 4-row big/small shared sprite
 * block, so the table's top two `$fc` rows are simply not part of `SmallPose`
 * here). Horizontal flip (facing left) mirrors `DrawSpriteObject`'s behavior:
 * swap which tile occupies the left/right OAM slot and flip each tile's pixels
 * horizontally, rather than only flipping pixels in place.
 *
 * Scope/simplifications for this slice:
 * - Only a coarse pose selection is implemented (standing / 3-frame walk cycle
 *   / skidding / jumping) driven by `player.ts`, not the exact
 *   `ProcessPlayerAction`/`GetPlayerAnimSpeed`/`AnimationControl` frame-timing
 *   state machine.
 * - No swimming, climbing, crouching, growing/shrinking, or death poses.
 * - The player's starting screen position is approximated: `PlayerStarting_X_Pos`
 *   gives X=0x28=40 directly (used as-is), but `PlayerStarting_Y_Pos[playerEntranceCtrl=2]`
 *   (0xb0=176) doesn't visually rest on the rendered ground without also
 *   replicating the entrance's falling-until-collision behavior (not yet
 *   implemented), so Y is instead derived from the rendered ground position so
 *   Mario's feet visually rest on the ground tile (see memory/IMPLEMENT.md Risks).
 */
import { decodeTile } from './chrDecoder'
import { paletteColorToRGB } from './paletteModel'

export interface SpritePalettes {
  sprite: number[][]
}

/** [top-left, top-right, bottom-left, bottom-right] tile IDs for a 16x16 small-Mario pose. */
export type SmallPose = [number, number, number, number]

// PlayerGraphicsTable small-player entries (bottom 2 rows only; top 2 rows are
// always $fc/hidden for small Mario). Byte order in the table is
// [row3-left, row3-right, row4-left, row4-right] = [TL, TR, BL, BR].
export const MarioPoses = {
  standing: [0x3a, 0x37, 0x4f, 0x4f] as SmallPose,
  walk1: [0x32, 0x33, 0x34, 0x35] as SmallPose,
  walk2: [0x36, 0x37, 0x38, 0x39] as SmallPose,
  walk3: [0x3a, 0x37, 0x3b, 0x3c] as SmallPose,
  skid: [0x3d, 0x3e, 0x3f, 0x40] as SmallPose,
  jump: [0x32, 0x41, 0x42, 0x43] as SmallPose,
}

// EnemyGraphicsTable's goomba entry (docs/SMBDIS_ASM.txt ~13887-13894): only the
// middle/bottom rows are used (top row is $fc/hidden), giving [TL, TR, BL, BR].
export const GoombaPose: SmallPose = [0x70, 0x71, 0x72, 0x73]

function drawTile(
  ctx: CanvasRenderingContext2D,
  tileIndex: number,
  screenX: number,
  screenY: number,
  palette: number[],
  flipH: boolean,
): void {
  const pixels = decodeTile(tileIndex)
  for (let py = 0; py < 8; py++) {
    for (let px = 0; px < 8; px++) {
      const srcPx = flipH ? 7 - px : px
      const colorIndex = pixels[py * 8 + srcPx]
      if (colorIndex === 0) continue // transparent
      const [r, g, b] = paletteColorToRGB(palette[colorIndex])
      ctx.fillStyle = `rgb(${r},${g},${b})`
      ctx.fillRect(screenX + px, screenY + py, 1, 1)
    }
  }
}

/** Draws a 16x16 small-Mario pose (2x2 8x8 sprites) at (x, y), optionally horizontally flipped (facing left). */
export function renderMarioSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  palettes: SpritePalettes,
  pose: SmallPose,
  flipH = false,
  paletteIndex = 0,
): void {
  const palette = palettes.sprite[paletteIndex]
  const [tl, tr, bl, br] = pose
  // Flipping swaps which tile occupies the left/right slot (per DrawSpriteObject),
  // in addition to flipping each tile's own pixels.
  const topLeftTile = flipH ? tr : tl
  const topRightTile = flipH ? tl : tr
  const botLeftTile = flipH ? br : bl
  const botRightTile = flipH ? bl : br
  drawTile(ctx, topLeftTile, x, y, palette, flipH)
  drawTile(ctx, topRightTile, x + 8, y, palette, flipH)
  drawTile(ctx, botLeftTile, x, y + 8, palette, flipH)
  drawTile(ctx, botRightTile, x + 8, y + 8, palette, flipH)
}

/** Draws the standing pose with ChkForPlayerAttrib's fourth-row flip override. */
export function renderMarioStanding(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  palettes: SpritePalettes,
  paletteIndex = 0,
): void {
  const palette = palettes.sprite[paletteIndex]
  const [tl, tr, bl, br] = MarioPoses.standing
  drawTile(ctx, tl, x, y, palette, false)
  drawTile(ctx, tr, x + 8, y, palette, false)
  drawTile(ctx, bl, x, y + 8, palette, false)
  // Standing reuses $4f for both feet; only the right copy is horizontally flipped.
  drawTile(ctx, br, x + 8, y + 8, palette, true)
}

/** Draws a 16x16 enemy pose (e.g. `GoombaPose`) at (x, y). Same tile-composition as `renderMarioSprite`. */
export function renderEnemySprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  palettes: SpritePalettes,
  pose: SmallPose,
  paletteIndex: number,
): void {
  renderMarioSprite(ctx, x, y, palettes, pose, false, paletteIndex)
}

