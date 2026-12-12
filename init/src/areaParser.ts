/**
 * Area parser: ports AreaParserCore / ProcessAreaData / DecodeAreaData from the
 * disassembly (see docs/FACTS.md "Area Data and Parsing Facts" and
 * docs/SMBDIS_ASM.txt around AreaParserCore/ProcessAreaData/DecodeAreaData).
 *
 * Scope/simplifications for this slice (see memory/IMPLEMENT.md Risks):
 * - Operates directly on a raw level-object byte stream (e.g. L_GroundArea6),
 *   bypassing the full FindAreaPointer/GetAreaDataAddrs pointer-chain resolution
 *   (not needed since we already know which table to use for World 1-1).
 * - Renders one metatile column at a time into a 13-byte MetatileBuffer, exactly
 *   like the original, but does not split rendering into left/right tile-pair
 *   VRAM-buffer passes (AreaParserTaskHandler's 8-step cycle) since our Nametable
 *   model can be written directly, a full metatile at a time.
 * - Object handlers that spawn enemies/sprites (pipes' piranha plants, jumpsprings,
 *   bullet bill cannons, whirlpools, the castle star flag, the flagpole's flag
 *   sprite) only draw the background metatiles; enemy/sprite object buffers are
 *   not populated yet (Phase 4/5 concern).
 * - BackloadingFlag (starting a level to the right of column 0) is not supported.
 */

import {
  BSceneDataOffsets,
  BackSceneryData,
  BackSceneryMetatiles,
  FSceneDataOffsets,
  ForeSceneryData,
} from './constants/scenery'
import { TerrainMetatiles, TerrainRenderBits } from './constants/terrain'

const Bitmasks = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80]

export const AreaType = {
  Water: 0,
  Ground: 1,
  Underground: 2,
  Castle: 3,
} as const

export interface AreaHeader {
  foregroundScenery: number
  backgroundColorCtrl: number
  playerEntranceCtrl: number
  gameTimerSetting: number
  terrainControl: number
  backgroundScenery: number
  areaStyle: number
  cloudTypeOverride: number
}

/** Decodes the 2-byte area header, per docs/FACTS.md "Header byte 0/1 layout". */
export function decodeAreaHeader(byte0: number, byte1: number): AreaHeader {
  const rawFS = byte0 & 0x07
  const foregroundScenery = rawFS >= 4 ? 0 : rawFS
  const backgroundColorCtrl = rawFS >= 4 ? rawFS : 0
  const playerEntranceCtrl = (byte0 >> 3) & 0x07
  const gameTimerSetting = (byte0 >> 6) & 0x03

  const terrainControl = byte1 & 0x0f
  const backgroundScenery = (byte1 >> 4) & 0x03
  const rawStyle = (byte1 >> 6) & 0x03
  const cloudTypeOverride = rawStyle === 3 ? 1 : 0
  const areaStyle = rawStyle === 3 ? 0 : ((rawStyle << 1) | (rawStyle >> 1)) & 0x03

  return {
    foregroundScenery,
    backgroundColorCtrl,
    playerEntranceCtrl,
    gameTimerSetting,
    terrainControl,
    backgroundScenery,
    areaStyle,
    cloudTypeOverride,
  }
}

class AreaParserState {
  areaData: Uint8Array
  areaDataOffset = 0
  currentColumnPos = 0
  currentPageLoc = 0
  areaObjectPageSel = 0
  areaObjectPageLoc = 0
  behindAreaParserFlag = 0
  objectOffset = 2
  areaObjectLength: Int16Array = new Int16Array(3).fill(-1)
  areaObjOffsetBuffer: Int32Array = new Int32Array(3)
  loopCommand = 0
  metatileBuffer = new Uint8Array(13)

  areaType: number
  worldNumber: number
  terrainControl: number
  backgroundScenery: number
  foregroundScenery: number
  cloudTypeOverride: number

  constructor(areaData: Uint8Array, header: AreaHeader, areaType: number, worldNumber: number) {
    this.areaData = areaData
    this.areaType = areaType
    this.worldNumber = worldNumber
    this.terrainControl = header.terrainControl
    this.backgroundScenery = header.backgroundScenery
    this.foregroundScenery = header.foregroundScenery
    this.cloudTypeOverride = header.cloudTypeOverride
  }

