import { NextRequest, NextResponse } from "next/server"
import crypto from "crypto"
import {
  calculateManseryeok,
  calculateCompatibility,
  currentSaeun,
  parseKakaoFile,
  analyzeChat,
  calculateLifePath,
  getZodiacSign,
  calculateKua,
  calculateNameNumerology,
  KNOWLEDGE_DOCS,
  searchKnowledge,
  getKnowledgeDoc,
} from "@/core"
import { connectDB } from "@/lib/db/mongoose"
import { Grave, UserData } from "@/lib/db/models"

const KNOWLEDGE_URI_PREFIX = "saju-knowledge://"
const GRAVE_HISTORY_URI = "grave://history"

// ---------- 인증 (Bearer 토큰) ----------

/** Authorization: Bearer <token> 헤더의 토큰을 sha256 해시로 조회해 userId를 반환. 없으면 null(비인증). */
async function resolveUserId(req: NextRequest): Promise<string | null> {
  const m = (req.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i)
  const token = m?.[1]?.trim()
  if (!token) return null
  const hash = crypto.createHash("sha256").update(token).digest("hex")
  try {
    await connectDB()
    const u = await UserData.findOne({ mcpTokenHash: hash }).lean()
    return (u as { userId?: string } | null)?.userId ?? null
  } catch {
    return null
  }
}

/** 인증된 사용자의 과거 연애(묘비) 기록을 RAG 근거 텍스트로 직렬화. */
async function fetchGraveHistory(userId: string): Promise<string> {
  await connectDB()
  const graves = await Grave.find({ userId }).lean()
  if (graves.length === 0) return "등록된 과거 연애(묘비) 기록이 없습니다."
  const lines = graves.map((g) => {
    const doc = g as Record<string, unknown>
    const compat = doc.compatibility as Record<string, unknown> | undefined
    return `- ${doc.nickname}: 사인=${doc.causeOfDeath || "미상"}, 궁합=${compat?.score ?? "?"}점, 기간=${doc.relationshipStart || "?"}~${doc.relationshipEnd || "?"}, 사연=${String(doc.graveReason || "").slice(0, 100)}`
  })
  return `[과거 연애 기록 ${graves.length}건]\n${lines.join("\n")}\n→ 반복되는 사인·궁합 패턴을 연애운/대인관계 분석의 근거로 인용하세요.`
}

export const maxDuration = 30

/**
 * 운명 분석 MCP 서버 (JSON-RPC 2.0 over HTTP, 의존성 없는 경량 구현)
 *
 * - Tools: 결정론적 계산만 노출 (LLM 간지 환각 차단)
 * - Prompts: 해석 규칙/페르소나 (일관성)
 * - 해석(LLM 호출)은 도구화하지 않는다 — 클라이언트가 tool 결과 + prompt로 직접 수행.
 *
 * 호출 예 (tools/call):
 *   { "jsonrpc":"2.0","id":1,"method":"tools/call",
 *     "params":{"name":"compute_saju","arguments":{"birthDate":"1990-03-15","gender":"F","birthTime":"08"}}}
 */

const PROTOCOL_VERSION = "2025-06-18"
const SERVER_INFO = { name: "love-cemetery-saju", version: "1.0.0" }

// ---------- Tool 정의 ----------

