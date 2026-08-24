import { Solar } from "lunar-javascript"
import type {
  HeavenlyStem,
  EarthlyBranch,
  FiveElement,
  Pillar,
  FourPillars,
  ManseryeokResult,
  StrengthResult,
} from "@/types"

const STEM_ELEMENTS: Record<HeavenlyStem, FiveElement> = {
  갑: "목", 을: "목", 병: "화", 정: "화", 무: "토",
  기: "토", 경: "금", 신: "금", 임: "수", 계: "수",
}

const BRANCH_ELEMENTS: Record<EarthlyBranch, FiveElement> = {
  자: "수", 축: "토", 인: "목", 묘: "목", 진: "토", 사: "화",
  오: "화", 미: "토", 신: "금", 유: "금", 술: "토", 해: "수",
}

const STEM_YINYANG: Record<HeavenlyStem, "양" | "음"> = {
  갑: "양", 을: "음", 병: "양", 정: "음", 무: "양",
  기: "음", 경: "양", 신: "음", 임: "양", 계: "음",
}

const ELEMENT_NAMES: Record<FiveElement, string> = {
  목: "나무 (木)", 화: "불 (火)", 토: "흙 (土)", 금: "쇠 (金)", 수: "물 (水)",
}

// 한자 → 한글 매핑 (lunar-javascript는 한자를 반환)
const CN_STEM: Record<string, HeavenlyStem> = {
  甲: "갑", 乙: "을", 丙: "병", 丁: "정", 戊: "무",
  己: "기", 庚: "경", 辛: "신", 壬: "임", 癸: "계",
}
const CN_BRANCH: Record<string, EarthlyBranch> = {
  子: "자", 丑: "축", 寅: "인", 卯: "묘", 辰: "진", 巳: "사",
  午: "오", 未: "미", 申: "신", 酉: "유", 戌: "술", 亥: "해",
}
const CN_SHISHEN: Record<string, string> = {
  比肩: "비견", 劫財: "겁재", 劫财: "겁재", 食神: "식신", 傷官: "상관", 伤官: "상관",
  偏財: "편재", 偏财: "편재", 正財: "정재", 正财: "정재", 七殺: "편관", 七杀: "편관",
  偏官: "편관", 正官: "정관", 偏印: "편인", 正印: "정인", 日主: "일주", 日元: "일주",
}
const CN_DISHI: Record<string, string> = {
  長生: "장생", 长生: "장생", 沐浴: "목욕", 冠帶: "관대", 冠带: "관대",
  臨官: "건록", 临官: "건록", 帝旺: "제왕", 衰: "쇠", 病: "병",
  死: "사", 墓: "묘", 絕: "절", 绝: "절", 胎: "태", 養: "양", 养: "양",
}

const toStem = (cn: string): HeavenlyStem => CN_STEM[cn] || "갑"
const toBranch = (cn: string): EarthlyBranch => CN_BRANCH[cn] || "자"
const toShiShen = (cn: string): string => CN_SHISHEN[cn] || cn
const toDiShi = (cn: string): string => CN_DISHI[cn] || cn

/** 일간을 돕는(인성) 오행: 일간을 생하는 오행 */
const GENERATED_BY: Record<FiveElement, FiveElement> = {
  목: "수", 화: "목", 토: "화", 금: "토", 수: "금",
}
/** 일간이 생하는(식상) 오행 */
const GENERATES: Record<FiveElement, FiveElement> = {
  목: "화", 화: "토", 토: "금", 금: "수", 수: "목",
}

function makePillar(
  ganCn: string,
  zhiCn: string,
  tenGodStem: string,
  tenGodBranch: string,
  hideGanCn: string[],
  diShiCn: string
): Pillar {
  const stem = toStem(ganCn)
  const branch = toBranch(zhiCn)
  return {
    stem,
    branch,
    element: STEM_ELEMENTS[stem],
    yinYang: STEM_YINYANG[stem],
    tenGodStem: toShiShen(tenGodStem),
    tenGodBranch: toShiShen(tenGodBranch),
    hiddenStems: hideGanCn.map(toStem),
    diShi: toDiShi(diShiCn),
  }
}

