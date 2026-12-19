import { parseArea } from './areaParser'
import { resolveAreaData } from './areaPointer'
import { renderBackground } from './backgroundRenderer'
import { BG_TILE_BANK_OFFSET } from './chrDecoder'
import { GameTimerData } from './constants/gameTimers'
import { GroundPaletteData } from './constants/palettes'
import { resolveMetatileByte } from './metatileResolver'
import { Nametable } from './nametableModel'
import { resolvePalettes } from './paletteModel'
import { renderMarioStanding } from './spriteRenderer'
import { renderStatusBar } from './statusBarRenderer'

const canvas = document.getElementById('game')! as HTMLCanvasElement
const ctx = canvas.getContext('2d')!

const BackgroundColors = [0x22, 0x22, 0x0f, 0x0f, 0x0f, 0x22, 0x0f, 0x0f]
const worldNumber = 0
const areaNumber = 0
const selectedArea = resolveAreaData(worldNumber, areaNumber)
const { header } = selectedArea
const area = parseArea(selectedArea.objectData, header, selectedArea.areaType, worldNumber, 16)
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

const backdropColor = BackgroundColors[header.backgroundColorCtrl || selectedArea.areaType]
const palettes = resolvePalettes(GroundPaletteData, backdropColor)

function loop(): void {
  renderBackground(ctx, world, palettes, 0, { nametable: statusBar, tileRows: 4 })
  renderMarioStanding(ctx, 0x28, 192, palettes)
  requestAnimationFrame(loop)
}

loop()