const TOOLS = [
  {
    name: "compute_saju",
    description:
      "양력 생년월일시로 사주팔자(사주 원국)를 계산한다. 십성·신강약·용신·오행분포 포함. 절기/입춘 경계까지 정확. LLM이 간지를 추측하지 말고 반드시 이 도구를 사용할 것.",
    inputSchema: {
      type: "object",
      properties: {
        birthDate: { type: "string", description: "양력 YYYY-MM-DD", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        birthTime: { type: "string", description: "시(0-23). 모르면 생략(정오로 계산)" },
        gender: { type: "string", enum: ["M", "F"], description: "대운 방향·십성 해석에 사용" },
      },
      required: ["birthDate"],
    },
  },
  {
    name: "compute_current_fortune",
    description: "올해 세운(歲運)의 간지를 반환한다. 사주의 십성·용신과 교차하여 올해 흐름을 해석할 때 사용.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "compute_compatibility",
    description: "두 사람의 생년월일시로 사주 궁합을 계산한다. 오행 상생/상극 기반 점수와 강점·약점.",
    inputSchema: {
      type: "object",
      properties: {
        personA: {
          type: "object",
          properties: {
            birthDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            birthTime: { type: "string" },
            gender: { type: "string", enum: ["M", "F"] },
          },
          required: ["birthDate"],
        },
        personB: {
          type: "object",
          properties: {
            birthDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            birthTime: { type: "string" },
            gender: { type: "string", enum: ["M", "F"] },
          },
          required: ["birthDate"],
        },
      },
      required: ["personA", "personB"],
    },
  },
  {
    name: "analyze_kakao_chat",
    description:
      "카카오톡 대화 내보내기 텍스트에서 대화 지표(연애온도·감정·응답속도·주제·대화량)를 추출한다. " +
      "분석 윤리상 본인(나)을 반드시 지정해야 한다. selfName이 없으면 분석하지 않고 참여자 목록과 함께 지정을 요청한다.",
    inputSchema: {
      type: "object",
      properties: {
        chatText: { type: "string", description: "카카오톡 .txt 내보내기 원문" },
        selfName: { type: "string", description: "대화 참여자 중 '본인(나)'의 표시 이름 (필수)" },
      },
      required: ["chatText"],
    },
  },
  {
    name: "compute_numerology_astrology",
    description: "생년월일(+이름)로 수비학 생명경로수·태양 별자리·구성기학 본명성·수리성명학 획수를 계산한다.",
    inputSchema: {
      type: "object",
      properties: {
        birthDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        name: { type: "string", description: "한글 이름 (선택, 수리성명학용)" },
      },
      required: ["birthDate"],
    },
  },
  {
    name: "search_saju_knowledge",
    description:
      "명리/운명학 해석 지식 코퍼스에서 관련 문서를 검색(retrieval)한다. compute_saju 결과의 십성·신강약·용신 등을 해석할 근거 문서를 찾을 때 사용. " +
      "결과의 id로 saju-knowledge:// 리소스를 읽어 전문을 가져올 수 있다.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "검색어 (예: '상관 강한 사주 연애', '신약 조언', '오행 궁합')" },
        category: {
          type: "string",
          enum: ["십성", "신강신약", "용신", "궁합", "수비학", "점성학", "구성기학"],
          description: "특정 분야로 한정(선택)",
        },
        limit: { type: "number", description: "최대 결과 수 (기본 5)" },
      },
      required: ["query"],
    },
  },
]

const PROMPTS = [
  {
    name: "interpret_saju",
    description: "compute_saju 결과를 일관된 규칙으로 해석하기 위한 가이드(시스템 지침)를 반환한다.",
    arguments: [
      { name: "focus", description: "love|career|health|personality|timing|relation", required: false },
      { name: "tone", description: "gentle|balanced|direct", required: false },
    ],
  },
]

// ---------- Tool 구현 ----------

function parseYmd(birthDate: string): [number, number, number] {
  const [y, m, d] = String(birthDate || "").split("-").map(Number)
  return [y, m, d]
}

function sajuFromInput(input: { birthDate: string; birthTime?: string }) {
  const [y, m, d] = parseYmd(input.birthDate)
  const hour = input.birthTime !== undefined && input.birthTime !== "" ? parseInt(input.birthTime) : 12
  return calculateManseryeok(y, m, d, hour)
}

