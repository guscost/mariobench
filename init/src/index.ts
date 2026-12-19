import { AreaType, decodeAreaHeader, parseArea } from './areaParser'
import { renderBackground } from './backgroundRenderer'
import { BG_TILE_BANK_OFFSET } from './chrDecoder'
import { GameTimerData } from './constants/gameTimers'
import { L_GroundArea6 } from './constants/levelData1_1'
import { GroundPaletteData } from './constants/palettes'
import { resolveMetatileByte } from './metatileResolver'
import { Nametable } from './nametableModel'
import { resolvePalettes } from './paletteModel'
import { renderMarioStanding } from './spriteRenderer'
import { renderStatusBar } from './statusBarRenderer'

const canvas = document.getElementById('game')! as HTMLCanvasElement
const ctx = canvas.getContext('2d')!

const BackgroundColors = [0x22, 0x22, 0x0f, 0x0f, 0x0f, 0x22, 0x0f, 0x0f]
const header = decodeAreaHeader(L_GroundArea6[0], L_GroundArea6[1])
const area = parseArea(L_GroundArea6.slice(2), header, AreaType.Ground, 0, 16)
const world = new Nametable()

for (let column = 0; column < area.columns.length; column++) {
  const metatiles = area.columns[column]
  for (let row = 0; row < metatiles.length; row++) {
    const metatile = resolveMetatileByte(metatiles[row])
    world.setMetatile(column, row + 2, metatile.tiles, metatile.paletteIndex)
  }
}

const statusBar = new Nametable()
for (let tileY = 0; tileY < 4; tileY++) {
  for (let tileX = 0; tileX < 32; tileX++) {
    statusBar.setTile(tileX, tileY, BG_TILE_BANK_OFFSET + 0x24)
  }
}
renderStatusBar(statusBar, {
  worldNumber: 0,
  levelNumber: 0,
  score: 0,
  coins: 0,
  time: GameTimerData[header.gameTimerSetting] * 100,
})

const backdropColor = BackgroundColors[header.backgroundColorCtrl || AreaType.Ground]
const palettes = resolvePalettes(GroundPaletteData, backdropColor)

function loop(): void {
  renderBackground(ctx, world, palettes, 0, { nametable: statusBar, tileRows: 4 })
  renderMarioStanding(ctx, 0x28, 192, palettes)
  requestAnimationFrame(loop)
}

loop()
