import { createRoot } from 'react-dom/client'
import '../styles/base.css'
import '../styles/easel.css'
import { Easel } from './Easel'

/** An Easel's page, in its tab: easel.html?id=… */
const id = new URLSearchParams(location.search).get('id') ?? ''
createRoot(document.getElementById('root')!).render(<Easel id={id} />)
