import { createRoot } from 'react-dom/client'
import '@fontsource-variable/pretendard'
import './styles/base.css'
import { App } from './app/App'

createRoot(document.getElementById('root')!).render(<App />)
