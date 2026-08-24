import { NextRequest, NextResponse } from "next/server"
import { callLLM } from "@/lib/llm"
import { getTenGodRelation } from "@/lib/manseryeok"
import type { HeavenlyStem } from "@/types"
import { connectDB } from "@/lib/db/mongoose"
import { AiLog } from "@/lib/db/models"
import { auth } from "@/lib/auth"

export const maxDuration = 60

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    const uid = (session?.user as { id?: string })?.id
    if (!uid) return NextResponse.json({ analysis: "⚠️ 로그인이 필요한 기능입니다." }, { status: 401 })
    const { checkRateLimit } = await import("@/lib/rate-limit")
    if (!checkRateLimit(uid, 5, 60000)) return NextResponse.json({ analysis: "⚠️ 너무 많은 요청입니다. 1분 후 다시 시도해주세요." }, { status: 429 })
    const body = await request.json()
    let prompt: string

    if (body.mode === "compare") {
      prompt = buildComparisonPrompt(body.graveA, body.graveB)
    } else {
      prompt = buildAnalysisPrompt(body)
    }

    const analysis = await callLLM(prompt)

    // 자동 저장
    try {
      await connectDB()
      const session = await auth()
      const userId = (session?.user as { id?: string })?.id
      await AiLog.create({ userId, type: body.mode === "compare" ? "compare" : "analyze", input: { nickname: body.nickname }, output: analysis, model: "gpt-4.1-mini" })
    } catch { /* 저장 실패해도 결과는 반환 */ }

    return NextResponse.json({ analysis })
  } catch (error) {
    const message = error instanceof Error ? error.message : "분석 중 오류가 발생했습니다."
    return NextResponse.json({ analysis: `⚠️ ${message}` }, { status: 500 })
  }
}

function buildAnalysisPrompt(data: {
  nickname: string
  graveReason?: string
  manseryeok?: { fourPillars: unknown; dominantElement: string; elementBalance: unknown; summary: string }
  myManseryeok?: { fourPillars: unknown; dominantElement: string; elementBalance: unknown; summary: string }
  compatibility?: { score: number; elementHarmony: string; strengths: string[]; weaknesses: string[] }
  chatAnalysis?: { totalMessages: number; messagesByPerson: unknown; avgResponseTime: unknown; sentimentScore: number; loveTemperature: number; topTopics: unknown }
}): string {
  // 두 일간의 십성 관계를 서버에서 계산해 주입 (LLM이 직접 도출하면 오류가 잦음)
  const myStem = extractDayStem(data.myManseryeok?.fourPillars)
  const otherStem = extractDayStem(data.manseryeok?.fourPillars)
  const tenGodBlock = myStem && otherStem
    ? `[일간 십성 관계 (계산값 — 반드시 이 값을 그대로 사용, 직접 다시 계산하지 말 것)]
내 일간 ${myStem} 기준: 상대는 나에게 ${getTenGodRelation(myStem, otherStem)}
상대 일간 ${otherStem} 기준: 나는 상대에게 ${getTenGodRelation(otherStem, myStem)}
`
    : ""

  return `아래는 "${data.nickname}"와(과)의 연애를 "명예의전당"에 묻으면서 분석을 요청한 내용입니다.

${data.graveReason ? `[이 묘지에 묻힌 사연]\n${data.graveReason}\n` : ""}

${data.myManseryeok ? `[본인 사주]
${data.myManseryeok.summary}
오행 분포: ${JSON.stringify(data.myManseryeok.elementBalance)}
` : ""}

${data.manseryeok ? `[${data.nickname} 사주]
${data.manseryeok.summary}
오행 분포: ${JSON.stringify(data.manseryeok.elementBalance)}
` : ""}

${tenGodBlock}
${data.compatibility ? `[궁합 기본 데이터]
점수: ${data.compatibility.score}점
오행 조합: ${data.compatibility.elementHarmony}
강점: ${data.compatibility.strengths.join(", ")}
약점: ${data.compatibility.weaknesses.join(", ")}
` : ""}

${data.chatAnalysis ? `[카카오톡 대화 분석]
총 메시지: ${data.chatAnalysis.totalMessages}개
인원별 메시지: ${JSON.stringify(data.chatAnalysis.messagesByPerson)}
평균 응답시간: ${JSON.stringify(data.chatAnalysis.avgResponseTime)}
감정 점수: ${data.chatAnalysis.sentimentScore}/100
연애 온도: ${data.chatAnalysis.loveTemperature}°
자주 나눈 대화 주제: ${JSON.stringify(data.chatAnalysis.topTopics)}
` : ""}

위 데이터를 바탕으로 다음을 종합 분석해주세요:

1. **겉궁합 vs 속궁합**: 겉궁합(일간 상생/상극, 오행 보완, 합)과 속궁합(일지=배우자궁끼리의 관계, 오래 함께할 때 쌓이는 구조)을 나눠서 해석. 단순 "좋다/나쁘다"가 아니라 **왜 끌렸는지 / 왜 오래 못 갔는지** 원리를 비유와 함께 설명
2. **십성으로 본 관계 역학**: 위 [일간 십성 관계] 계산값을 그대로 인용해 양방향으로 해석하고, 그 십성이 배우자성(남성에겐 재성, 여성에겐 관성)에 해당했는지. 배우자성이 아니었다면 이 관계의 본질이 무엇이었는지(보호자-피보호자, 선후배, 친구 같은 연인 등)
3. **서로 채워준 것 / 소모시킨 것**: 각자가 상대의 결핍 오행·십성을 채워줬는지, 반대로 한쪽만 계속 주는 비대칭이 있었는지. "내가 이 관계에서 받은 것과 뺏긴 것"을 솔직하게
4. **카톡 패턴이 말해주는 관계의 온도**: 대화량 균형, 응답속도, 감정어 비율을 사주 성향과 교차해서 분석 (데이터 있는 경우)
5. **이 연애가 무덤에 들어간 이유 (추정)**: 갈등이 터졌을 법한 주제를 구체적으로 — 결정 속도·방식 차이, 가족 문제, 돈 관리, 서운함의 누적 중 사주 구조상 가장 가능성 높은 것을 근거와 함께
6. **무덤에서 건진 교훈**: ① 다음엔 어떤 오행·십성 조합의 사람이 맞는지(내 용신을 채워주는 사람) ② 상대를 바꿔도 반복될 **내 쪽 패턴 1가지**와 그걸 막는 대화 방식`
}

