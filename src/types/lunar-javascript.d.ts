declare module "lunar-javascript" {
  export interface EightChar {
    getYear(): string
    getMonth(): string
    getDay(): string
    getTime(): string
    getYearGan(): string
    getMonthGan(): string
    getDayGan(): string
    getTimeGan(): string
    getYearZhi(): string
    getMonthZhi(): string
    getDayZhi(): string
    getTimeZhi(): string
    getYearShiShenGan(): string
    getMonthShiShenGan(): string
    getDayShiShenGan(): string
    getTimeShiShenGan(): string
    getYearShiShenZhi(): string[]
    getMonthShiShenZhi(): string[]
    getDayShiShenZhi(): string[]
    getTimeShiShenZhi(): string[]
    getYearHideGan(): string[]
    getMonthHideGan(): string[]
    getDayHideGan(): string[]
    getTimeHideGan(): string[]
    getYearDiShi(): string
    getMonthDiShi(): string
    getDayDiShi(): string
    getTimeDiShi(): string
    getYearNaYin(): string
  }

  export interface Lunar {
    getEightChar(): EightChar
  }

  export interface Solar {
    getLunar(): Lunar
  }

  export const Solar: {
    fromYmdHms(year: number, month: number, day: number, hour: number, minute: number, second: number): Solar
    fromYmd(year: number, month: number, day: number): Solar
  }
}
