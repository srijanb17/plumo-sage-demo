/**
 * Inline data components rendered inside the agent conversation.
 * Each maps to a `data.name` event from the backend.
 */

import { AlertTriangle, CheckCircle2, HelpCircle, TrendingDown, TrendingUp } from 'lucide-react'

const fmt = (n: number) => '$' + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })

// ── Blocker card ─────────────────────────────────────────────────────────────

export function BlockerCard({ payload }: { payload: any }) {
  const { blocker } = payload
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-5 my-2">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
        <div>
          <div className="font-semibold text-gray-900">{blocker.title}</div>
          <div className="text-sm text-gray-600 mt-1">{blocker.description}</div>
          <div className="text-sm text-red-600 font-medium mt-2">{blocker.impact}</div>
        </div>
        <div className="ml-auto shrink-0 text-right">
          <div className="text-2xl font-bold text-gray-900">{fmt(blocker.amount)}</div>
          <div className="text-xs text-gray-400">unmatched</div>
        </div>
      </div>
    </div>
  )
}

// ── Match result summary ──────────────────────────────────────────────────────

export function MatchSummary({ payload }: { payload: any }) {
  const { auto_matched, needs_review, total_claims, matched_amount, review_amount } = payload
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 my-2">
      <div className="text-sm font-medium text-gray-500 mb-3">Matching complete — {total_claims} claims</div>
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-green-50 rounded-xl p-3 text-center">
          <div className="text-2xl font-bold text-green-700">{auto_matched}</div>
          <div className="text-xs text-green-600 mt-0.5">Auto-matched</div>
          <div className="text-xs text-gray-400 mt-1">{fmt(matched_amount)}</div>
        </div>
        <div className="bg-amber-50 rounded-xl p-3 text-center">
          <div className="text-2xl font-bold text-amber-700">{needs_review}</div>
          <div className="text-xs text-amber-600 mt-0.5">Need your review</div>
          <div className="text-xs text-gray-400 mt-1">{fmt(review_amount)}</div>
        </div>
      </div>
    </div>
  )
}

// ── Review claims ─────────────────────────────────────────────────────────────

interface ReviewState {
  [claimId: string]: 'approved' | 'flagged' | null
}