  /** RenderUnderPart: writes `tile` from `startRow` downward for `height` extra rows,
   * honoring the original's "wait one row" priority rules for certain existing tiles. */
  renderUnderPart(startRow: number, height: number, tile: number): void {
    let x = startRow
    let h = height
    for (;;) {
      const cur = this.metatileBuffer[x]
      let draw = true
      if (cur !== 0) {
        if (cur === 0x17 || cur === 0x1a) draw = false
        else if (cur === 0xc0) draw = true
        else if (cur >= 0xc0) draw = false
        else if (cur === 0x54) draw = tile !== 0x50
      }
      if (draw) this.metatileBuffer[x] = tile
      x++
      if (x >= 13) break
      h--
      if (h < 0) break
    }
  }

  /** GetLrgObjAttrib: reads the object's own 2 bytes (via the offset buffer) for row + length/height. */
  getLrgObjAttrib(x: number): { row: number; len: number } {
    const y = this.areaObjOffsetBuffer[x]
    const row = this.areaData[y] & 0x0f
    const len = this.areaData[y + 1] & 0x0f
    return { row, len }
  }

  /** ChkLrgObjFixedLength: initializes AreaObjectLength[x] to `defaultLen` on first visit. */
  chkLrgObjFixedLength(x: number, defaultLen: number): { len: number; justStarting: boolean } {
    if (this.areaObjectLength[x] >= 0) {
      return { len: this.areaObjectLength[x], justStarting: false }
    }
    this.areaObjectLength[x] = defaultLen
    return { len: defaultLen, justStarting: true }
  }

  /** ChkLrgObjLength: like ChkLrgObjFixedLength, but the default length comes from the object's own bytes. */
  chkLrgObjLength(x: number): { row: number; len: number; justStarting: boolean } {
    const { row, len } = this.getLrgObjAttrib(x)
    const result = this.chkLrgObjFixedLength(x, len)
    return { row, len: result.len, justStarting: result.justStarting }
  }

  getAreaObjXPosition(): number {
    return this.currentColumnPos * 16
  }
}

// ---------------------------------------------------------------------------
// Object handlers. Each receives (state, bufX, id) where `id` is the raw
// pre-adder object identifier (see docs/FACTS.md object dispatch notes).
// ---------------------------------------------------------------------------

type Handler = (s: AreaParserState, x: number, id: number) => void

function verticalPipe(s: AreaParserState, x: number): void {
  s.chkLrgObjFixedLength(x, 1)
  // GetPipeHeight uses the LENGTH nibble (byte1 & 0x0f) as the pipe's vertical
  // height, not the ROW nibble (byte0 & 0x0f) — an earlier version of this
  // handler used `row` (the object's starting row, byte0 & 0x0f) here instead,
  // producing an implausibly tall pipe (see memory/RESEARCH.md).
  const { len } = s.getLrgObjAttrib(x)
  const height = len & 0x07
  // Enemy/piranha-plant spawning intentionally omitted (Phase 4/5 concern).
  // Simplified vs. VerticalPipeData/DrawPipe: always use the "leads somewhere" pipe graphic.
  const topRow = Math.max(0, 12 - height)
  s.renderUnderPart(topRow, 12 - topRow, 0x10)
  s.metatileBuffer[topRow] = 0x11
}

const SolidBlockMetatiles = [0x69, 0x61, 0x61, 0x62]
const BrickMetatiles = [0x22, 0x51, 0x52, 0x52, 0x88]

function rowOfBricks(s: AreaParserState, x: number): void {
  const areaTypeIdx = s.cloudTypeOverride ? 4 : s.areaType
  const tile = BrickMetatiles[areaTypeIdx]
  const { row } = s.chkLrgObjLength(x)
  s.renderUnderPart(row, 0, tile)
}

function rowOfSolidBlocks(s: AreaParserState, x: number): void {
  const tile = SolidBlockMetatiles[s.areaType]
  const { row } = s.chkLrgObjLength(x)
  s.renderUnderPart(row, 0, tile)
}

