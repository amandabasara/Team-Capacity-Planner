import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import InstallGate from './InstallGate.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <InstallGate />
  </StrictMode>,
)
