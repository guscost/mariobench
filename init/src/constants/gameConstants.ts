/**
 * World/level numbers, boot offsets, controller buttons, operating modes
 * Auto-extracted from SMBDIS_ASM.txt.
 */

export const World1 = 0
export const World2 = 1
export const World3 = 2
export const World4 = 3
export const World5 = 4
export const World6 = 5
export const World7 = 6
export const World8 = 7
export const Level1 = 0
export const Level2 = 1
export const Level3 = 2
export const Level4 = 3
export const WarmBootOffset = (0x07D6 & 0xFF)
export const ColdBootOffset = (0x07FE & 0xFF)
export const A_Button = 0x80
export const B_Button = 0x40
export const Select_Button = 0x20
export const Start_Button = 0x10
export const Up_Dir = 0x08
export const Down_Dir = 0x04
export const Left_Dir = 0x02
export const Right_Dir = 0x01
export const TitleScreenModeValue = 0
export const GameModeValue = 1
export const VictoryModeValue = 2
export const GameOverModeValue = 3
