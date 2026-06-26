/**
 * 명리/운명학 해석 지식 코퍼스 — 검색 가능한 큐레이션 문서 (RAG 검색 대상)
 *
 * 결정론적(부작용 없음)이며 LLM/DB/네트워크 의존이 없다.
 * MCP 서버가 Resources(resources/read)와 search_saju_knowledge tool로 노출한다.
 * 계산 결과(tool)에 "해석 근거 문서"를 retrieval 해 붙이기 위한 단일 진실 소스.
 */

export interface KnowledgeDoc {
  id: string
  title: string
  category: "십성" | "신강신약" | "용신" | "궁합" | "수비학" | "점성학" | "구성기학"
  tags: string[]
  content: string
}

export const KNOWLEDGE_DOCS: KnowledgeDoc[] = [
  {
    id: "sipseong-overview",
    title: "십성(十星) 해석 사전",
    category: "십성",
    tags: ["십성", "비견", "겁재", "식신", "상관", "편재", "정재", "편관", "정관", "편인", "정인", "연애", "직업", "재물"],
    content: `십성은 일간(나)과 다른 글자의 관계로 정한다. 분포가 곧 성향이다.
- 비견: 자존심·독립·동료. 강하면 고집·경쟁심, 약하면 의존적.
- 겁재: 추진력·승부욕. 강하면 무리한 욕심·금전 누수, 적절하면 돌파력.
- 식신: 표현·여유·먹복. 강하면 낙천·재능, 약하면 의욕 저하.
- 상관: 재능·비판·자유. 강하면 조직 통제를 답답해하고 자기 방식 고집, 구설 주의.
- 편재: 활동적 재물·인맥·이성운(남). 강하면 통 큰 씀씀이.
- 정재: 안정적 재물·성실·가정. 강하면 알뜰, 약하면 재물 불안정.
- 편관(칠살): 도전·압박·권위. 강하면 스트레스·강박, 잘 다루면 카리스마.
- 정관: 책임·명예·직장·이성운(여). 강하면 모범적, 약하면 자기관리 흔들림.
- 편인: 독창·직관·종교성. 강하면 외골수·눈치, 예술/연구 적성.
- 정인: 학문·보호·후원. 강하면 의존·게으름, 적절하면 든든한 귀인운.
해석 원칙: "어떤 십성이 몇 개로 강한가/없는가"를 먼저 짚고, 강약을 조언으로 연결한다.`,
  },
  {
    id: "sin-gangyak",
    title: "신강·신약 판별과 조언 방향",
    category: "신강신약",
    tags: ["신강", "신약", "득령", "득지", "득세", "비겁", "인성", "조언"],
    content: `신강/신약은 일간이 뿌리(비겁·인성)의 도움을 얼마나 받는지로 본다.
- 득령(월지가 일간을 도움)·득지(일지 통근)·득세(비겁·인성 다수)면 신강.
- 신강: 에너지가 넘쳐 주도적·고집. 식상·재성·관성으로 "쓰고 덜어내는" 방향이 길하다. 베풀고 도전하고 책임질 때 풀린다.
- 신약: 힘이 부족해 눈치·소심·번아웃. 비겁·인성으로 "채우는" 방향이 길하다. 공부·휴식·사람의 도움·기반 다지기가 우선.
같은 일간이라도 신강이냐 신약이냐에 따라 같은 운이 정반대로 작용한다. 해석의 중심축으로 삼아야 한다.`,
  },
  {
    id: "yongsin",
    title: "용신(用神) 잡는 법과 활용",
    category: "용신",
    tags: ["용신", "억부", "조후", "오행", "방향", "색", "시기"],
    content: `용신은 사주의 균형을 잡아주는 가장 필요한 오행이다.
- 억부용신: 신강이면 강한 기운을 설기/극하는 오행(식상·재성·관성), 신약이면 돕는 오행(비겁·인성)이 용신.
- 조후용신: 사주가 너무 차가우면(겨울·금수 과다) 火, 너무 뜨거우면(여름·화 과다) 水로 온도를 맞춘다.
- 활용: 용신 오행의 방향·색·직업·시기를 권한다. 예) 용신 木 → 동쪽, 청록색, 교육/기획, 인(寅)·묘(卯) 월·시에 일을 도모.
- 기신(용신을 해치는 오행)이 강해지는 운에는 무리수·건강·구설을 조심.
조언은 반드시 "용신이 ~라서 ~하라"로 구체화한다.`,
  },
  {
    id: "ohaeng-compat",
    title: "오행 상생·상극과 궁합 해석",
    category: "궁합",
    tags: ["궁합", "상생", "상극", "오행", "일간", "음양", "연애", "결혼"],
    content: `궁합은 두 사람의 일간·우세 오행이 상생인지 상극인지로 본다.
- 상생(목→화→토→금→수→목): 서로를 살려줘 편안하고 성장하는 관계. 단 한쪽이 일방 희생이면 소진 주의.
- 상극(목극토, 토극수, 수극화, 화극금, 금극목): 자극·긴장. 적당하면 보완·발전, 과하면 충돌.
- 음양 조화: 양과 음이 만나면 보완, 같은 음양은 닮아서 편하나 밋밋할 수 있다.
- 부족 오행 보완: 상대가 내게 없는 오행을 채워주면 안정감이 크다.
점수만 말하지 말고 "어느 오행 관계 때문에 어떤 강점/약점이 생기는지"를 근거로 제시한다.`,
  },
  {
    id: "lifepath-numerology",
    title: "생명경로수(수비학) 의미 1~9·11·22·33",
    category: "수비학",
    tags: ["수비학", "생명경로수", "라이프패스", "1", "2", "3", "마스터수", "11", "22", "33"],
    content: `생년월일 각 자리수를 더해 한 자리(또는 마스터수)로 만든 핵심 성향.
- 1 개척·리더, 2 협력·감수성, 3 표현·창의, 4 성실·안정, 5 자유·변화,
  6 책임·돌봄, 7 탐구·고독, 8 성취·재물, 9 박애·완성.
- 마스터수 11(직관·영감), 22(현실화의 대가), 33(헌신·치유)은 잠재력이 크나 부담도 크다.
사주의 십성·용신과 같은 결론을 가리킬 때만 "수비학도 ~를 가리킨다"로 교차검증한다.`,
  },
  {
    id: "zodiac-astrology",
    title: "태양 별자리 12궁 핵심 성향",
    category: "점성학",
    tags: ["점성학", "별자리", "양자리", "황소", "쌍둥이", "게", "사자", "처녀", "천칭", "전갈", "사수", "염소", "물병", "물고기"],
    content: `태양 별자리는 자아·기본 기질을 나타낸다.
- 양자리 추진·직진, 황소자리 안정·감각, 쌍둥이자리 소통·호기심, 게자리 보호·정서,
  사자자리 자존·표현, 처녀자리 분석·실용, 천칭자리 조화·관계, 전갈자리 집중·통찰,
  사수자리 자유·확장, 염소자리 책임·성취, 물병자리 독창·이상, 물고기자리 공감·몽상.
사주 일간 성향과 별자리가 같은 방향일 때만 교차검증으로 언급한다.`,
  },
  {
    id: "kua-gugseong",
    title: "본명성(구성기학) 9성 의미",
    category: "구성기학",
    tags: ["구성기학", "본명성", "구성", "일백수", "이흑토", "삼벽목", "방위", "기학"],
    content: `구성기학의 본명성은 타고난 기질·방위 운을 본다(입춘 기준 연도로 계산).
- 1백수성 지혜·유연, 2흑토성 인내·내조, 3벽목성 활동·추진, 4록목성 친화·신용,
  5황토성 중심·강한 기운, 6백금성 권위·결단, 7적금성 사교·언변, 8백토성 변화·축적, 9자화성 명예·열정.
방위·이동·택일에 활용하되, 사주 용신 방향과 충돌하면 사주를 우선한다.`,
  },
]

