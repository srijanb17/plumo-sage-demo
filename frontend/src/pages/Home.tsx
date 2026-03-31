import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { connectDemo } from '../lib/api'

export default function Home() {
  const navigate = useNavigate()
  const [connecting, setConnecting] = useState(false)

  const handleDemo = async () => {
    setConnecting(true)
    try {
      const orgId = await connectDemo()
      navigate(`/agent?org_id=${orgId}`)
    } catch {
      setConnecting(false)
    }
  }

  return (
    <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6">
      <div className="w-full max-w-md text-center">
        {/* Logo */}
        <div className="flex justify-center mb-8">
          <img src="/plumo-logo.svg" alt="Plumo" className="h-8" />
        </div>

        <h1 className="text-3xl font-bold text-gray-900 mb-3">
          Close your books faster
        </h1>
        <p className="text-gray-500 mb-10">
          Connect your Sage Intacct account. Plumo finds what's blocking your close and resolves it — automatically.
        </p>

        <button
          onClick={handleDemo}
          disabled={connecting}
          className="w-full flex items-center justify-center gap-2 bg-gray-900 hover:bg-gray-700 text-white font-semibold px-6 py-3.5 rounded-2xl transition-colors disabled:opacity-60"
        >
          {connecting ? (
            <span className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Connecting to Sage Intacct...
            </span>
          ) : (
            <>
              Connect Sage Intacct
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>

        <p className="text-xs text-gray-400 mt-4">
          Demo mode · PEAR Health Labs · March 2026
        </p>
      </div>
    </div>
  )
}