/** 클라이언트가 보낸 fourPillars(직렬화된 JSON)에서 일간 천간을 안전하게 추출 */
function extractDayStem(fourPillars: unknown): HeavenlyStem | null {
  const stem = (fourPillars as { day?: { stem?: string } } | undefined)?.day?.stem
  const STEMS = ["갑", "을", "병", "정", "무", "기", "경", "신", "임", "계"]
  return stem && STEMS.includes(stem) ? (stem as HeavenlyStem) : null
}

function buildComparisonPrompt(
  graveA: { nickname: string; manseryeok?: unknown; compatibility?: unknown; chatAnalysis?: unknown },
  graveB: { nickname: string; manseryeok?: unknown; compatibility?: unknown; chatAnalysis?: unknown }
): string {
  return `"연애 공동묘지"에 묻힌 두 과거 연인을 비교 분석해주세요.

[첫 번째 묘비: ${graveA.nickname}]
${graveA.manseryeok ? `만세력: ${JSON.stringify(graveA.manseryeok)}` : "만세력 정보 없음"}
${graveA.compatibility ? `궁합: ${JSON.stringify(graveA.compatibility)}` : ""}
${graveA.chatAnalysis ? `카톡 분석: ${JSON.stringify(graveA.chatAnalysis)}` : ""}

[두 번째 묘비: ${graveB.nickname}]
${graveB.manseryeok ? `만세력: ${JSON.stringify(graveB.manseryeok)}` : "만세력 정보 없음"}
${graveB.compatibility ? `궁합: ${JSON.stringify(graveB.compatibility)}` : ""}
${graveB.chatAnalysis ? `카톡 분석: ${JSON.stringify(graveB.chatAnalysis)}` : ""}

다음을 비교 분석해주세요:

1. **두 무덤의 주인, 얼마나 달랐나**: 두 사람의 일간/오행 비교, 성격 차이를 비유로 설명
2. **나와의 케미 비교**: 각각이 나에게 어떤 십성이었는지, 누가 나를 채워줬고 누가 나를 소모시켰는지 비교 (어떤 조합이 왜 더 잘/안 맞았는지)
3. **카톡으로 본 연애 온도 변화**: 대화 패턴 차이에서 드러나는 관계 역학 차이
4. **내 연애 패턴 진단 (핵심)**: 두 연애에서 반복되는 나의 패턴 — 같은 십성 타입에 끌리는지, 같은 갈등 주제(결정 방식·가족·돈·서운함 누적)로 헤어지는지. 상대를 바꿔도 반복될 **내 쪽 원인**을 솔직하게 짚기
5. **다음 연인의 이상적 사주**: 과거 패턴을 기반으로 어떤 오행·십성 조합의 사람을 만나면 좋을지(내 결핍을 채워주는 배우자성 관점), 그리고 그런 사람을 만났을 때 내가 조심해야 할 것 1가지`
}