const CoinMetatileData = [0xc3, 0xc2, 0xc2, 0xc2]
function rowOfCoins(s: AreaParserState, x: number): void {
  const tile = CoinMetatileData[s.areaType]
  const { row } = s.chkLrgObjLength(x)
  s.renderUnderPart(row, 0, tile)
}

function columnOfBricks(s: AreaParserState, x: number): void {
  // ASM: ColumnOfBricks/ColumnOfSolidBlocks call GetLrgObjAttrib directly (NOT
  // ChkLrgObjLength/ChkLrgObjFixedLength) - these are single-column objects (a
  // vertical stack of tiles rendered in one column pass) and must NOT register
  // AreaObjectLength, unlike RowOfBricks/RowOfSolidBlocks which span multiple
  // columns. An earlier version of this port incorrectly called
  // chkLrgObjFixedLength here, causing the object to wrongly persist across
  // `len+1` extra columns and starve the 3 concurrent object slots (see
  // memory/RESEARCH.md "UNRESOLVED BUG" - this was the actual root cause).
  const tile = BrickMetatiles[s.areaType]
  const { row, len } = s.getLrgObjAttrib(x)
  s.renderUnderPart(row, len, tile)
}

function columnOfSolidBlocks(s: AreaParserState, x: number): void {
  const tile = SolidBlockMetatiles[s.areaType]
  const { row, len } = s.getLrgObjAttrib(x)
  s.renderUnderPart(row, len, tile)
}

const HoleMetatiles = [0x87, 0x00, 0x00, 0x00]
function holeEmpty(s: AreaParserState, x: number): void {
  s.chkLrgObjLength(x)
  const tile = HoleMetatiles[s.areaType]
  s.renderUnderPart(8, 0x0f, tile)
}

const PulleyRopeMetatiles = [0x42, 0x41, 0x43]
function pulleyRopeObject(s: AreaParserState, x: number): void {
  const { len, justStarting } = s.chkLrgObjLength(x)
  let idx = 0
  if (!justStarting) {
    idx = len > 0 ? 1 : 2
  }
  s.metatileBuffer[0] = PulleyRopeMetatiles[idx]
}

function bridgeAt(row: number): Handler {
  return (s, x) => {
    const { row: r } = s.chkLrgObjLength(x)
    void r
    s.metatileBuffer[row] = 0x0b
    s.renderUnderPart(row + 1, 0, 0x63)
  }
}

function holeWater(s: AreaParserState, x: number): void {
  s.chkLrgObjLength(x)
  s.metatileBuffer[10] = 0x86
  s.renderUnderPart(11, 1, 0x87)
}

function questionBlockRowHigh(s: AreaParserState, x: number): void {
  const { row } = s.chkLrgObjLength(x)
  void row
  s.metatileBuffer[3] = 0xc0
}

function questionBlockRowLow(s: AreaParserState, x: number): void {
  s.chkLrgObjLength(x)
  s.metatileBuffer[7] = 0xc0
}

function endlessRope(s: AreaParserState): void {
  s.renderUnderPart(0, 0x0f, 0x40)
}

function balancePlatRope(s: AreaParserState, x: number): void {
  s.renderUnderPart(1, 0x0f, 0x44)
  s.getLrgObjAttrib(x)
  s.renderUnderPart(1, 0, 0x40)
}

const CastleMetatiles = [
  0x00, 0x45, 0x45, 0x45, 0x00,
  0x00, 0x48, 0x47, 0x46, 0x00,
  0x45, 0x49, 0x49, 0x49, 0x45,
  0x47, 0x47, 0x4a, 0x47, 0x47,
  0x47, 0x47, 0x4b, 0x47, 0x47,
  0x49, 0x49, 0x49, 0x49, 0x49,
  0x47, 0x4a, 0x47, 0x4a, 0x47,
  0x47, 0x4b, 0x47, 0x4b, 0x47,
  0x47, 0x47, 0x47, 0x47, 0x47,
  0x4a, 0x47, 0x4a, 0x47, 0x4a,
  0x4b, 0x47, 0x4b, 0x47, 0x4b,
]