export function ReviewClaims({
  payload,
  reviewState,
  onDecision,
}: {
  payload: any
  reviewState: ReviewState
  onDecision: (claimId: string, decision: 'approved' | 'flagged') => void
}) {
  const claims = payload.review_claims as any[]
  const allDecided = claims.every((c) => reviewState[c.claim_id])

  return (
    <div className="space-y-3 my-2">
      {claims.map((claim) => {
        const decision = reviewState[claim.claim_id]
        const isOver = claim.adjustment < 0  // CMS paid more than billed

        return (
          <div
            key={claim.claim_id}
            className={`rounded-2xl border p-4 transition-colors ${
              decision === 'approved' ? 'border-green-200 bg-green-50' :
              decision === 'flagged'  ? 'border-gray-200 bg-gray-50' :
              'border-amber-200 bg-white'
            }`}
          >
            {/* Header row */}
            <div className="flex items-center justify-between mb-3">
              <div>
                <span className="text-xs font-mono text-gray-400">{claim.claim_id}</span>
                <span className="mx-2 text-gray-200">·</span>
                <span className="text-sm font-medium text-gray-700">{claim.patient}</span>
              </div>
              {decision === 'approved' && (
                <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approved
                </span>
              )}
              {decision === 'flagged' && (
                <span className="flex items-center gap-1 text-xs text-gray-500 font-medium">
                  <HelpCircle className="w-3.5 h-3.5" /> Flagged
                </span>
              )}
            </div>

            {/* Amounts */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs mb-3">
              <div className="bg-white rounded-lg p-2 border border-gray-100">
                <div className="font-semibold text-gray-900">{fmt(claim.billed)}</div>
                <div className="text-gray-400 mt-0.5">Billed</div>
              </div>
              <div className="bg-white rounded-lg p-2 border border-gray-100">
                <div className="font-semibold text-gray-900">{fmt(claim.paid)}</div>
                <div className="text-gray-400 mt-0.5">CMS paid</div>
              </div>
              <div className={`rounded-lg p-2 border ${isOver ? 'bg-blue-50 border-blue-100' : 'bg-amber-50 border-amber-100'}`}>
                <div className={`font-semibold flex items-center justify-center gap-0.5 ${isOver ? 'text-blue-600' : 'text-amber-600'}`}>
                  {isOver ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                  {fmt(claim.adjustment)}
                </div>
                <div className="text-gray-400 mt-0.5">{isOver ? 'Interest' : 'Adjustment'}</div>
              </div>
            </div>

            {/* Reason */}
            <div className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2 mb-3">
              <span className="font-medium text-gray-600">{claim.adjustment_code}: </span>
              {claim.adjustment_reason}
            </div>

            {/* Recommendation */}
            <div className="text-xs text-gray-700 mb-3">
              <span className="font-medium">Plumo recommends: </span>{claim.recommendation_reason}
            </div>

            {/* Actions */}
            {!decision && (
              <div className="flex gap-2">
                <button
                  onClick={() => onDecision(claim.claim_id, 'approved')}
                  className="flex-1 bg-gray-900 hover:bg-gray-700 text-white text-sm font-medium py-2 rounded-xl transition-colors"
                >
                  Approve
                </button>
                <button
                  onClick={() => onDecision(claim.claim_id, 'flagged')}
                  className="flex-1 bg-white hover:bg-gray-50 text-gray-600 text-sm font-medium py-2 rounded-xl border border-gray-200 transition-colors"
                >
                  Flag for review
                </button>
              </div>
            )}
          </div>
        )
      })}

      {allDecided && (
        <div className="text-xs text-center text-gray-400 pt-1">
          All {claims.length} claims reviewed
        </div>
      )}
    </div>
  )
}

// ── Journal entry preview ─────────────────────────────────────────────────────

export function JournalEntryCard({
  payload,
  onApprove,
  posted,
}: {
  payload: any
  onApprove: () => void
  posted: boolean
}) {
  return (
    <div className={`rounded-2xl border p-5 my-2 ${posted ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-white'}`}>
      <div className="flex items-center justify-between mb-3">
        <div>
          <div className="font-semibold text-sm text-gray-900">{payload.description}</div>
          <div className="text-xs text-gray-400 mt-0.5">{payload.period}</div>
        </div>
        {posted && (
          <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
            <CheckCircle2 className="w-4 h-4" /> Posted
          </span>
        )}
      </div>

      {/* JE lines */}
      <div className="rounded-xl overflow-hidden border border-gray-100 mb-4">
        <table className="w-full text-xs">
          <thead className="bg-gray-50">
            <tr>
              <th className="text-left px-3 py-2 text-gray-500 font-medium">Account</th>
              <th className="text-left px-3 py-2 text-gray-400 font-medium hidden sm:table-cell">Note</th>
              <th className="text-right px-3 py-2 text-gray-500 font-medium">Debit</th>
              <th className="text-right px-3 py-2 text-gray-500 font-medium">Credit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {payload.lines.map((line: any, i: number) => (
              <tr key={i} className="bg-white">
                <td className="px-3 py-2 text-gray-700 font-medium whitespace-nowrap">{line.account}</td>
                <td className="px-3 py-2 text-gray-400 hidden sm:table-cell">{line.note ?? ''}</td>
                <td className="px-3 py-2 text-right text-gray-900 whitespace-nowrap">{line.debit ? fmt(line.debit) : '—'}</td>
                <td className="px-3 py-2 text-right text-gray-900 whitespace-nowrap">{line.credit ? fmt(line.credit) : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-gray-50">
            <tr>
              <td className="px-3 py-2 text-gray-500 font-medium" colSpan={2}>Total</td>
              <td className="px-3 py-2 text-right font-semibold">{fmt(payload.total_debit)}</td>
              <td className="px-3 py-2 text-right font-semibold">{fmt(payload.total_credit)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2 mb-4">{payload.memo}</div>

      {!posted && (
        <button
          onClick={onApprove}
          className="w-full bg-gray-900 hover:bg-gray-700 text-white text-sm font-semibold py-2.5 rounded-xl transition-colors"
        >
          Approve & post to Sage Intacct
        </button>
      )}
    </div>
  )
}

// ── Close complete ────────────────────────────────────────────────────────────

export function CloseComplete() {
  return (
    <div className="rounded-2xl border border-green-200 bg-green-50 p-5 my-2 text-center">
      <CheckCircle2 className="w-8 h-8 text-green-500 mx-auto mb-2" />
      <div className="font-semibold text-gray-900">March close unblocked</div>
      <div className="text-sm text-gray-500 mt-1">
        Medicare remittance matched and posted. Your books are ready to close.
      </div>
    </div>
  )
}