/** 신강/신약 판별 (지장간 가중 + 월령 반영) */
function calculateStrength(
  pillars: FourPillars,
  weighted: Record<FiveElement, number>
): StrengthResult {
  const dayEl = STEM_ELEMENTS[pillars.day.stem]
  const support = weighted[dayEl] + weighted[GENERATED_BY[dayEl]] // 비겁 + 인성
  const total = (Object.values(weighted) as number[]).reduce((a, b) => a + b, 0)
  const supportRatio = total > 0 ? support / total : 0

  // 득령: 월지 본기가 비겁/인성이면 일간이 힘을 얻음
  const monthEl = BRANCH_ELEMENTS[pillars.month.branch]
  const deukRyeong = monthEl === dayEl || monthEl === GENERATED_BY[dayEl]

  // 임계값은 명리 정설이 아닌 휴리스틱: 일간을 돕는 기운(비겁+인성)이 전체의 절반을 넘으면 신강,
  // 월령을 얻었으면(득령) 기준을 낮춰(0.42) 신강으로, 둘 다 약하면(<0.38, 득령 못함) 신약으로 본다.
  let level: StrengthResult["level"]
  if (supportRatio >= 0.5 || (deukRyeong && supportRatio >= 0.42)) level = "신강"
  else if (supportRatio <= 0.38 && !deukRyeong) level = "신약"
  else level = "중화"

  const reason = `${deukRyeong ? "월령을 얻음" : "월령을 얻지 못함"}, 일간을 돕는 기운 비율 ${(supportRatio * 100).toFixed(0)}%`
  return { level, supportRatio, reason }
}

/** 만세력 계산 메인 함수 (lunar-javascript 기반) */
export function calculateManseryeok(
  year: number,
  month: number,
  day: number,
  hour: number = 12
): ManseryeokResult {
  const ec = Solar.fromYmdHms(year, month, day, hour, 0, 0).getLunar().getEightChar()

  const fourPillars: FourPillars = {
    year: makePillar(ec.getYearGan(), ec.getYearZhi(), ec.getYearShiShenGan(), ec.getYearShiShenZhi()[0], ec.getYearHideGan(), ec.getYearDiShi()),
    month: makePillar(ec.getMonthGan(), ec.getMonthZhi(), ec.getMonthShiShenGan(), ec.getMonthShiShenZhi()[0], ec.getMonthHideGan(), ec.getMonthDiShi()),
    day: makePillar(ec.getDayGan(), ec.getDayZhi(), ec.getDayShiShenGan(), ec.getDayShiShenZhi()[0], ec.getDayHideGan(), ec.getDayDiShi()),
    hour: makePillar(ec.getTimeGan(), ec.getTimeZhi(), ec.getTimeShiShenGan(), ec.getTimeShiShenZhi()[0], ec.getTimeHideGan(), ec.getTimeDiShi()),
  }

  const allPillars = [fourPillars.year, fourPillars.month, fourPillars.day, fourPillars.hour]

  // 보이는 8글자 기준 오행 분포 (UI 바 용도, 합 = 8)
  const elementBalance: Record<FiveElement, number> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 }
  for (const p of allPillars) {
    elementBalance[STEM_ELEMENTS[p.stem]] += 1
    elementBalance[BRANCH_ELEMENTS[p.branch]] += 1
  }

  // 지장간 포함 가중 오행 분포 (신강/신약·용신 분석용)
  const elementWeighted: Record<FiveElement, number> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 }
  const HIDDEN_WEIGHT = [1, 0.5, 0.3] // 본기·중기·여기
  for (const p of allPillars) {
    elementWeighted[STEM_ELEMENTS[p.stem]] += 1
    ;(p.hiddenStems || []).forEach((h, i) => {
      elementWeighted[STEM_ELEMENTS[h]] += HIDDEN_WEIGHT[i] ?? 0.3
    })
  }

  // 십성 분포 (천간 3개[일간 제외] + 지지 본기 4개)
  const tenGodCount: Record<string, number> = {}
  for (const p of allPillars) {
    if (p.tenGodStem && p.tenGodStem !== "일주") tenGodCount[p.tenGodStem] = (tenGodCount[p.tenGodStem] || 0) + 1
    if (p.tenGodBranch) tenGodCount[p.tenGodBranch] = (tenGodCount[p.tenGodBranch] || 0) + 1
  }

  const dominantElement = (Object.entries(elementBalance) as [FiveElement, number][])
    .sort((a, b) => b[1] - a[1])[0][0]

  const strength = calculateStrength(fourPillars, elementWeighted)

  // 용신 방향: 신강이면 식상·재·관(설기/극), 신약이면 인성·비겁(생조)
  const dayEl = STEM_ELEMENTS[fourPillars.day.stem]
  const yongsin: FiveElement[] = strength.level === "신약"
    ? [GENERATED_BY[dayEl], dayEl]
    : strength.level === "신강"
      ? [GENERATES[dayEl], GENERATES[GENERATES[dayEl]]] // 식상, 재성
      : [GENERATES[dayEl], GENERATED_BY[dayEl]] // 중화: 흐름·균형

  const keyTags = buildKeyTags(fourPillars, tenGodCount, strength, elementBalance)
  const summary = generateSummary(fourPillars, dominantElement, elementBalance, tenGodCount, strength, yongsin, elementWeighted)

  return { fourPillars, dominantElement, elementBalance, elementWeighted, tenGodCount, strength, yongsin, keyTags, summary }
}

