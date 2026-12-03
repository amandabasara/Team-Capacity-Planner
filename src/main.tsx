import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import InstallGate from './InstallGate.tsx'
import Desktop from './Desktop.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {window.location.protocol === 'alignment:' ? <Desktop /> : <InstallGate />}
  </StrictMode>,
)
