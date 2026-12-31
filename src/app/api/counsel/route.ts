import { NextRequest, NextResponse } from "next/server"
import { ensureDB, dbFailureResponse } from "@/lib/db/guard"
import { Grave, UserData } from "@/lib/db/models"
import { SajuProfile } from "@/lib/db/community-models"
import { auth } from "@/lib/auth"
import { callLLM } from "@/lib/llm"
import mongoose from "mongoose"

export const maxDuration = 60

const FREE_LIMIT = 3 // 하루 무료 3회
const COIN_COST = 20 // 이후 1회당 20코인

// 상담 기록 스키마
const CounselSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  question: { type: String, required: true },
  answer: { type: String, required: true },
  coinUsed: { type: Number, default: 0 },
  isPermanent: { type: Boolean, default: false },
  expiresAt: { type: Date, index: true }, // 7일 후 만료
}, { timestamps: true })

const Counsel = mongoose.models.Counsel || mongoose.model("Counsel", CounselSchema)

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }) }

  const session = await auth()
  const userId = (session?.user as { id?: string })?.id
  const userName = session?.user?.name || "익명"
  if (!userId) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 })

  const dbError = await ensureDB()
  if (dbError) return dbError
  const { action } = body

  try {
    switch (action) {
      case "counsel.history": {
        const history = await Counsel.find({
          userId,
          $or: [
            { isPermanent: true },
            { expiresAt: { $gt: new Date() } },
            { expiresAt: { $exists: false } }, // 기존 기록 호환
          ],
        }).sort({ createdAt: -1 }).limit(50).lean()

        const now = Date.now()
        return NextResponse.json({
          data: history.map((h) => {
            const doc = h as Record<string, unknown>
            const expires = doc.expiresAt ? new Date(doc.expiresAt as string).getTime() : 0
            const daysLeft = doc.isPermanent ? -1
              : !doc.expiresAt ? -1 // 기존 기록은 영구 취급
              : Math.max(0, Math.ceil((expires - now) / (24 * 60 * 60 * 1000)))
            return {
              id: String(doc._id),
              question: doc.question,
              answer: doc.answer,
              coinUsed: doc.coinUsed,
              createdAt: doc.createdAt,
              isPermanent: doc.isPermanent || !doc.expiresAt,
              daysLeft,
              isExpiring: daysLeft >= 0 && daysLeft <= 2 && !doc.isPermanent && !!doc.expiresAt,
            }
          }),
        })
      }

      case "counsel.status": {
        // 오늘 무료 사용 횟수 확인
        const todayStart = new Date()
        todayStart.setHours(0, 0, 0, 0)
        const todayCount = await Counsel.countDocuments({
          userId,
          coinUsed: 0,
          createdAt: { $gte: todayStart },
        })
        const user = await UserData.findOne({ userId }).lean()
        const coins = (user as Record<string, unknown>)?.coins as number || 0
        return NextResponse.json({
          data: {
            freeRemaining: Math.max(0, FREE_LIMIT - todayCount),
            freeLimit: FREE_LIMIT,
            coinCost: COIN_COST,
            coins,
            totalCounsels: await Counsel.countDocuments({ userId }),
          },
        })
      }

      case "counsel.ask": {
        const question = String(body.question || "").trim()
        if (!question || question.length < 5) {
          return NextResponse.json({ error: "질문을 5자 이상 입력해주세요" }, { status: 400 })
        }

        // 무료 횟수 확인
        const todayStart = new Date()
        todayStart.setHours(0, 0, 0, 0)
        const todayFreeCount = await Counsel.countDocuments({
          userId,
          coinUsed: 0,
          createdAt: { $gte: todayStart },
        })
        const isFree = todayFreeCount < FREE_LIMIT
        let coinUsed = 0

        if (!isFree) {
          // 코인 차감 (원자적)
          const result = await UserData.findOneAndUpdate(
            { userId, coins: { $gte: COIN_COST } },
            { $inc: { coins: -COIN_COST } },
            { returnDocument: "after" }
          )
          if (!result) {
            return NextResponse.json({
              error: "코인이 부족합니다. 오늘 무료 " + FREE_LIMIT + "회를 모두 사용했어요. (1회 " + COIN_COST + "코인)",
            }, { status: 400 })
          }
          coinUsed = COIN_COST
        }

        // 유저 데이터 수집
        const [graves, profile] = await Promise.all([
          Grave.find({ userId }).lean(),
          SajuProfile.findOne({ userId }).lean(),
        ])

        const graveSummary = graves.length > 0
          ? graves.map((g) => {
              const doc = g as Record<string, unknown>
              return `- ${doc.nickname}: 사인=${doc.causeOfDeath || "미상"}, 사연=${(doc.graveReason as string || "").slice(0, 100)}, 궁합=${(doc.compatibility as Record<string, unknown>)?.score || "?"}점`
            }).join("\n")
          : "등록된 묘비 없음"

        const profileInfo = profile
          ? `MBTI: ${(profile as Record<string, unknown>).mbti || "미등록"}, 일주: ${(profile as Record<string, unknown>).ilju || "미등록"}, 지배오행: ${(profile as Record<string, unknown>).dominantElement || "미등록"}`
          : "사주 프로필 미등록"

        // 최근 상담 맥락
        const recentCounsels = await Counsel.find({ userId }).sort({ createdAt: -1 }).limit(3).lean()
        const contextText = recentCounsels.length > 0
          ? recentCounsels.reverse().map((c) => {
              const doc = c as Record<string, unknown>
              return `Q: ${(doc.question as string).slice(0, 100)}\nA: ${(doc.answer as string).slice(0, 200)}`
            }).join("\n\n")
          : ""

        const prompt = `${userName}님이 연애 상담을 요청했어.

[과거 연애 기록]
${graveSummary}

${contextText ? `[이전 상담 맥락]\n${contextText}\n` : ""}

[오늘의 질문]
${question}

다음 원칙으로 상담해줘:
1. 과거 연애 패턴(묘비 기록)을 참고해서 반복되는 문제인지 진단
2. 상대의 행동 패턴, 심리, 연애 역학 관점에서 분석
3. 공감 먼저, 그 다음 솔직한 현실 조언
4. "이번 주에 이렇게 해봐" 같은 구체적 액션 플랜 제시
5. 필요하면 뼈때리는 직언도 (단, 친구처럼 따뜻하게)
6. 사주/오행/궁합 점수 같은 운명학 용어는 절대 사용하지 마
7. 500~800자로 답변`

        const answer = await callLLM(prompt, "medium", "counselor")

        // 상담 기록 저장 (7일 후 만료)
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        await Counsel.create({ userId, question, answer, coinUsed, expiresAt })

        return NextResponse.json({
          data: { answer, coinUsed, freeRemaining: isFree ? Math.max(0, FREE_LIMIT - todayFreeCount - 1) : 0 },
        })
      }

      case "counsel.extend": {
        // 10코인으로 영구 보관
        const spendResult = await UserData.findOneAndUpdate(
          { userId, coins: { $gte: 10 } },
          { $inc: { coins: -10 } },
          { returnDocument: "after" }
        )
        if (!spendResult) return NextResponse.json({ error: "코인이 부족합니다 (10코인 필요)" }, { status: 400 })

        await Counsel.findOneAndUpdate(
          { _id: body.counselId, userId },
          { $set: { isPermanent: true }, $unset: { expiresAt: "" } }
        )
        return NextResponse.json({ data: { success: true, coins: spendResult.coins } })
      }

      case "counsel.delete": {
        await Counsel.deleteOne({ _id: body.counselId, userId })
        return NextResponse.json({ data: true })
      }

      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 })
    }
  } catch (error) {
    const dbFailure = dbFailureResponse(error)
    if (dbFailure) return dbFailure
    const msg = "서버 오류가 발생했습니다"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
