/**
 * NES hardware register addresses (PPU, APU, DMA, controller ports)
 * Auto-extracted from SMBDIS_ASM.txt.
 */

export const PPU_CTRL_REG1 = 0x2000
export const PPU_CTRL_REG2 = 0x2001
export const PPU_STATUS = 0x2002
export const PPU_SPR_ADDR = 0x2003
export const PPU_SPR_DATA = 0x2004
export const PPU_SCROLL_REG = 0x2005
export const PPU_ADDRESS = 0x2006
export const PPU_DATA = 0x2007
export const SND_REGISTER = 0x4000
export const SND_SQUARE1_REG = 0x4000
export const SND_SQUARE2_REG = 0x4004
export const SND_TRIANGLE_REG = 0x4008
export const SND_NOISE_REG = 0x400C
export const SND_DELTA_REG = 0x4010
export const SND_MASTERCTRL_REG = 0x4015
export const SPR_DMA = 0x4014
export const JOYPAD_PORT = 0x4016
export const JOYPAD_PORT1 = 0x4016
export const JOYPAD_PORT2 = 0x4017