function castleObject(s: AreaParserState, x: number): void {
  const { row } = s.getLrgObjAttrib(x)
  const { len } = s.chkLrgObjFixedLength(x, 4)
  let rowIdx = row
  let dataIdx = len
  let remaining = 11
  for (;;) {
    s.metatileBuffer[rowIdx] = CastleMetatiles[dataIdx] ?? 0
    rowIdx++
    if (remaining === 0) break
    dataIdx += 5
    remaining--
    if (rowIdx >= 11) break
  }
  // Star-flag enemy spawn intentionally omitted (Phase 4/5 concern).
}

const StaircaseHeightData = [0x07, 0x07, 0x06, 0x05, 0x04, 0x03, 0x02, 0x01, 0x00]
const StaircaseRowData = [0x03, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a]
let staircaseControl = 0
function staircaseObject(s: AreaParserState, x: number): void {
  const { justStarting } = s.chkLrgObjLength(x)
  if (justStarting) staircaseControl = 9
  staircaseControl--
  const idx = staircaseControl
  const row = StaircaseRowData[idx]
  const height = StaircaseHeightData[idx]
  s.renderUnderPart(row, height, 0x61)
}

function jumpspring(s: AreaParserState, x: number): void {
  const { row } = s.getLrgObjAttrib(x)
  // Jumpspring enemy-object spawn intentionally omitted (Phase 4/5 concern).
  s.metatileBuffer[row] = 0x67
  s.metatileBuffer[row + 1] = 0x68
}

function getAreaObjectId(id: number): number {
  return id
}

const BrickQBlockMetatiles = [0xc1, 0xc0, 0x5f, 0x60, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x5b, 0x5c, 0x5d, 0x5e]

function questionBlock(s: AreaParserState, x: number, id: number): void {
  const y = getAreaObjectId(id)
  const tile = BrickQBlockMetatiles[y]
  const { row } = s.getLrgObjAttrib(x)
  s.renderUnderPart(row, 0, tile)
}

function hidden1UpBlock(s: AreaParserState, x: number, id: number): void {
  // Hidden1UpFlag is assumed clear (not yet modeled) so this object does not render,
  // matching the disassembly's default behavior when the flag hasn't been set.
  void s
  void x
  void id
}

function brickWithItem(s: AreaParserState, x: number, id: number): void {
  const adder = s.areaType === AreaType.Ground ? 0 : 5
  const y = adder + id
  const tile = BrickQBlockMetatiles[y]
  const { row } = s.getLrgObjAttrib(x)
  s.renderUnderPart(row, 0, tile)
}

function brickWithCoins(s: AreaParserState, x: number, id: number): void {
  brickWithItem(s, x, id)
}

function waterPipe(s: AreaParserState, x: number): void {
  const { row } = s.getLrgObjAttrib(x)
  s.metatileBuffer[row] = 0x6b
  s.metatileBuffer[row + 1] = 0x6c
}

function emptyBlock(s: AreaParserState, x: number): void {
  const { row } = s.getLrgObjAttrib(x)
  s.renderUnderPart(row, 0, 0xc4)
}

function introPipe(s: AreaParserState, x: number): void {
  s.chkLrgObjFixedLength(x, 3)
  renderSidewaysPipe(s, x, 10)
}

function exitPipe(s: AreaParserState, x: number): void {
  s.chkLrgObjFixedLength(x, 3)
  const { row } = s.getLrgObjAttrib(x)
  renderSidewaysPipe(s, x, row)
}

const SidePipeShaftData = [0x15, 0x14, 0x00, 0x00]
const SidePipeTopPart = [0x15, 0x1e, 0x1d, 0x1c]
const SidePipeBottomPart = [0x15, 0x21, 0x20, 0x1f]

