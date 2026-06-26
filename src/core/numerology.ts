/**
 * 수비학 · 점성학 · 구성기학 · 수리성명학 — 순수 계산 함수
 *
 * 결정론적(부작용 없음)이며 LLM/DB 의존이 전혀 없다.
 * 웹 API(/api/manseryeok)와 MCP 서버(/api/mcp)가 공유하는 단일 진실 소스.
 */

// 수리성명학: 한글 이름 획수 계산
// 주의: 전통 수리성명학은 한자 획수(원획) 기준이나, 본 앱은 한글 입력만 받으므로
// 한글 자모 곡획법(획을 그을 때의 실제 붓 움직임 수) 한 유파의 표를 사용한다.
// 결과는 단정이 아닌 참고용으로 LLM에 전달된다.
const CHO_STROKES = [2, 4, 1, 4, 4, 5, 2, 4, 9, 2, 4, 1, 3, 4, 4, 3, 4, 4, 3] // ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ (수리성명학 곡획 기준)
const JUNG_STROKES = [2, 3, 3, 4, 2, 3, 3, 4, 2, 4, 5, 3, 3, 2, 4, 5, 3, 3, 1, 2, 1] // ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ
const JONG_STROKES = [0, 2, 4, 5, 1, 4, 5, 4, 5, 6, 8, 10, 7, 9, 10, 7, 2, 4, 6, 2, 4, 1, 3, 4, 3, 4, 4, 3] // ""ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ

function syllableStrokes(ch: string): number {
  const code = ch.charCodeAt(0) - 0xac00
  if (code < 0 || code > 11171) return 0 // 한글 음절이 아니면 0
  const cho = Math.floor(code / 588)
  const jung = Math.floor((code % 588) / 28)
  const jong = code % 28
  return (CHO_STROKES[cho] || 0) + (JUNG_STROKES[jung] || 0) + (JONG_STROKES[jong] || 0)
}

export function calculateNameNumerology(
  name: string
): { total: number; suri: number; perChar: { char: string; strokes: number }[] } {
  const perChar = [...name.trim()]
    .filter((c) => c.charCodeAt(0) >= 0xac00 && c.charCodeAt(0) <= 0xd7a3)
    .map((char) => ({ char, strokes: syllableStrokes(char) }))
  const total = perChar.reduce((s, c) => s + c.strokes, 0)
  // 81수리: 81 초과 시 81을 뺀 나머지 (1~81)
  const suri = total === 0 ? 0 : ((total - 1) % 81) + 1
  return { total, suri, perChar }
}

// 수비학: 생명경로수 계산
export function calculateLifePath(y: number, m: number, d: number): number | null {
  if (!y || !m || !d) return null
  const sum = String(y) + String(m) + String(d)
  let total = 0
  for (const ch of sum) total += parseInt(ch)
  while (total > 9 && total !== 11 && total !== 22 && total !== 33) {
    let next = 0
    for (const ch of String(total)) next += parseInt(ch)
    total = next
  }
  return total
}

// 점성학: 태양 별자리
export function getZodiacSign(m: number, d: number): string | null {
  if (!m || !d) return null
  const signs = [
    [1, 20, "물병자리"], [2, 19, "물고기자리"], [3, 21, "양자리"], [4, 20, "황소자리"],
    [5, 21, "쌍둥이자리"], [6, 21, "게자리"], [7, 23, "사자자리"], [8, 23, "처녀자리"],
    [9, 23, "천칭자리"], [10, 23, "전갈자리"], [11, 22, "사수자리"], [12, 22, "염소자리"],
  ] as [number, number, string][]
  for (let i = signs.length - 1; i >= 0; i--) {
    if (m === signs[i][0] && d >= signs[i][1]) return signs[i][2]
    if (m === signs[i][0] + 1 && d < signs[(i + 1) % 12][1]) return signs[i][2]
  }
  if (m === 1 && d < 20) return "염소자리"
  return signs[m - 1]?.[2] || null
}

// 구성기학: 본명성 계산
export function calculateKua(y: number, m: number, d: number): number | null {
  if (!y) return null
  // 입춘 전이면 전년도
  const adjustedYear = (m < 2 || (m === 2 && d < 4)) ? y - 1 : y
  let sum = 0
  for (const ch of String(adjustedYear)) sum += parseInt(ch)
  while (sum > 9) {
    let next = 0
    for (const ch of String(sum)) next += parseInt(ch)
    sum = next
  }
  return ((11 - sum) % 9) || 9
}
