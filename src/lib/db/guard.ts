import { NextResponse } from "next/server"
import { connectDB } from "./mongoose"

export const DB_UNAVAILABLE_MESSAGE = "지금은 저장소에 연결할 수 없어요. 잠시 후 다시 시도해주세요."

/** DB 연결을 시도하고, 실패하면 원인을 로그로 남긴 뒤 안내 응답(503)을 반환. 성공하면 null. */
export async function ensureDB(): Promise<NextResponse | null> {
  try {
    await connectDB()
    return null
  } catch (error) {
    logDbError(error)
    return NextResponse.json({ error: DB_UNAVAILABLE_MESSAGE }, { status: 503 })
  }
}

/** 쿼리 도중 연결이 끊긴 오류면 안내 응답(503)을, 아니면 null을 반환 */
export function dbFailureResponse(error: unknown): NextResponse | null {
  const name = (error as { name?: string } | null)?.name ?? ""
  if (!/^Mongo(ose)?(ServerSelection|Network|NetworkTimeout|NotConnected|TopologyClosed)Error$/.test(name)) return null
  logDbError(error)
  return NextResponse.json({ error: DB_UNAVAILABLE_MESSAGE }, { status: 503 })
}

/** 접속 정보가 섞이지 않도록 오류 종류와 코드만 기록 */
export function logDbError(error: unknown) {
  const e = error as { name?: string; code?: string | number } | null
  console.error("[db] 연결 실패:", e?.name ?? "Unknown", e?.code ?? "")
}