function renderSidewaysPipe(s: AreaParserState, x: number, heightNibble: number): void {
  const vLen = heightNibble - 2
  const remaining = s.areaObjectLength[x]
  const shaftIdx = vLen
  const shaftTile = SidePipeShaftData[shaftIdx] ?? 0
  let baseRow = vLen + 1
  if (shaftTile !== 0x00) {
    s.renderUnderPart(0, vLen, shaftTile)
  }
  const sideIdx = remaining
  s.metatileBuffer[baseRow] = SidePipeTopPart[sideIdx] ?? 0
  s.metatileBuffer[baseRow + 1] = SidePipeBottomPart[sideIdx] ?? 0
}

function flagBallsResidual(s: AreaParserState, x: number): void {
  const { row } = s.getLrgObjAttrib(x)
  s.renderUnderPart(2, row, 0x6d)
}

function flagpoleObject(s: AreaParserState): void {
  s.metatileBuffer[0] = 0x24
  s.renderUnderPart(1, 8, 0x25)
  s.metatileBuffer[10] = 0x61
  // Flag sprite/enemy-object placement intentionally omitted (Phase 4/5 concern).
}

function axeObj(s: AreaParserState, x: number, id: number): void {
  chainObj(s, x, id)
}
const C_ObjectRow = [0x06, 0x07, 0x08]
const C_ObjectMetatile = [0xc5, 0x0c, 0x89]
function chainObj(s: AreaParserState, x: number, id: number): void {
  const idx = id - 2
  const row = C_ObjectRow[idx]
  const tile = C_ObjectMetatile[idx]
  if (row === undefined) return
  s.renderUnderPart(row, 0, tile)
}

function castleBridgeObj(s: AreaParserState, x: number, id: number): void {
  s.chkLrgObjFixedLength(x, 12)
  chainObj(s, x, id)
}

function scrollLockObjectWarp(): void {
  // Warp zone text / piranha removal intentionally omitted (UI/enemy concern).
}
function scrollLockObject(): void {
  // ScrollLock global flag not yet modeled (scrolling not implemented yet).
}
function areaFrenzy(): void {
  // Enemy frenzy queueing intentionally omitted (Phase 4/5 concern).
}
function loopCmdE(): void {
  // No-op (residual/loop-command placeholder).
}

function alterAreaAttributes(s: AreaParserState, x: number): void {
  const y = s.areaObjOffsetBuffer[x] + 1
  const b = s.areaData[y]
  if ((b & 0x40) === 0) {
    s.terrainControl = b & 0x0f
    s.backgroundScenery = (b & 0x30) >> 4
  } else {
    const v = b & 0x07
    if (v >= 4) {
      // BackgroundColorCtrl update intentionally not modeled yet (palette swap at runtime).
    } else {
      s.foregroundScenery = v
    }
  }
}

function areaStyleObject(): void {
  // TreeLedge/MushroomLedge/BulletBillCannon not yet ported (not used by World 1-1's
  // ground-area style 0 in the visible start screen); left as a no-op for now.
}

const HANDLERS: Handler[] = [
  // Large objects, rows 0-11 (adder 0)
  verticalPipe,
  areaStyleObject,
  rowOfBricks,
  rowOfSolidBlocks,
  rowOfCoins,
  columnOfBricks,
  columnOfSolidBlocks,
  verticalPipe,
  // Row 12 special objects (adder 8)
  holeEmpty,
  pulleyRopeObject,
  bridgeAt(6),
  bridgeAt(7),
  bridgeAt(9),
  holeWater,
  questionBlockRowHigh,
  questionBlockRowLow,
  // Row 15 special objects (adder 16)
  endlessRope,
  balancePlatRope,
  castleObject,
  staircaseObject,
  exitPipe,
  flagBallsResidual,
  // Small objects, rows 0-11 (adder 22)
  questionBlock,
  questionBlock,
  questionBlock,
  hidden1UpBlock,
  brickWithItem,
  brickWithItem,
  brickWithItem,
  brickWithCoins,
  brickWithItem,
  waterPipe,
  emptyBlock,
  jumpspring,
  // Row 13 objects with d6 set (adder 34)
  introPipe,
  flagpoleObject,
  axeObj,
  chainObj,
  castleBridgeObj,
  scrollLockObjectWarp,
  scrollLockObject,
  scrollLockObject,
  areaFrenzy,
  areaFrenzy,
  areaFrenzy,
  loopCmdE,
  // Row 14 handler (fixed id 0x2e = 46)
  alterAreaAttributes,
]