function buildKeyTags(
  pillars: FourPillars,
  tenGodCount: Record<string, number>,
  strength: StrengthResult,
  balance: Record<FiveElement, number>
): string[] {
  const tags: string[] = [strength.level]
  // 가장 강한 십성
  const topGod = Object.entries(tenGodCount).sort((a, b) => b[1] - a[1])[0]
  if (topGod && topGod[1] >= 2) tags.push(`${topGod[0]} 강함`)
  // 일지 십성 (배우자궁)
  if (pillars.day.tenGodBranch) tags.push(`일지 ${pillars.day.tenGodBranch}`)
  // 일주 12운성
  if (pillars.day.diShi) tags.push(`일주 ${pillars.day.diShi}`)
  // 부족 오행
  const missing = (Object.entries(balance) as [FiveElement, number][]).filter(([, v]) => v === 0).map(([k]) => k)
  if (missing.length > 0) tags.push(`${missing.join("·")} 없음`)
  return tags
}

function generateSummary(
  pillars: FourPillars,
  dominant: FiveElement,
  balance: Record<FiveElement, number>,
  tenGodCount: Record<string, number>,
  strength: StrengthResult,
  yongsin: FiveElement[],
  weighted: Record<FiveElement, number>
): string {
  const dayMaster = pillars.day.stem
  const dayElement = STEM_ELEMENTS[dayMaster]
  const fmtPillar = (label: string, p: Pillar) =>
    `  ${label}: ${p.stem}${p.branch} · 천간 ${p.tenGodStem} · 지지 ${p.tenGodBranch} · 운성 ${p.diShi}`
  const tenGodStr = Object.entries(tenGodCount)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}${v}`)
    .join(" ")
  const hiddenStr = [
    `연(${(pillars.year.hiddenStems || []).join("")})`,
    `월(${(pillars.month.hiddenStems || []).join("")})`,
    `일(${(pillars.day.hiddenStems || []).join("")})`,
    `시(${(pillars.hour.hiddenStems || []).join("")})`,
  ].join(" ")

  const lines = [
    `일간(日干): ${dayMaster} (${ELEMENT_NAMES[dayElement]}, ${pillars.day.yinYang})`,
    `신강/신약: ${strength.level} (${strength.reason})`,
    `일주 12운성: ${pillars.day.diShi}`,
    ``,
    `사주 원국 (십성·운성):`,
    fmtPillar("연주", pillars.year),
    fmtPillar("월주", pillars.month),
    fmtPillar("일주", pillars.day),
    fmtPillar("시주", pillars.hour),
    ``,
    `십성 분포: ${tenGodStr}`,
    `지장간: ${hiddenStr}`,
    `오행 분포(천간+지지): 목${balance.목} 화${balance.화} 토${balance.토} 금${balance.금} 수${balance.수}`,
    `지장간 포함 가중 오행: 목${weighted.목.toFixed(1)} 화${weighted.화.toFixed(1)} 토${weighted.토.toFixed(1)} 금${weighted.금.toFixed(1)} 수${weighted.수.toFixed(1)}`,
    `지배 오행: ${ELEMENT_NAMES[dominant]}`,
    `용신 방향(참고): ${yongsin.map((e) => ELEMENT_NAMES[e]).join(", ")}`,
  ]

  const missing = (Object.entries(balance) as [FiveElement, number][])
    .filter(([, v]) => v === 0)
    .map(([k]) => ELEMENT_NAMES[k])
  if (missing.length > 0) lines.push(`부족한 오행: ${missing.join(", ")}`)

  return lines.join("\n")
}

/** 현재 세운(올해 간지) - 입춘 기준 */
export function currentSaeun(date: Date = new Date()): string {
  const ec = Solar.fromYmdHms(date.getFullYear(), date.getMonth() + 1, date.getDate(), 12, 0, 0)
    .getLunar().getEightChar()
  return `${toStem(ec.getYearGan())}${toBranch(ec.getYearZhi())}`
}

// ===== 궁합 분석 시스템 =====

/** 천간합 (天干合) - 합이 되는 천간 쌍 */
const STEM_COMBINATIONS: [HeavenlyStem, HeavenlyStem, string][] = [
  ["갑", "기", "갑기합토(甲己合土) - 중후하고 신뢰가 깊은 관계"],
  ["을", "경", "을경합금(乙庚合金) - 의리와 결속력이 강한 관계"],
  ["병", "신", "병신합수(丙辛合水) - 지적이고 로맨틱한 관계"],
  ["정", "임", "정임합목(丁壬合木) - 성장을 돕는 관계"],
  ["무", "계", "무계합화(戊癸合火) - 열정적이고 활력 넘치는 관계"],
]

/** 지지 육합 (地支六合) */
const BRANCH_COMBINATIONS: [EarthlyBranch, EarthlyBranch, string][] = [
  ["자", "축", "자축합토 - 은밀하고 깊은 정"],
  ["인", "해", "인해합목 - 함께 성장하는 관계"],
  ["묘", "술", "묘술합화 - 열정적인 끌림"],
  ["진", "유", "진유합금 - 단단한 신뢰"],
  ["사", "신", "사신합수 - 지적 교감"],
  ["오", "미", "오미합 - 따뜻한 정"],
]

/** 지지 삼합 (地支三合) */
const BRANCH_TRIPLES: [EarthlyBranch[], FiveElement, string][] = [
  [["신", "자", "진"], "수", "수국삼합 - 지혜와 소통의 조합"],
  [["해", "묘", "미"], "목", "목국삼합 - 성장과 창의의 조합"],
  [["인", "오", "술"], "화", "화국삼합 - 열정과 활력의 조합"],
  [["사", "유", "축"], "금", "금국삼합 - 결단과 실행의 조합"],
]

/** 지지충 (地支衝) - 충돌하는 지지 쌍 */
const BRANCH_CLASHES: [EarthlyBranch, EarthlyBranch, string][] = [
  ["자", "오", "자오충 - 감정 충돌, 밀당이 심할 수 있음"],
  ["축", "미", "축미충 - 가치관 차이"],
  ["인", "신", "인신충 - 주도권 경쟁"],
  ["묘", "유", "묘유충 - 성격 충돌"],
  ["진", "술", "진술충 - 고집 대 고집"],
  ["사", "해", "사해충 - 방향성 차이"],
]

/** 십성 관계 판별 (내 일간 기준으로 상대가 나에게 어떤 십성인지) */
export function getTenGodRelation(myStem: HeavenlyStem, otherStem: HeavenlyStem): string {
  const myEl = STEM_ELEMENTS[myStem]
  const otherEl = STEM_ELEMENTS[otherStem]
  const myYY = STEM_YINYANG[myStem]
  const otherYY = STEM_YINYANG[otherStem]
  const same = myYY === otherYY

  if (myEl === otherEl) return same ? "비견(比肩) - 동지, 라이벌" : "겁재(劫財) - 경쟁적 동반자"

  const gen: Record<FiveElement, FiveElement> = { 목: "화", 화: "토", 토: "금", 금: "수", 수: "목" }
  const ctrl: Record<FiveElement, FiveElement> = { 목: "토", 토: "수", 수: "화", 화: "금", 금: "목" }

  if (gen[myEl] === otherEl) return same ? "식신(食神) - 편안한 관계" : "상관(傷官) - 자극적인 관계"
  if (gen[otherEl] === myEl) return same ? "편인(偏印) - 은근한 지지" : "정인(正印) - 든든한 후원자"
  if (ctrl[myEl] === otherEl) return same ? "편재(偏財) - 로맨틱한 끌림" : "정재(正財) - 안정적 애정"
  if (ctrl[otherEl] === myEl) return same ? "편관(偏官) - 강렬한 끌림" : "정관(正官) - 존경과 신뢰"

  return "특수 관계"
}

/** 조후(調候) 보완 분석 */
function analyzeJohu(a: ManseryeokResult, b: ManseryeokResult): { score: number; desc: string } {
  const aBalance = a.elementBalance
  const bBalance = b.elementBalance

  // 사주가 차가운지(금수 과다) 뜨거운지(목화 과다) 판단
  const aHot = aBalance.화 + aBalance.목
  const aCold = aBalance.금 + aBalance.수
  const bHot = bBalance.화 + bBalance.목
  const bCold = bBalance.금 + bBalance.수

  const aTemp = aHot - aCold // 양수면 뜨거움, 음수면 차가움
  const bTemp = bHot - bCold

  // 서로 반대 온도면 조후 보완
  if ((aTemp > 2 && bTemp < -1) || (aTemp < -1 && bTemp > 2)) {
    return { score: 15, desc: "조후 보완이 탁월합니다. 한쪽의 차가움을 다른 쪽의 따뜻함이 녹여주는 형국이에요." }
  }
  if ((aTemp > 0 && bTemp < 0) || (aTemp < 0 && bTemp > 0)) {
    return { score: 8, desc: "조후가 적당히 보완됩니다. 서로의 기운이 균형을 맞춰줘요." }
  }
  if ((aTemp > 2 && bTemp > 2) || (aTemp < -2 && bTemp < -2)) {
    return { score: -5, desc: "조후 편중 주의. 둘 다 비슷한 기운이라 한쪽으로 치우칠 수 있어요." }
  }
  return { score: 0, desc: "조후 영향은 보통 수준입니다." }
}

/** 두 사람의 전반적 궁합 분석 */
export function calculateCompatibility(
  a: ManseryeokResult,
  b: ManseryeokResult
): { score: number; strengths: string[]; weaknesses: string[] } {
  const strengths: string[] = []
  const weaknesses: string[] = []
  let score = 50

  const stemA = a.fourPillars.day.stem
  const stemB = b.fourPillars.day.stem
  const dayA = STEM_ELEMENTS[stemA]
  const dayB = STEM_ELEMENTS[stemB]

  // ① 일간 상생/상극
  const generating: [FiveElement, FiveElement][] = [
    ["목", "화"], ["화", "토"], ["토", "금"], ["금", "수"], ["수", "목"],
  ]
  const overcoming: [FiveElement, FiveElement][] = [
    ["목", "토"], ["토", "수"], ["수", "화"], ["화", "금"], ["금", "목"],
  ]

  if (generating.some(([x, y]) => (x === dayA && y === dayB) || (x === dayB && y === dayA))) {
    score += 12
    strengths.push(`오행 상생: ${dayA}(${stemA})과 ${dayB}(${stemB})가 서로를 살려주는 관계`)
  }
  if (overcoming.some(([x, y]) => (x === dayA && y === dayB) || (x === dayB && y === dayA))) {
    score -= 8
    weaknesses.push(`오행 상극: ${dayA}(${stemA})과 ${dayB}(${stemB}) 사이에 견제가 있는 관계`)
  }
  if (dayA === dayB) {
    score += 3
    strengths.push(`동일 오행: 둘 다 ${dayA} 기운이라 서로 이해가 빠른 관계`)
  }

  // ② 천간합
  for (const [s1, s2, desc] of STEM_COMBINATIONS) {
    if ((stemA === s1 && stemB === s2) || (stemA === s2 && stemB === s1)) {
      score += 18
      strengths.push(`천간합(天干合): ${desc}`)
      break
    }
  }

  // ③ 음양 조화
  if (a.fourPillars.day.yinYang !== b.fourPillars.day.yinYang) {
    score += 8
    strengths.push(`음양 조화: ${stemA}(${a.fourPillars.day.yinYang})과 ${stemB}(${b.fourPillars.day.yinYang})가 서로 보완`)
  }

  // ④ 지지 육합 (일지 기준)
  const branchA = a.fourPillars.day.branch
  const branchB = b.fourPillars.day.branch
  for (const [b1, b2, desc] of BRANCH_COMBINATIONS) {
    if ((branchA === b1 && branchB === b2) || (branchA === b2 && branchB === b1)) {
      score += 15
      strengths.push(`지지 육합: ${branchA}${branchB} ${desc}`)
      break
    }
  }

  // ⑤ 지지 삼합 (두 사람 일지가 삼합에 포함)
  for (const [branches, el, desc] of BRANCH_TRIPLES) {
    if (branches.includes(branchA) && branches.includes(branchB) && branchA !== branchB) {
      score += 10
      strengths.push(`지지 삼합: ${el}국(${branchA}+${branchB}) ${desc}`)
      break
    }
  }

  // ⑥ 지지충
  for (const [c1, c2, desc] of BRANCH_CLASHES) {
    if ((branchA === c1 && branchB === c2) || (branchA === c2 && branchB === c1)) {
      score -= 12
      weaknesses.push(`지지충: ${branchA}${branchB} ${desc}`)
      break
    }
  }

  // ⑦ 연지(년주) 궁합도 체크
  const yearBrA = a.fourPillars.year.branch
  const yearBrB = b.fourPillars.year.branch
  for (const [b1, b2, desc] of BRANCH_COMBINATIONS) {
    if ((yearBrA === b1 && yearBrB === b2) || (yearBrA === b2 && yearBrB === b1)) {
      score += 5
      strengths.push(`연지 육합: 띠 궁합이 좋음 (${yearBrA}${yearBrB} ${desc.split(" - ")[0]})`)
      break
    }
  }
  for (const [c1, c2, desc] of BRANCH_CLASHES) {
    if ((yearBrA === c1 && yearBrB === c2) || (yearBrA === c2 && yearBrB === c1)) {
      score -= 5
      weaknesses.push(`연지충: 띠 충돌 (${yearBrA}${yearBrB} ${desc.split(" - ")[0]})`)
      break
    }
  }

  // ⑧ 십성 관계
  const tenGod = getTenGodRelation(stemA, stemB)
  if (tenGod.includes("정재") || tenGod.includes("정관")) {
    score += 10
    strengths.push(`십성: ${tenGod}`)
  } else if (tenGod.includes("편재") || tenGod.includes("편관")) {
    score += 6
    strengths.push(`십성: ${tenGod}`)
  } else if (tenGod.includes("식신") || tenGod.includes("정인")) {
    score += 7
    strengths.push(`십성: ${tenGod}`)
  } else if (tenGod.includes("겁재") || tenGod.includes("상관")) {
    score -= 3
    weaknesses.push(`십성: ${tenGod}`)
  } else {
    strengths.push(`십성: ${tenGod}`)
  }

  // ⑨ 오행 상호보완
  const elements: FiveElement[] = ["목", "화", "토", "금", "수"]
  let complementCount = 0
  for (const el of elements) {
    if (a.elementBalance[el] === 0 && b.elementBalance[el] > 0) {
      complementCount++
    }
    if (b.elementBalance[el] === 0 && a.elementBalance[el] > 0) {
      complementCount++
    }
  }
  if (complementCount >= 3) {
    score += 12
    strengths.push(`오행 상호보완 탁월: 서로에게 없는 기운을 ${complementCount}개나 채워줌`)
  } else if (complementCount >= 1) {
    score += complementCount * 3
    strengths.push(`오행 보완: 서로 부족한 오행을 ${complementCount}개 채워주는 관계`)
  }

  // ⑩ 조후 분석
  const johu = analyzeJohu(a, b)
  score += johu.score
  if (johu.score > 0) {
    strengths.push(`조후(調候): ${johu.desc}`)
  } else if (johu.score < 0) {
    weaknesses.push(`조후(調候): ${johu.desc}`)
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    strengths,
    weaknesses,
  }
}