/**
 * 키워드 점수 기반 지식 검색(retrieval). 임베딩 없이 결정론적으로 동작한다.
 * tags 일치 가중치 3, title 2, content 등장 횟수 1.
 */
export function searchKnowledge(
  query: string,
  opts: { category?: string; limit?: number } = {}
): { id: string; title: string; category: string; score: number; snippet: string }[] {
  const terms = String(query || "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  if (terms.length === 0) return []
  const limit = opts.limit ?? 5

  return KNOWLEDGE_DOCS.filter((d) => !opts.category || d.category === opts.category)
    .map((doc) => {
      const title = doc.title.toLowerCase()
      const tags = doc.tags.join(" ").toLowerCase()
      const content = doc.content.toLowerCase()
      let score = 0
      for (const t of terms) {
        if (tags.includes(t)) score += 3
        if (title.includes(t)) score += 2
        score += content.split(t).length - 1
      }
      return { doc, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => ({
      id: x.doc.id,
      title: x.doc.title,
      category: x.doc.category,
      score: x.score,
      snippet: x.doc.content.replace(/\n/g, " ").slice(0, 160),
    }))
}

export function getKnowledgeDoc(id: string): KnowledgeDoc | undefined {
  return KNOWLEDGE_DOCS.find((d) => d.id === id)
}