// ---------------------------------------------------------------------------
// DecodeAreaData / ProcessAreaData port
// ---------------------------------------------------------------------------

function decodeAreaData(s: AreaParserState, x: number): void {
  const y = s.areaObjectLength[x] >= 0 ? s.areaObjOffsetBuffer[x] : s.areaDataOffset
  const b0 = s.areaData[y]
  if (b0 === 0xfd) return
  const rowNibble = b0 & 0x0f

  let adder: number
  let id: number

  if (rowNibble === 0x0e) {
    runObject(s, x, 46, 0x2e)
    return
  }
  if (rowNibble === 0x0d) {
    const b1 = s.areaData[y + 1]
    if ((b1 & 0x40) === 0) return // page-control object; already handled by ProcessAreaData
    if ((b1 & 0x7f) === 0x4b) s.loopCommand++
    id = b1 & 0x3f
    adder = 34
    runObject(s, x, adder + id, id)
    return
  }
  if (rowNibble === 0x0f) {
    adder = 16
    const b1 = s.areaData[y + 1]
    id = (b1 & 0x70) >> 4
  } else if (rowNibble === 0x0c) {
    adder = 8
    const b1 = s.areaData[y + 1]
    id = (b1 & 0x70) >> 4
  } else {
    // ordinary rows 0-11
    const b1 = s.areaData[y + 1]
    if ((b1 & 0x70) !== 0) {
      let val = b1 & 0x70
      if (val === 0x70 && (b1 & 0x08) !== 0) val = 0x00
      adder = 0
      id = val >> 4
    } else {
      adder = 22
      id = b1 & 0x0f
    }
  }
  runObject(s, x, adder + id, id)
}

/** NormObj/RunAObj: handles the page/column "is this object at our current position" gating,
 * then either continues an in-progress object or starts a new one and dispatches it. */
function runObject(s: AreaParserState, x: number, dispatchIndex: number, id: number): void {
  if (s.areaObjectLength[x] >= 0) {
    HANDLERS[dispatchIndex]?.(s, x, id)
    return
  }
  if (s.areaObjectPageLoc !== s.currentPageLoc) {
    return // object is on a later page; not our concern yet (no backloading support)
  }
  const y = s.areaDataOffset
  const objColumn = (s.areaData[y] & 0xf0) >> 4
  if (objColumn !== s.currentColumnPos) return
  s.areaObjOffsetBuffer[x] = s.areaDataOffset
  incAreaObjOffset(s)
  HANDLERS[dispatchIndex]?.(s, x, id)
}

function incAreaObjOffset(s: AreaParserState): void {
  s.areaDataOffset += 2
  s.areaObjectPageSel = 0
}

/** ProcessAreaData: one column's worth of object-stream processing, across the 3 concurrent object slots. */
function processAreaData(s: AreaParserState): void {
  // Safety net (not in the original): the real ASM's "object is behind the renderer,
  // loop again" mechanism (BehindAreaParserFlag) can spin without making progress if
  // our simplified page-tracking ever misjudges an object as permanently behind.
  // Cap iterations so a bug here degrades to "stop parsing objects" instead of hanging.
  let guard = 0
  do {
    s.behindAreaParserFlag = 0
    for (let x = 2; x >= 0; x--) {
      s.objectOffset = x
      const b0 = s.areaData[s.areaDataOffset]
      if (b0 !== 0xfd && s.areaObjectLength[x] < 0) {
        const b1 = s.areaData[s.areaDataOffset + 1]
        if ((b1 & 0x80) !== 0 && s.areaObjectPageSel === 0) {
          s.areaObjectPageSel = 1
          s.areaObjectPageLoc++
        }
        const rowNibble = b0 & 0x0f
        if (rowNibble === 0x0d) {
          // ASM: only treat as a "page control object" (skip decode, don't reread
          // AreaObjectPageLoc) when d6 is clear AND AreaObjectPageSel is still 0 -
          // both checks branch to CheckRear (normal decode path) independently.
          // An earlier version of this port nested the pageSel check inside the d6
          // check but still unconditionally skipped decode either way, causing
          // AreaObjectPageLoc to desync from CurrentPageLoc and all later objects to
          // be permanently misjudged as "behind the renderer" (see memory/RESEARCH.md).
          if ((b1 & 0x40) === 0 && s.areaObjectPageSel === 0) {
            s.areaObjectPageLoc = b1 & 0x1f
            s.areaObjectPageSel = 1
            incAreaObjOffset(s)
            advanceLength(s, x)
            continue
          }
        }
        if (s.areaObjectPageLoc < s.currentPageLoc) {
          s.behindAreaParserFlag = 1
        } else {
          decodeAreaData(s, x)
        }
      } else {
        decodeAreaData(s, x)
      }
      advanceLength(s, x)
    }
    guard++
  } while (s.behindAreaParserFlag !== 0 && guard < 1000)
}

