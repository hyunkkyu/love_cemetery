import { NextRequest, NextResponse } from "next/server"
import { callLLM } from "@/lib/llm"
import type { ChatMessage } from "@/lib/llm"
import { connectDB } from "@/lib/db/mongoose"
import { AiLog, Grave, UserData } from "@/lib/db/models"
import { auth } from "@/lib/auth"
import { currentSaeun } from "@/lib/manseryeok"

export const maxDuration = 60

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    const uid = (session?.user as { id?: string })?.id

    // 비로그인: IP 기반 1회 무료 허용
    const { checkRateLimit } = await import("@/lib/rate-limit")
    if (!uid) {
      const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
      const guestKey = `guest-${ip}`
      if (!checkRateLimit(guestKey, 1, 24 * 60 * 60 * 1000)) {
        return NextResponse.json({ interpretation: "⚠️ 비로그인 무료 분석은 1회까지입니다. 회원가입하면 무제한!" }, { status: 401 })
      }
    } else {
      if (!checkRateLimit(uid, 5, 60000)) return NextResponse.json({ interpretation: "⚠️ 너무 많은 요청입니다. 1분 후 다시 시도해주세요." }, { status: 429 })
    }
    const body = await request.json()
    const { manseryeok, birthDate, gender, name, mbti, category, question } = body
    const genderLabel = gender === "M" ? "남성" : gender === "F" ? "여성" : "미입력"

    // 연장질문(멀티턴): 이전 분석 전문 + 사주 raw를 맥락으로 유지하고 대화 이어가기
    const followupQuestion: string | undefined = body.followupQuestion
    if (followupQuestion) {
      const prevAnalysis: string = body.prevAnalysis || ""
      const history: { role: "user" | "ai"; text: string }[] = Array.isArray(body.chatHistory) ? body.chatHistory : []
      const FOLLOWUP_COST = 50

      // 첫 질문은 무료, 이후 50코인을 서버에서 원자적으로 차감 (실패 시 환불)
      let charged = false
      if (uid && body.isFirstChat === false) {
        await connectDB()
        const spent = await UserData.findOneAndUpdate(
          { userId: uid, coins: { $gte: FOLLOWUP_COST } },
          { $inc: { coins: -FOLLOWUP_COST } },
          { new: true }
        ).lean()
        if (!spent) {
          return NextResponse.json({ interpretation: "⚠️ 코인이 부족합니다. (1회 50코인, 첫 질문은 무료!)" }, { status: 402 })
        }
        charged = true
      }

      const refund = async (): Promise<number | undefined> => {
        if (!uid || !charged) return undefined
        const r = await UserData.findOneAndUpdate({ userId: uid }, { $inc: { coins: FOLLOWUP_COST } }, { new: true }).lean()
        return (r as { coins?: number } | null)?.coins
      }

      const messages: ChatMessage[] = [
        {
          role: "user",
          content: `[내 사주 원국 데이터]\n${manseryeok?.summary || "데이터 없음"}\n\n위 사주를 종합 분석해줘.`,
        },
        { role: "assistant", content: prevAnalysis || "(이전 분석 결과)" },
      ]
      for (const h of history) {
        messages.push({ role: h.role === "user" ? "user" : "assistant", content: h.text })
      }
      messages.push({
        role: "user",
        content: `${followupQuestion}\n\n(위 사주 데이터의 십성·신강약·용신 근거를 인용해서, 앞선 분석과 일관되게 답해줘. 새 질문에 핵심만 간결히.)`,
      })

      let followAnswer: string
      try {
        followAnswer = await callLLM(messages, "heavy", "fortune")
      } catch (e) {
        const coins = await refund()
        const msg = e instanceof Error ? e.message : "답변 중 오류"
        return NextResponse.json({ interpretation: `⚠️ ${msg} (코인은 환불되었어요)`, coins }, { status: 500 })
      }
      if (!followAnswer || followAnswer.startsWith("⚠️")) {
        const coins = await refund()
        return NextResponse.json({ interpretation: followAnswer || "⚠️ 답변을 가져올 수 없습니다. (코인은 환불되었어요)", coins }, { status: 502 })
      }

      let coins: number | undefined
      try {
        await connectDB()
        const u = await UserData.findOne({ userId: uid }).lean()
        coins = (u as { coins?: number } | null)?.coins
        await AiLog.create({ userId: uid, type: "manseryeok-followup", input: { birthDate, name, question: followupQuestion }, output: followAnswer, model: "gpt-4.1-mini" })
      } catch { /* 저장 실패해도 결과는 반환 */ }
      return NextResponse.json({ interpretation: followAnswer, coins })
    }

    // 생년월일에서 수비학/점성학 정보 추출
    const [year, month, day] = (birthDate || "").split("-").map(Number)
    const lifePathNumber = calculateLifePath(year, month, day)
    const zodiacSign = getZodiacSign(month, day)
    const kuaNumber = calculateKua(year, month, day)
    const nameSuri = name ? calculateNameNumerology(name) : null
    const saeun = currentSaeun()

    // 분석 범위 결정
    let focusArea = ""
    if (category) {
      const categories: Record<string, string> = {
        love: "연애운/결혼운/이상형/연애 시기",
        career: "직업적성/재물운/사업운/투자운",
        health: "체질/건강 취약점/양생법",
        personality: "내면 성격/무의식 패턴/숨은 재능",
        timing: "올해 운세/전환기/주의 시기/대운 흐름",
        relation: "대인관계 패턴/궁합 유형/인연의 특징",
      }
      focusArea = categories[category] || ""
    }

    // 로그인 유저: 과거 연애(묘비) 기록 가져오기
    let graveContext = ""
    if (uid) {
      try {
        await connectDB()
        const graves = await Grave.find({ userId: uid }).lean()
        if (graves.length > 0) {
          const summaries = graves.map((g) => {
            const doc = g as Record<string, unknown>
            const compat = doc.compatibility as Record<string, unknown> | undefined
            return `- ${doc.nickname}: 사인=${doc.causeOfDeath || "미상"}, 궁합=${compat?.score || "?"}점, 사연=${(doc.graveReason as string || "").slice(0, 80)}`
          }).join("\n")
          graveContext = `\n[과거 연애 기록 (${graves.length}건)]\n${summaries}\n→ 이 패턴을 참고하여 연애운/대인관계 분석 시 반복되는 문제점이나 성장 포인트를 짚어주세요.\n`
        }
      } catch { /* ignore */ }
    }

    const prompt = `아래 사주/운명학 데이터를 바탕으로, 일상 언어로 쉽게 분석해주세요.
전문 용어는 괄호 안에만 짧게, 본문은 누구나 알아들을 수 있게.

[기본 정보]
${name ? `이름: ${name}` : ""}
성별: ${genderLabel}
생년월일: ${birthDate || "미입력"}

[성별 참고]
${gender === "M" ? "남성 → 재성=연애상대, 관성=직장/권위" : gender === "F" ? "여성 → 관성=연애상대, 재성=재물" : "성별 미입력"}

[사주 데이터 (반드시 이 구체적 근거를 인용해 분석할 것)]
${manseryeok?.summary || "데이터 없음"}

[올해 세운(歲運)]
${saeun} 년 (${new Date().getFullYear()}년) — 위 사주의 십성·용신과 올해 간지의 관계로 올해 흐름을 짚어주세요

[추가 참고 데이터]
- 생명경로수(수비학): ${lifePathNumber || "계산 불가"}
- 태양 별자리(점성학): ${zodiacSign || "계산 불가"}
- 본명성(구성기학): ${kuaNumber || "계산 불가"}
${nameSuri ? `- 수리성명학: 이름 "${name}" 총획 ${nameSuri.total}획 (글자별 ${nameSuri.perChar.map((c) => `${c.char}=${c.strokes}`).join(", ")}), 수리 ${nameSuri.suri}수 → 이 획수의 길흉을 해석에 반영` : ""}
${mbti ? `- MBTI: ${mbti} → 사주(특히 십성·신강약)로 본 성격과 MBTI 자기 인식의 일치점·괴리를 짚어주세요` : ""}

${graveContext}${focusArea ? `[집중 분석 주제]: ${focusArea}` : ""}
${question ? `[사용자 질문]: ${question}` : ""}

## 분석 규칙 (가장 중요)

1. **반드시 위 사주의 고유한 데이터(일간, 십성 분포, 신강/신약, 지장간, 12운성, 용신)를 직접 인용**해서 분석하세요. "오행이 어떻다" 식의 누구에게나 해당하는 일반론은 금지.
   - 나쁜 예: "당신은 열정적이고 리더십이 있어요" (근거 없는 일반론)
   - 좋은 예: "관성이 약하고 식상이 강해서(상관 2개), 조직의 통제를 답답해하고 자기 방식대로 풀어가려는 기질이 강해요"
2. **신강/신약과 용신을 해석의 중심축**으로 삼으세요. 같은 일간이라도 신강이냐 신약이냐에 따라 조언이 정반대가 됩니다.
3. 사주 전문 용어는 괄호로 짧게: "결단력이 강해요 (경금 일간, 신강)"
4. 여러 학문이 **실제로 같은 결론**을 가리킬 때만 "사주와 ${zodiacSign ? "점성학" : "수비학"} 모두 ~를 가리킵니다" 식으로 교차검증을 언급하세요. 데이터를 지어내지 마세요.
5. 실생활 조언 필수, 용신 방향과 연결: "용신이 ~라서 이번 달엔..." / "연애할 때는..."

## 깊이 & 형식
${focusArea
  ? `- **"${focusArea}" 주제에만 집중**. 다른 분야 언급 금지. 이 주제를 십성·신강약 근거로 깊게 파고들어 소주제 3~4개로 구성. 800~1200자.`
  : `- 모든 분야를 얕게 나열하지 말고, **이 사주에서 가장 두드러진 특징 2가지**(예: 가장 강한 십성, 신강/신약, 부족 오행)를 골라 깊게 분석하세요. 800~1200자.`}
- **굵은 소제목**으로 구분 (이모지 + 주제), 각 소제목 아래 2줄 이상 (빈 섹션 금지)
- 마지막에 **🔮 종합 결론 & 실전 조언** 필수`

    const interpretation = await callLLM(prompt, "heavy", "fortune")

    try {
      await connectDB()
      const session = await auth()
      const userId = (session?.user as { id?: string })?.id
      await AiLog.create({ userId, type: "manseryeok", input: { birthDate, name, category, question }, output: interpretation, model: "gpt-4.1-mini" })
    } catch { /* 저장 실패해도 결과는 반환 */ }

    return NextResponse.json({ interpretation })
  } catch (error) {
    const msg = error instanceof Error ? error.message : "분석 중 오류"
    return NextResponse.json({ interpretation: "⚠️ " + msg }, { status: 500 })
  }
}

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

function calculateNameNumerology(name: string): { total: number; suri: number; perChar: { char: string; strokes: number }[] } {
  const perChar = [...name.trim()]
    .filter((c) => c.charCodeAt(0) >= 0xac00 && c.charCodeAt(0) <= 0xd7a3)
    .map((char) => ({ char, strokes: syllableStrokes(char) }))
  const total = perChar.reduce((s, c) => s + c.strokes, 0)
  // 81수리: 81 초과 시 81을 뺀 나머지 (1~81)
  const suri = total === 0 ? 0 : ((total - 1) % 81) + 1
  return { total, suri, perChar }
}

// 수비학: 생명경로수 계산
function calculateLifePath(y: number, m: number, d: number): number | null {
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
function getZodiacSign(m: number, d: number): string | null {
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
function calculateKua(y: number, m: number, d: number): number | null {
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
