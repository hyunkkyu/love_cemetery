"use client"

import { useState } from "react"
import { parseKakaoFile, analyzeChat } from "@/lib/kakao-parser"
import type { ChatAnalysis, KakaoMessage } from "@/types"

export interface ChatUploadResult {
  analysis: ChatAnalysis
  selfName: string
  partnerName?: string
  partnerSamples: string[]
}

interface ChatUploadProps {
  onChange: (result: ChatUploadResult | null) => void
  label?: string
  hint?: string
}

/**
 * 카카오톡 대화 업로드 + 본인(나) 지정 컴포넌트
 * - 본인을 지정해야만 분석 결과(onChange)를 전달한다.
 * - 본인 미지정 시 onChange(null) → 카톡 내용은 분석에 개입하지 않음.
 */
export function ChatUpload({ onChange, label, hint }: ChatUploadProps) {
  const [fileName, setFileName] = useState("")
  const [messages, setMessages] = useState<KakaoMessage[]>([])
  const [analysis, setAnalysis] = useState<ChatAnalysis | null>(null)
  const [senders, setSenders] = useState<string[]>([])
  const [selfName, setSelfName] = useState("")
  const [error, setError] = useState("")

  const reset = () => {
    setFileName("")
    setMessages([])
    setAnalysis(null)
    setSenders([])
    setSelfName("")
    setError("")
    onChange(null)
  }

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) {
      reset()
      return
    }
    try {
      const text = await file.text()
      const parsed = parseKakaoFile(text, file.name)
      if (parsed.length === 0) {
        setError("대화 내용을 읽을 수 없어요. 카카오톡 .txt 내보내기 파일인지 확인해주세요.")
        setFileName("")
        setMessages([])
        setAnalysis(null)
        setSenders([])
        setSelfName("")
        onChange(null)
        return
      }
      const result = analyzeChat(parsed)
      setError("")
      setFileName(file.name)
      setMessages(parsed)
      setAnalysis(result)
      setSenders(Object.keys(result.messagesByPerson))
      setSelfName("")
      onChange(null) // 본인 지정 전까지는 분석에 미반영
    } catch {
      setError("파일을 읽는 중 오류가 발생했어요.")
      reset()
    }
  }

  const handleSelfSelect = (name: string) => {
    setSelfName(name)
    if (!name || !analysis) {
      onChange(null)
      return
    }
    const partnerName = senders.find((s) => s !== name)
    const partnerSamples = partnerName
      ? messages
          .filter(
            (m) => m.sender === partnerName && m.message.length > 5 && m.message.length < 200
          )
          .slice(-200)
          .map((m) => m.message)
      : []
    onChange({ analysis, selfName: name, partnerName, partnerSamples })
  }

  return (
    <div>
      {label && <label className="block text-sm text-cemetery-ghost mb-1">{label}</label>}
      <input
        type="file"
        accept=".txt,.csv"
        onChange={handleFile}
        className="w-full px-3 py-2 bg-cemetery-surface border border-cemetery-border rounded-xl
          text-cemetery-text file:mr-4 file:py-1 file:px-3 file:rounded file:border-0
          file:bg-cemetery-accent file:text-white file:cursor-pointer"
      />
      {hint && <p className="text-xs text-cemetery-ghost/40 mt-1">{hint}</p>}

      {error && <p className="text-xs text-red-400/80 mt-2">{error}</p>}

      {fileName && senders.length > 0 && (
        <div className="mt-3 bg-cemetery-surface/50 border border-cemetery-border rounded-xl p-3 space-y-2">
          <p className="text-xs text-cemetery-ghost">
            이 대화에서 <span className="text-cemetery-accent font-semibold">본인(나)</span>은
            누구인가요?
          </p>
          <div className="flex flex-wrap gap-2">
            {senders.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => handleSelfSelect(name)}
                className={`px-3 py-1.5 rounded-full text-xs transition-all ${
                  selfName === name
                    ? "bg-cemetery-accent text-white"
                    : "bg-cemetery-surface border border-cemetery-border text-cemetery-ghost hover:border-cemetery-ghost/30"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
          {selfName ? (
            <p className="text-xs text-green-400/70">
              ✓ 본인 지정 완료 · 카톡 대화가 분석에 반영됩니다
            </p>
          ) : (
            <p className="text-xs text-yellow-400/70">
              ⚠️ 본인을 지정하지 않으면 카톡 내용은 분석에 반영되지 않아요
            </p>
          )}
        </div>
      )}
    </div>
  )
}
