import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, Loader2, Send } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import { streamAgent } from '../lib/api'
import {
  BlockerCard,
  MatchSummary,
  ReviewClaims,
  JournalEntryCard,
  CloseComplete,
} from '../components/DataCards'

// ── Types ─────────────────────────────────────────────────────────────────────

type MessagePart =
  | { kind: 'text'; content: string }
  | { kind: 'step'; name: string; label: string; status: 'running' | 'done' }
  | { kind: 'data'; name: string; payload: any }

interface Message {
  role: 'agent' | 'user'
  parts: MessagePart[]
}

// ── Progress ──────────────────────────────────────────────────────────────────

const STEPS = ['Scan', 'Match', 'Review', 'Post', 'Done']

function stepIndex(messages: Message[]): number {
  const names = messages.flatMap((m) =>
    m.parts.filter((p) => p.kind === 'data').map((p) => (p as any).name)
  )
  if (names.includes('post_result')) return 4
  if (names.includes('journal_entry')) return 3
  if (names.includes('match_result')) return 2
  if (names.includes('blocker')) return 1
  return 0
}

// ── Step pill ─────────────────────────────────────────────────────────────────

function StepPill({ label, status }: { label: string; status: 'running' | 'done' }) {
  return (
    <div className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
      status === 'running'
        ? 'bg-blue-50 border-blue-200 text-blue-700'
        : 'bg-gray-50 border-gray-200 text-gray-500'
    }`}>
      {status === 'running'
        ? <Loader2 className="w-3 h-3 animate-spin" />
        : <CheckCircle2 className="w-3 h-3 text-green-500" />
      }
      {label}
    </div>
  )
}

// ── Input bar ─────────────────────────────────────────────────────────────────

const INPUT_PLACEHOLDER: Record<number, string> = {
  0: 'Connecting...',
  1: 'Tell Plumo what to do...',
  2: 'Review the claims above, or tell Plumo something...',
  3: 'Approve the journal entry above, or tell Plumo something...',
  4: 'March is closed. Ask Plumo anything about the run...',
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function Agent({ orgId }: { orgId: string }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [streaming, setStreaming] = useState(false)
  const [input, setInput] = useState('')
  const [reviewState, setReviewState] = useState<Record<string, 'approved' | 'flagged'>>({})
  const [allReviewsDone, setAllReviewsDone] = useState(false)
  const [jePosted, setJePosted] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const conversationRef = useRef<{ role: string; content: string }[]>([])
  const startedRef = useRef(false)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    runStream(`/agent/start/${orgId}`)
  }, [orgId]) // eslint-disable-line

  // ── Stream handler ──────────────────────────────────────────────────────────

  async function runStream(url: string, body?: object) {
    if (streaming) return
    setStreaming(true)

    // Start with an empty agent message — no avatar shown until content arrives
    let hasContent = false

    const appendOrCreate = (part: MessagePart) => {
      setMessages((prev) => {
        const updated = [...prev]
        if (!hasContent) {
          hasContent = true
          updated.push({ role: 'agent', parts: [part] })
          return updated
        }
        const last = updated[updated.length - 1]
        if (last?.role !== 'agent') {
          updated.push({ role: 'agent', parts: [part] })
          return updated
        }
        // Merge text chunks
        if (part.kind === 'text') {
          const parts = [...last.parts]
          const lastPart = parts[parts.length - 1]
          if (lastPart?.kind === 'text') {
            parts[parts.length - 1] = { kind: 'text', content: lastPart.content + part.content }
          } else {
            parts.push(part)
          }
          updated[updated.length - 1] = { ...last, parts }
          return updated
        }
        // Update running step to done
        if (part.kind === 'step' && part.status === 'done') {
          const parts = last.parts.map((p) =>
            p.kind === 'step' && p.name === part.name ? { ...p, status: 'done' as const } : p
          )
          updated[updated.length - 1] = { ...last, parts }
          return updated
        }
        updated[updated.length - 1] = { ...last, parts: [...last.parts, part] }
        return updated
      })
    }

    try {
      for await (const chunk of streamAgent(url, body)) {
        if (chunk.type === 'text' && chunk.content.trim()) {
          appendOrCreate({ kind: 'text', content: chunk.content })
        } else if (chunk.type === 'tool_start') {
          appendOrCreate({ kind: 'step', name: chunk.name, label: chunk.label, status: 'running' })
        } else if (chunk.type === 'tool_done') {
          appendOrCreate({ kind: 'step', name: chunk.name, label: chunk.label, status: 'done' })
        } else if (chunk.type === 'data') {
          appendOrCreate({ kind: 'data', name: chunk.name, payload: chunk.payload })
        }
      }
    } finally {
      setStreaming(false)
    }
  }

  // ── Review decisions ────────────────────────────────────────────────────────

  function handleReviewDecision(claimId: string, decision: 'approved' | 'flagged') {
    const next = { ...reviewState, [claimId]: decision }
    setReviewState(next)

    const reviewData = messages
      .flatMap((m) => m.parts)
      .find((p): p is Extract<MessagePart, { kind: 'data' }> =>
        p.kind === 'data' && (p as any).name === 'match_result'
      )

    if (reviewData) {
      const total = (reviewData as any).payload.review_claims.length
      if (Object.keys(next).length === total) {
        setAllReviewsDone(true)
        const approved = Object.entries(next).filter(([, v]) => v === 'approved').map(([k]) => k)
        const flagged  = Object.entries(next).filter(([, v]) => v === 'flagged').map(([k]) => k)
        sendMessage(
          `Reviews complete. Approved: ${approved.join(', ')}. ` +
          (flagged.length ? `Flagged: ${flagged.join(', ')}.` : 'None flagged.') +
          ' Please prepare the journal entry now.'
        )
      }
    }
  }

  // ── Post JE ─────────────────────────────────────────────────────────────────

  function handlePostJE() {
    const jeData = messages
      .flatMap((m) => m.parts)
      .find((p): p is Extract<MessagePart, { kind: 'data' }> =>
        p.kind === 'data' && (p as any).name === 'journal_entry'
      )
    if (!jeData) return
    setJePosted(true)
    sendMessage(`Post journal entry ${(jeData as any).payload.id} to Sage Intacct now.`)
  }

  // ── Send message ─────────────────────────────────────────────────────────────

  function sendMessage(text: string) {
    const userMsg: Message = { role: 'user', parts: [{ kind: 'text', content: text }] }
    setMessages((prev) => [...prev, userMsg])
    conversationRef.current.push({ role: 'user', content: text })
    runStream('/agent/chat', {
      messages: [...conversationRef.current],
      org_id: orgId,
    })
  }

  function handleSend() {
    if (!input.trim() || streaming) return
    const text = input.trim()
    setInput('')
    sendMessage(text)
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  const currentStep = stepIndex(messages)

  const reviewPayload = messages
    .flatMap((m) => m.parts)
    .find((p): p is Extract<MessagePart, { kind: 'data' }> =>
      p.kind === 'data' && (p as any).name === 'match_result'
    )?.payload as any

  const reviewMessageIndex = messages.findIndex((m) =>
    m.parts.some((p) => p.kind === 'data' && (p as any).name === 'match_result')
  )

  return (
    <div className="flex flex-col h-screen bg-white">

      {/* ── Header ── */}
      <header className="border-b border-gray-100 px-6 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <img src="/plumo-logo.svg" alt="Plumo" className="h-6" />
          <span className="text-gray-200">·</span>
          <span className="text-sm text-gray-500">PEAR Health Labs</span>
          <span className="text-gray-200">·</span>
          <span className="text-sm text-gray-500">March 2026 close</span>
        </div>

        {/* Progress stepper */}
        <div className="flex items-center gap-1">
          {STEPS.map((step, i) => (
            <div key={step} className="flex items-center gap-1">
              <span className={`text-xs font-medium px-2.5 py-1 rounded-full transition-all ${
                i < currentStep  ? 'text-green-700 bg-green-50'  :
                i === currentStep ? 'text-white bg-gray-900'      :
                'text-gray-300'
              }`}>
                {i < currentStep ? `✓ ${step}` : step}
              </span>
              {i < STEPS.length - 1 && (
                <div className={`w-4 h-px ${i < currentStep ? 'bg-green-300' : 'bg-gray-200'}`} />
              )}
            </div>
          ))}
        </div>
      </header>

      {/* ── Conversation ── */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">

          {/* Connecting state — shown before first content arrives */}
          {messages.length === 0 && streaming && (
            <div className="flex items-center gap-3 text-sm text-gray-400">
              <div className="w-7 h-7 rounded-full bg-gray-900 flex items-center justify-center shrink-0">
                <Loader2 className="w-3.5 h-3.5 text-white animate-spin" />
              </div>
              Connecting to Sage Intacct...
            </div>
          )}

          {messages.map((msg, mi) => (
            <div key={mi} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>

              {/* Avatar — only for agent, only when there's visible content */}
              {msg.role === 'agent' && msg.parts.some(p => p.kind === 'text' || p.kind === 'data') && (
                <div className="w-7 h-7 rounded-full bg-gray-900 flex items-center justify-center shrink-0 mt-0.5">
                  <img src="/plumo-logo.svg" alt="" className="w-4 h-4 invert" />
                </div>
              )}

              <div className={`flex-1 min-w-0 space-y-2 ${msg.role === 'user' ? 'flex flex-col items-end' : ''}`}>
                {msg.parts.map((part, pi) => {

                  // ── Text (with markdown) ──
                  if (part.kind === 'text' && part.content.trim()) {
                    if (msg.role === 'user') {
                      return (
                        <div key={pi} className="bg-gray-900 text-white text-sm px-4 py-2.5 rounded-2xl inline-block max-w-sm">
                          {part.content}
                        </div>
                      )
                    }
                    return (
                      <div key={pi} className="text-sm text-gray-700 leading-relaxed prose prose-sm max-w-none
                        prose-p:my-1 prose-ul:my-1 prose-li:my-0 prose-strong:text-gray-900
                        prose-table:text-xs prose-th:font-semibold prose-td:py-1">
                        <ReactMarkdown>{part.content}</ReactMarkdown>
                      </div>
                    )
                  }

                  // ── Tool step pill ──
                  if (part.kind === 'step') {
                    return (
                      <div key={pi} className={msg.role === 'agent' ? 'pl-0' : ''}>
                        <StepPill label={part.label} status={part.status} />
                      </div>
                    )
                  }

                  // ── Structured data cards ──
                  if (part.kind === 'data') {
                    if (part.name === 'blocker')        return <BlockerCard key={pi} payload={part.payload} />
                    if (part.name === 'match_result')   return <MatchSummary key={pi} payload={part.payload} />
                    if (part.name === 'post_result')    return <CloseComplete key={pi} />
                    if (part.name === 'journal_entry')  return (
                      <JournalEntryCard
                        key={pi}
                        payload={part.payload}
                        onApprove={handlePostJE}
                        posted={jePosted}
                      />
                    )
                  }

                  return null
                })}

                {/* Review cards — inline after match_result message */}
                {msg.role === 'agent' && mi === reviewMessageIndex && reviewPayload && !allReviewsDone && (
                  <ReviewClaims
                    payload={reviewPayload}
                    reviewState={reviewState}
                    onDecision={handleReviewDecision}
                  />
                )}
              </div>
            </div>
          ))}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* ── Input bar ── */}
      {currentStep >= 1 && (
        <div className="border-t border-gray-100 bg-white px-4 py-3 shrink-0">
          <div className="max-w-2xl mx-auto flex gap-2 items-center">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
              placeholder={INPUT_PLACEHOLDER[currentStep] ?? 'Tell Plumo what to do...'}
              disabled={streaming}
              className="flex-1 text-sm bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 outline-none
                focus:border-gray-400 disabled:opacity-50 transition-colors"
            />
            <button
              onClick={handleSend}
              disabled={!input.trim() || streaming}
              className="w-9 h-9 bg-gray-900 hover:bg-gray-700 disabled:bg-gray-100
                rounded-xl flex items-center justify-center transition-colors shrink-0"
            >
              <Send className="w-4 h-4 text-white" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