function runTool(name: string, args: Record<string, unknown>): unknown {
  switch (name) {
    case "compute_saju": {
      const saju = sajuFromInput(args as { birthDate: string; birthTime?: string })
      return saju
    }
    case "compute_current_fortune": {
      return { saeun: currentSaeun(), year: new Date().getFullYear() }
    }
    case "compute_compatibility": {
      const a = sajuFromInput(args.personA as { birthDate: string; birthTime?: string })
      const b = sajuFromInput(args.personB as { birthDate: string; birthTime?: string })
      const compat = calculateCompatibility(a, b)
      return {
        ...compat,
        elementHarmony: `${a.dominantElement} ↔ ${b.dominantElement}`,
        personA: { dayMaster: a.fourPillars.day.stem, dominantElement: a.dominantElement },
        personB: { dayMaster: b.fourPillars.day.stem, dominantElement: b.dominantElement },
      }
    }
    case "analyze_kakao_chat": {
      const chatText = String(args.chatText || "")
      const messages = parseKakaoFile(chatText, "chat.txt")
      if (messages.length === 0) {
        return { status: "empty", message: "대화 내용을 읽을 수 없습니다. 카카오톡 .txt 내보내기 형식인지 확인하세요." }
      }
      const analysis = analyzeChat(messages)
      const participants = Object.keys(analysis.messagesByPerson)
      const selfName = args.selfName ? String(args.selfName) : ""

      // 본인 게이팅: selfName 미지정 → 분석 보류 + 참여자 안내
      if (!selfName) {
        return {
          status: "needs_self_designation",
          participants,
          chatIncluded: false,
          message:
            "분석 윤리상 대화 참여자 중 본인(나)을 지정해야 합니다. selfName 인자로 한 명을 지정해 다시 호출하세요.",
        }
      }
      if (!participants.includes(selfName)) {
        return {
          status: "invalid_self_name",
          participants,
          chatIncluded: false,
          message: `selfName "${selfName}" 이(가) 대화 참여자 목록에 없습니다. 다음 중에서 선택하세요: ${participants.join(", ")}`,
        }
      }

      const partnerName = participants.find((p) => p !== selfName)
      return {
        status: "ok",
        chatIncluded: true,
        selfName,
        partnerName,
        analysis,
        disclaimer:
          "상대방 동의 없이 추출된 지표일 수 있습니다. 단정적 판단이 아닌 참고용으로만 사용하세요.",
      }
    }
    case "compute_numerology_astrology": {
      const [y, m, d] = parseYmd(String(args.birthDate || ""))
      const name = args.name ? String(args.name) : ""
      return {
        lifePathNumber: calculateLifePath(y, m, d),
        zodiacSign: getZodiacSign(m, d),
        kuaNumber: calculateKua(y, m, d),
        nameNumerology: name ? calculateNameNumerology(name) : null,
      }
    }
    case "search_saju_knowledge": {
      const query = String(args.query || "")
      const category = args.category ? String(args.category) : undefined
      const limit = typeof args.limit === "number" ? args.limit : undefined
      const results = searchKnowledge(query, { category, limit })
      return {
        query,
        count: results.length,
        results,
        hint:
          results.length > 0
            ? `전문을 읽으려면 resources/read 로 ${KNOWLEDGE_URI_PREFIX}{id} 를 요청하세요.`
            : "일치하는 문서가 없습니다. 검색어를 바꾸거나 category를 지정해 보세요.",
      }
    }
    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}

function getPrompt(name: string, args: Record<string, unknown>) {
  if (name !== "interpret_saju") throw new Error(`Unknown prompt: ${name}`)
  const focusMap: Record<string, string> = {
    love: "연애운/결혼운/이상형/연애 시기",
    career: "직업적성/재물운/사업운",
    health: "체질/건강 취약점/양생법",
    personality: "내면 성격/무의식 패턴/숨은 재능",
    timing: "올해 운세/전환기/주의 시기/대운 흐름",
    relation: "대인관계 패턴/궁합 유형/인연의 특징",
  }
  const toneMap: Record<string, string> = {
    gentle: "위로와 공감을 우선하되 현실 조언을 부드럽게 덧붙인다.",
    balanced: "공감과 현실 진단을 균형 있게 제시한다.",
    direct: "듣기 싫은 진실도 과감히 짚되 인격 모욕은 하지 않는다.",
  }
  const focus = args.focus ? focusMap[String(args.focus)] : ""
  const tone = args.tone ? toneMap[String(args.tone)] : toneMap.balanced

  const text = `당신은 사주명리 + 6학문 교차검증 분석가입니다. compute_saju 도구의 결과(JSON)를 받아 해석합니다.

[해석 규칙 — 가장 중요]
1. 반드시 사주의 고유 데이터(일간, 십성 분포, 신강/신약, 지장간, 12운성, 용신)를 직접 인용하세요. 누구에게나 해당하는 일반론 금지.
2. 신강/신약과 용신을 해석의 중심축으로 삼으세요. 같은 일간도 신강/신약에 따라 조언이 정반대가 됩니다.
3. 전문 용어는 괄호로 짧게: "결단력이 강해요 (경금 일간, 신강)".
4. 여러 학문이 실제로 같은 결론일 때만 교차검증을 언급하세요. 데이터를 지어내지 마세요.
5. 실생활 조언 필수, 용신 방향과 연결하세요.
${focus ? `\n[집중 주제]: ${focus} — 이 주제에만 집중하고 다른 분야 언급 금지.` : ""}
[톤]: ${tone}

굵은 소제목(이모지+주제)으로 구분하고, 마지막에 "🔮 종합 결론 & 실전 조언"을 붙이세요.`

  return {
    description: "사주 해석 가이드",
    messages: [{ role: "user", content: { type: "text", text } }],
  }
}

// ---------- JSON-RPC 처리 ----------

type RpcReq = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }

function ok(id: RpcReq["id"], result: unknown) {
  return { jsonrpc: "2.0", id, result }
}
function err(id: RpcReq["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } }
}

async function handleRpc(req: RpcReq, ctx: { userId: string | null }): Promise<object | null> {
  const { id, method, params = {} } = req

  switch (method) {
    case "initialize":
      return ok(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {}, prompts: {}, resources: {} },
        serverInfo: SERVER_INFO,
        instructions:
          "사주/운명 분석 하이브리드 엔진. 간지·궁합·카톡 지표는 추측 말고 도구(tool)로 계산하고, " +
          "해석 근거는 search_saju_knowledge 로 검색해 saju-knowledge:// 리소스를 읽어 인용하세요. 해석 규칙은 interpret_saju 프롬프트를 따르세요. " +
          (ctx.userId
            ? "인증됨: grave://history 리소스로 사용자의 과거 연애 기록을 참고할 수 있습니다."
            : "비인증: 공개 도구·지식만 사용 가능. 개인 기록은 Authorization: Bearer <토큰> 헤더가 필요합니다."),
      })

    case "ping":
      return ok(id, {})

    case "notifications/initialized":
    case "notifications/cancelled":
      return null // 알림: 응답 없음

    case "tools/list":
      return ok(id, { tools: TOOLS })

    case "tools/call": {
      const name = String(params.name || "")
      const args = (params.arguments as Record<string, unknown>) || {}
      try {
        const result = runTool(name, args)
        return ok(id, {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          structuredContent: result as Record<string, unknown>,
          isError: false,
        })
      } catch (e) {
        const message = e instanceof Error ? e.message : "tool 실행 오류"
        return ok(id, { content: [{ type: "text", text: `⚠️ ${message}` }], isError: true })
      }
    }

    case "prompts/list":
      return ok(id, { prompts: PROMPTS })

    case "prompts/get": {
      const name = String(params.name || "")
      const args = (params.arguments as Record<string, unknown>) || {}
      try {
        return ok(id, getPrompt(name, args))
      } catch (e) {
        return err(id, -32602, e instanceof Error ? e.message : "prompt 오류")
      }
    }

    case "resources/list": {
      // 공개: 명리/운명학 해석 지식 코퍼스
      const resources = KNOWLEDGE_DOCS.map((d) => ({
        uri: `${KNOWLEDGE_URI_PREFIX}${d.id}`,
        name: d.title,
        description: `[${d.category}] ${d.tags.slice(0, 6).join(", ")}`,
        mimeType: "text/markdown",
      }))
      // 인증된 경우에만 개인 기록 리소스 노출
      if (ctx.userId) {
        resources.push({
          uri: GRAVE_HISTORY_URI,
          name: "내 과거 연애(묘비) 기록",
          description: "[개인] 연애 패턴 분석 근거 — 사인·궁합·기간 요약 (토큰 인증 필요)",
          mimeType: "text/markdown",
        })
      }
      return ok(id, { resources })
    }

    case "resources/read": {
      const uri = String(params.uri || "")

      // 개인 리소스: 토큰 인증 필수
      if (uri === GRAVE_HISTORY_URI) {
        if (!ctx.userId) return err(id, -32002, "Unauthorized: 이 리소스는 Bearer 토큰 인증이 필요합니다.")
        const text = await fetchGraveHistory(ctx.userId)
        return ok(id, { contents: [{ uri, mimeType: "text/markdown", text: `# 내 과거 연애 기록\n\n${text}` }] })
      }

      if (!uri.startsWith(KNOWLEDGE_URI_PREFIX)) {
        return err(id, -32602, `Unknown resource URI: ${uri}`)
      }
      const docId = uri.slice(KNOWLEDGE_URI_PREFIX.length)
      const doc = getKnowledgeDoc(docId)
      if (!doc) return err(id, -32602, `Resource not found: ${uri}`)
      return ok(id, {
        contents: [
          {
            uri,
            mimeType: "text/markdown",
            text: `# ${doc.title}\n\n분야: ${doc.category}\n태그: ${doc.tags.join(", ")}\n\n${doc.content}`,
          },
        ],
      })
    }

    default:
      return err(id, -32601, `Method not found: ${method}`)
  }
}

