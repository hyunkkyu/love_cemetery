"use client"

import { useState, useEffect } from "react"
import { useSession, signOut } from "next-auth/react"
import { useRouter } from "next/navigation"

interface CoinLogItem { id: string; amount: number; reason: string; balance: number; createdAt: string }
interface MyStats {
  coins: number; inviteCount: number
  graveCount: number; postCount: number; commentCount: number
  ssumCount: number
  graveRank: number | string; totalUsers: number
}

async function callData(action: string, payload: Record<string, unknown> = {}) {
  const res = await fetch("/api/data", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...payload }),
  })
  const text = await res.text()
  if (!text) return null
  const json = JSON.parse(text)
  return json.data
}

export default function MyPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const userId = (session?.user as { id?: string })?.id

  const [stats, setStats] = useState<MyStats | null>(null)
  const [coinLog, setCoinLog] = useState<CoinLogItem[]>([])
  const [showLog, setShowLog] = useState(false)

  useEffect(() => {
    if (status === "unauthenticated") router.push("/login")
    if (userId) {
      callData("mypage.stats").then(setStats)
      callData("mypage.coinLog").then((d) => setCoinLog(d || []))
    }
  }, [userId, status, router])

  if (status === "loading") return null
  if (!session?.user) return null

  return (
    <div className="max-w-lg mx-auto space-y-6">
      {/* 프로필 헤더 */}
      <div className="text-center space-y-3">
        <div className="text-5xl ghost-float inline-block">👻</div>
        <h1 className="font-gothic text-2xl font-bold text-cemetery-heading">
          {session.user.name}
        </h1>
        <p className="text-xs text-cemetery-ghost/40">마이페이지</p>
      </div>

      {/* 코인 + 핵심 스탯 */}
      {stats && (
        <>
          <div className="bg-cemetery-card border border-yellow-500/20 rounded-2xl p-5 text-center">
            <p className="text-[10px] text-cemetery-ghost/40">보유 코인</p>
            <p className="text-4xl font-black text-yellow-400 mt-1">🪙 {stats.coins.toLocaleString()}</p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <StatCard label="묘비" value={String(stats.graveCount)} icon="🪦" />
            <StatCard label="묘비 랭킹" value={typeof stats.graveRank === "number" ? stats.graveRank + "등" : "-"} icon="🏆" />
            <StatCard label="초대한 친구" value={String(stats.inviteCount)} icon="🎁" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <MiniStat label="글" value={stats.postCount} />
            <MiniStat label="댓글" value={stats.commentCount} />
            <MiniStat label="썸붕" value={stats.ssumCount} />
          </div>
        </>
      )}

      {/* 코인 내역 */}
      <div className="space-y-3">
        <button onClick={() => setShowLog(!showLog)}
          className="w-full py-3 bg-cemetery-card border border-cemetery-border rounded-2xl text-sm text-cemetery-ghost hover:text-cemetery-heading transition-colors">
          🪙 코인 내역 ({coinLog.length}건) {showLog ? "▲" : "▼"}
        </button>

        {showLog && (
          <div className="bg-cemetery-card border border-cemetery-border rounded-2xl overflow-hidden animate-fade-in">
            {coinLog.length > 0 ? coinLog.map((log) => (
              <div key={log.id} className="px-4 py-3 border-b border-cemetery-border/30 last:border-0 flex items-center justify-between">
                <div>
                  <p className="text-xs text-cemetery-text">{log.reason}</p>
                  <p className="text-[10px] text-cemetery-ghost/30">
                    {new Date(log.createdAt).toLocaleString("ko-KR")}
                  </p>
                </div>
                <div className="text-right">
                  <p className={"text-sm font-bold " + (log.amount > 0 ? "text-green-400" : "text-red-400")}>
                    {log.amount > 0 ? "+" : ""}{log.amount}
                  </p>
                  <p className="text-[10px] text-cemetery-ghost/30">잔액 {log.balance}</p>
                </div>
              </div>
            )) : (
              <p className="text-center py-6 text-cemetery-ghost/30 text-xs">아직 내역이 없어요</p>
            )}
          </div>
        )}
      </div>

      {/* 바로가기 */}
      <div className="grid grid-cols-2 gap-3">
        <a href="/invite" className="py-3 bg-cemetery-card border border-cemetery-border rounded-2xl text-center text-xs text-cemetery-ghost hover:border-cemetery-accent transition-colors">
          🎁 친구 초대
        </a>
        <a href="/shop" className="py-3 bg-cemetery-card border border-cemetery-border rounded-2xl text-center text-xs text-cemetery-ghost hover:border-cemetery-accent transition-colors">
          🛒 상점
        </a>
        <a href="/forgot-password" className="py-3 bg-cemetery-card border border-cemetery-border rounded-2xl text-center text-xs text-cemetery-ghost hover:border-cemetery-accent transition-colors">
          🔑 비밀번호 변경
        </a>
        <button onClick={() => signOut({ callbackUrl: "/" })}
          className="py-3 bg-cemetery-card border border-cemetery-border rounded-2xl text-xs text-red-400/60 hover:border-red-500/30 transition-colors">
          🚪 로그아웃
        </button>
      </div>

      {/* MCP 연동 토큰 */}
      <McpTokenSection />

      {/* 계정 삭제 */}
      <DeleteAccountSection />
    </div>
  )
}

