/**
 * @love-cemetery/core — 운명 분석 결정론적 엔진 (단일 진실 소스)
 *
 * 만세력·궁합·세운·카톡 지표·수비학/점성/구성기학/수리성명학.
 * LLM/DB/네트워크 의존이 없는 순수 함수만 모은다.
 * 웹 API와 MCP 서버(/api/mcp)가 동일 로직을 공유하기 위한 배럴 모듈.
 */

// 사주명리(만세력) · 궁합 · 세운
export {
  calculateManseryeok,
  calculateCompatibility,
  currentSaeun,
} from "@/lib/manseryeok"

// 카카오톡 대화 파싱 + 지표 분석
export {
  parseKakaoFile,
  analyzeChat,
} from "@/lib/kakao-parser"

// 수비학 · 점성학 · 구성기학 · 수리성명학
export {
  calculateNameNumerology,
  calculateLifePath,
  getZodiacSign,
  calculateKua,
} from "./numerology"

// 명리/운명학 해석 지식 코퍼스 (RAG 검색 대상)
export {
  KNOWLEDGE_DOCS,
  searchKnowledge,
  getKnowledgeDoc,
} from "./knowledge"
export type { KnowledgeDoc } from "./knowledge"

// 공용 타입 재노출
export type {
  ManseryeokResult,
  ChatAnalysis,
  KakaoMessage,
  FourPillars,
  Pillar,
  FiveElement,
} from "@/types"