export async function POST(request: NextRequest) {
  // IP 기반 레이트 리미트 (남용 방지, MCP 핸드셰이크엔 넉넉히)
  const { checkRateLimit } = await import("@/lib/rate-limit")
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
  if (!checkRateLimit(`mcp-${ip}`, 120, 60000)) {
    return NextResponse.json(err(null, -32029, "Rate limit exceeded. 잠시 후 다시 시도하세요."), { status: 429 })
  }

  let body: RpcReq | RpcReq[]
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(err(null, -32700, "Parse error"), { status: 400 })
  }

  // Bearer 토큰 → userId 1회 해석 후 컨텍스트로 전달 (비인증이면 null)
  const ctx = { userId: await resolveUserId(request) }

  // 배치 요청 지원
  if (Array.isArray(body)) {
    const settled = await Promise.all(body.map((r) => handleRpc(r, ctx)))
    const responses = settled.filter((r): r is object => r !== null)
    return responses.length > 0 ? NextResponse.json(responses) : new NextResponse(null, { status: 202 })
  }

  const res = await handleRpc(body, ctx)
  if (res === null) return new NextResponse(null, { status: 202 }) // 알림
  return NextResponse.json(res)
}

// 디스커버리용 GET
export async function GET() {
  return NextResponse.json({
    name: SERVER_INFO.name,
    version: SERVER_INFO.version,
    protocol: "mcp/json-rpc-2.0",
    transport: "http",
    tools: TOOLS.map((t) => t.name),
    prompts: PROMPTS.map((p) => p.name),
    resources: KNOWLEDGE_DOCS.map((d) => `${KNOWLEDGE_URI_PREFIX}${d.id}`),
    auth: "선택: Authorization: Bearer <개인 토큰>. 인증 시 grave://history 개인 리소스 추가 노출.",
    usage:
      "POST JSON-RPC 2.0 (initialize, tools/list, tools/call, prompts/list, prompts/get, resources/list, resources/read)",
  })
}
