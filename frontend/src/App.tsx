import { Routes, Route, useSearchParams } from 'react-router-dom'
import Home from './pages/Home'
import Agent from './pages/Agent'

function AgentWrapper() {
  const [params] = useSearchParams()
  const orgId = params.get('org_id') ?? 'pear-health-labs-demo'
  return <Agent orgId={orgId} />
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/agent" element={<AgentWrapper />} />
    </Routes>
  )
}