function advanceLength(s: AreaParserState, x: number): void {
  if (s.areaObjectLength[x] < 0) return
  s.areaObjectLength[x]--
}

/** AreaParserCore's RenderSceneryTerrain: fills MetatileBuffer with background/foreground
 * scenery and terrain for the current column, before ProcessAreaData overwrites with objects. */
function renderSceneryTerrain(s: AreaParserState): void {
  s.metatileBuffer.fill(0)

  if (s.backgroundScenery !== 0) {
    const pageOffset = s.currentPageLoc % 3
    const idx = (pageOffset << 4) + BSceneDataOffsets[s.backgroundScenery - 1] + s.currentColumnPos
    const val = BackSceneryData[idx]
    if (val !== 0) {
      const lowNibble = (val & 0x0f) - 1
      let metatileOffset = lowNibble * 3
      let row = (val & 0xf0) >> 4
      let counter = 3
      for (;;) {
        s.metatileBuffer[row] = BackSceneryMetatiles[metatileOffset]
        metatileOffset++
        row++
        if (row === 0x0b) break
        counter--
        if (counter === 0) break
      }
    }
  }

  if (s.foregroundScenery !== 0) {
    let y = FSceneDataOffsets[s.foregroundScenery - 1]
    for (let col = 0; col < 13; col++) {
      const val = ForeSceneryData[y]
      if (val !== 0) s.metatileBuffer[col] = val
      y++
    }
  }

  let terrainTile: number
  if (s.areaType === AreaType.Water && s.worldNumber === 7) {
    terrainTile = 0x62
  } else {
    terrainTile = TerrainMetatiles[s.areaType]
    if (s.cloudTypeOverride) terrainTile = 0x88
  }

  let col = 0
  let y = s.terrainControl * 2
  outer: for (;;) {
    let bits = TerrainRenderBits[y]
    y++
    if (s.cloudTypeOverride && col !== 0) bits &= 0x08
    for (let bit = 0; bit < 8; bit++) {
      if (bits & Bitmasks[bit]) s.metatileBuffer[col] = terrainTile
      col++
      if (col === 13) break outer
      if (s.areaType === AreaType.Underground && col === 11) terrainTile = 0x54
    }
  }
}

export interface ParsedArea {
  columns: Uint8Array[] // one 13-byte MetatileBuffer per column
}

/**
 * Runs the area parser for `columnCount` columns starting at column 0 / page 0.
 * `objectData` is the level-object byte stream AFTER the 2-byte header.
 */
export function parseArea(
  objectData: Uint8Array,
  header: AreaHeader,
  areaType: number,
  worldNumber: number,
  columnCount: number,
): ParsedArea {
  const s = new AreaParserState(objectData, header, areaType, worldNumber)
  const columns: Uint8Array[] = []

  for (let i = 0; i < columnCount; i++) {
    renderSceneryTerrain(s)
    processAreaData(s)
    columns.push(s.metatileBuffer.slice())

    s.currentColumnPos++
    if ((s.currentColumnPos & 0x0f) === 0) {
      s.currentPageLoc++
    }
    s.currentColumnPos &= 0x0f
  }

  return { columns }
}
