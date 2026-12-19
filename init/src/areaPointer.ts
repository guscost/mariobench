import { AreaHeader, decodeAreaHeader } from './areaParser'
import {
  AreaAddrOffsets,
  AreaDataHOffsets,
  EnemyAddrHOffsets,
  WorldAddrOffsets,
} from './constants/areaPointers'
import { E_GroundArea6, L_GroundArea6 } from './constants/levelData1_1'

export interface AreaDataSources {
  areaData: readonly (Uint8Array | undefined)[]
  enemyData: readonly (Uint8Array | undefined)[]
}

const areaData: (Uint8Array | undefined)[] = []
const enemyData: (Uint8Array | undefined)[] = []
areaData[AreaDataHOffsets[1] + 5] = L_GroundArea6
enemyData[EnemyAddrHOffsets[1] + 5] = E_GroundArea6

/** Data streams currently extracted into TypeScript, indexed like the original pointer tables. */
export const availableAreaData: AreaDataSources = { areaData, enemyData }

export interface ResolvedAreaData {
  areaPointer: number
  areaType: number
  areaDataOffset: number
  enemyDataOffset: number
  header: AreaHeader
  areaData: Uint8Array
  objectData: Uint8Array
  enemyData: Uint8Array
}

/** GetAreaType: pointer bits d6-d5 encode water, ground, underground, or castle. */
export function getAreaType(areaPointer: number): number {
  return (areaPointer & 0x60) >> 5
}

/** FindAreaPointer: resolve WorldNumber and AreaNumber through the two offset tables. */
export function findAreaPointer(worldNumber: number, areaNumber: number): number {
  const worldOffset = WorldAddrOffsets[worldNumber]
  if (worldOffset === undefined) {
    throw new RangeError(`Invalid world number: ${worldNumber}`)
  }
  const areaPointer = AreaAddrOffsets[worldOffset + areaNumber]
  if (areaPointer === undefined) {
    throw new RangeError(`Invalid area number ${areaNumber} for world ${worldNumber}`)
  }
  return areaPointer
}

/** GetAreaDataAddrs: resolve a packed pointer into the original level/enemy table indices. */
export function getAreaDataAddrs(
  areaPointer: number,
  sources: AreaDataSources = availableAreaData,
): ResolvedAreaData {
  const areaType = getAreaType(areaPointer)
  const areaAddrsLOffset = areaPointer & 0x1f
  const areaDataOffset = AreaDataHOffsets[areaType] + areaAddrsLOffset
  const enemyDataOffset = EnemyAddrHOffsets[areaType] + areaAddrsLOffset
  const selectedAreaData = sources.areaData[areaDataOffset]
  const selectedEnemyData = sources.enemyData[enemyDataOffset]

  if (selectedAreaData === undefined || selectedEnemyData === undefined) {
    throw new RangeError(
      `Area data is not available for pointer 0x${areaPointer.toString(16).padStart(2, '0')} ` +
        `(area index ${areaDataOffset}, enemy index ${enemyDataOffset})`,
    )
  }
  if (selectedAreaData.length < 3) {
    throw new RangeError('Area data must contain a two-byte header and an object stream')
  }

  return {
    areaPointer,
    areaType,
    areaDataOffset,
    enemyDataOffset,
    header: decodeAreaHeader(selectedAreaData[0], selectedAreaData[1]),
    areaData: selectedAreaData,
    objectData: selectedAreaData.slice(2),
    enemyData: selectedEnemyData,
  }
}

export function resolveAreaData(worldNumber: number, areaNumber: number): ResolvedAreaData {
  return getAreaDataAddrs(findAreaPointer(worldNumber, areaNumber))
}