function McpTokenSection() {
  const [open, setOpen] = useState(false)
  const [hasToken, setHasToken] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [issued, setIssued] = useState<string | null>(null) // 방금 발급한 원문(1회 표시)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (open && !issued) {
      callData("mcp.token.get").then((d) => {
        setHasToken(!!d?.hasToken)
        setHint(d?.hint || null)
      })
    }
  }, [open, issued])

  const issue = async () => {
    setBusy(true)
    const d = await callData("mcp.token.issue")
    setIssued(d?.token || null)
    setHasToken(true)
    setHint(d?.hint || null)
    setBusy(false)
  }
  const revoke = async () => {
    setBusy(true)
    await callData("mcp.token.revoke")
    setIssued(null)
    setHasToken(false)
    setHint(null)
    setBusy(false)
  }

  const config = issued
    ? JSON.stringify(
        {
          mcpServers: {
            "love-cemetery-saju": {
              command: "npx",
              args: ["--cache", "/tmp/npm-cache", "-y", "mcp-remote", "https://love-cemetery.vercel.app/api/mcp", "--header", "Authorization: Bearer ${LC_TOKEN}"],
              env: { LC_TOKEN: issued },
            },
          },
        },
        null,
        2
      )
    : ""

  return (
    <div className="pt-4 border-t border-cemetery-border/30">
      <button onClick={() => setOpen(!open)}
        className="w-full py-3 bg-cemetery-card border border-cemetery-border rounded-2xl text-sm text-cemetery-ghost hover:text-cemetery-heading transition-colors">
        🔌 MCP 연동 토큰 {open ? "▲" : "▼"}
      </button>

      {open && (
        <div className="mt-3 bg-cemetery-card border border-cemetery-border rounded-2xl p-5 space-y-3 animate-fade-in">
          <p className="text-xs text-cemetery-ghost/60 leading-relaxed">
            Claude Desktop 등 MCP 클라이언트에서 <strong className="text-cemetery-heading">내 과거 연애 기록</strong>까지
            분석에 활용하려면 개인 토큰이 필요합니다. 토큰은 발급 시 <strong className="text-yellow-400">한 번만</strong> 표시됩니다.
          </p>

          {issued && (
            <div className="bg-cemetery-surface border border-green-500/20 rounded-xl p-3 space-y-2">
              <p className="text-[10px] text-green-400">✓ 발급됨 — 지금 복사해두세요 (다시 볼 수 없어요)</p>
              <code className="block text-[11px] text-cemetery-text break-all bg-black/30 rounded p-2">{issued}</code>
              <button onClick={() => { navigator.clipboard.writeText(config); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
                className="w-full py-2 bg-cemetery-accent/20 border border-cemetery-accent/30 rounded-lg text-xs text-cemetery-heading">
                {copied ? "복사됨!" : "claude_desktop_config.json 설정 복사"}
              </button>
            </div>
          )}

          {!issued && hasToken && (
            <p className="text-xs text-cemetery-ghost/50">현재 토큰: <code className="text-cemetery-text">{hint}</code> (활성)</p>
          )}
          {!issued && !hasToken && (
            <p className="text-xs text-cemetery-ghost/40">발급된 토큰이 없습니다.</p>
          )}

          <div className="flex gap-2">
            <button onClick={issue} disabled={busy}
              className="flex-1 py-2 bg-cemetery-accent/20 border border-cemetery-accent/30 disabled:opacity-40 rounded-xl text-xs text-cemetery-heading">
              {hasToken ? "재발급" : "토큰 발급"}
            </button>
            {hasToken && (
              <button onClick={revoke} disabled={busy}
                className="flex-1 py-2 bg-red-900/10 border border-red-500/20 disabled:opacity-40 rounded-xl text-xs text-red-400/70">
                폐기
              </button>
            )}
          </div>
          <p className="text-[10px] text-cemetery-ghost/30 leading-relaxed">
            재발급하면 이전 토큰은 즉시 무효화됩니다. 토큰이 유출되면 폐기 후 재발급하세요.
          </p>
        </div>
      )}
    </div>
  )
}

function StatCard({ label, value, icon }: { label: string; value: string; icon: string }) {
  return (
    <div className="bg-cemetery-card border border-cemetery-border rounded-2xl p-3 text-center">
      <span className="text-lg">{icon}</span>
      <p className="text-lg font-bold text-cemetery-heading mt-1">{value}</p>
      <p className="text-[10px] text-cemetery-ghost/40">{label}</p>
    </div>
  )
}

function DeleteAccountSection() {
  const [open, setOpen] = useState(false)
  const [confirmText, setConfirmText] = useState("")
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState("")

  const handleDelete = async () => {
    if (confirmText !== "계정삭제") { setError("'계정삭제'를 정확히 입력해주세요"); return }
    setDeleting(true)
    setError("")
    try {
      const res = await fetch("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deleteAccount", confirmText }),
      })
      const data = await res.json()
      if (data.error) { setError(data.error); setDeleting(false); return }
      // 삭제 성공 → 로그아웃
      const { signOut } = await import("next-auth/react")
      signOut({ callbackUrl: "/" })
    } catch {
      setError("삭제 중 오류가 발생했습니다")
      setDeleting(false)
    }
  }

  return (
    <div className="pt-4 border-t border-cemetery-border/30">
      {!open ? (
        <button onClick={() => setOpen(true)}
          className="w-full py-2 text-xs text-cemetery-ghost/30 hover:text-red-400/60 transition-colors">
          계정 삭제
        </button>
      ) : (
        <div className="bg-red-900/10 border border-red-500/20 rounded-2xl p-5 space-y-3 animate-fade-in">
          <h3 className="text-sm font-bold text-red-400">계정 삭제</h3>
          <p className="text-xs text-cemetery-ghost/60 leading-relaxed">
            계정을 삭제하면 <strong className="text-red-400">모든 묘비, 분석 기록, 코인, 커뮤니티 활동</strong>이
            영구적으로 삭제되며 복구할 수 없습니다.
          </p>
          <div>
            <label className="block text-xs text-cemetery-ghost/40 mb-1">
              확인을 위해 <strong className="text-red-400">계정삭제</strong>를 입력하세요
            </label>
            <input type="text" value={confirmText} onChange={(e) => setConfirmText(e.target.value)}
              placeholder="계정삭제"
              className="w-full px-3 py-2 bg-cemetery-surface border border-red-500/20 rounded-lg text-cemetery-text text-sm focus:border-red-500 focus:outline-none" />
          </div>
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex gap-3">
            <button onClick={() => { setOpen(false); setConfirmText(""); setError("") }}
              className="flex-1 py-2 bg-cemetery-surface border border-cemetery-border rounded-xl text-xs text-cemetery-ghost transition-colors">
              취소
            </button>
            <button onClick={handleDelete} disabled={deleting || confirmText !== "계정삭제"}
              className="flex-1 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded-xl text-xs font-semibold text-white transition-colors">
              {deleting ? "삭제 중..." : "영구 삭제"}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-cemetery-surface rounded-xl p-2 text-center">
      <p className="text-sm font-bold text-cemetery-heading">{value}</p>
      <p className="text-[9px] text-cemetery-ghost/40">{label}</p>
    </div>
  )
}
