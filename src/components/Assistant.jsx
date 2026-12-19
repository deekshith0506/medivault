// Floating, role-aware assistant chat available on every page.
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Bot, X, Send, Sparkles, RotateCcw, ArrowRight } from 'lucide-react'
import { useStore, getState, queueCart } from '../lib/store.js'
import { ROLES } from '../lib/seed.js'
import { answer, greeting, suggestionsFor } from '../lib/assistant.js'
import { SPRING } from './motion.jsx'
import { cx } from './ui.jsx'

// tiny, safe formatter: **bold**, _italic_, `code`, line breaks
function Rich({ text }) {
  return text.split('\n').map((line, i) => (
    <div key={i} className={line.startsWith('• ') || /^\d+\. /.test(line) ? 'pl-1' : ''}>
      {line.split(/(\*\*[^*]+\*\*|_[^_]+_|`[^`]+`)/g).map((p, j) =>
        p.startsWith('**') ? <b key={j} className="font-semibold text-slate-900 dark:text-white">{p.slice(2, -2)}</b>
          : p.startsWith('_') && p.endsWith('_') && p.length > 2 ? <i key={j} className="text-slate-500 dark:text-slate-400">{p.slice(1, -1)}</i>
            : p.startsWith('`') ? <code key={j} className="rounded bg-slate-200/70 px-1 text-[12px] dark:bg-white/10">{p.slice(1, -1)}</code> : p)}
    </div>
  ))
}

export default function Assistant() {
  const user = useStore((s) => s.session)
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState([])
  const [input, setInput] = useState('')
  const [typing, setTyping] = useState(false)
  const endRef = useRef(null), inputRef = useRef(null)

  // fresh conversation per signed-in user
  useEffect(() => { if (user) setMsgs([{ from: 'bot', ...greeting(user) }]) }, [user?.id])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs, typing, open])
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 250) }, [open])
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') setOpen(false) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [])
  if (!user) return null

  const ask = (q) => {
    const text = q.trim(); if (!text || typing) return
    setMsgs((m) => [...m, { from: 'me', text }]); setInput(''); setTyping(true)
    let reply
    try { reply = answer(text, getState(), user) } catch (e) { console.error(e); reply = { text: 'Sorry, something went wrong while answering. Please try asking in a different way.' } }
    setTimeout(() => { setMsgs((m) => [...m, { from: 'bot', ...reply }]); setTyping(false) }, 380 + Math.min(700, reply.text.length * 2))
  }
  const act = (a) => {
    if (a.ask) return ask(a.ask)
    if (a.cart) queueCart(a.cart)
    if (a.to) { nav(a.to); if (window.innerWidth < 640) setOpen(false) }
  }
  const lastBot = [...msgs].reverse().find((m) => m.from === 'bot')
  const chips = msgs.length <= 1 ? suggestionsFor(user) : suggestionsFor(user).filter((c) => !msgs.some((m) => m.text === c)).slice(0, 3)

  return createPortal(
    <>
      <AnimatePresence>
        {!open && (
          <motion.button key="fab" onClick={() => setOpen(true)} aria-label="Open MediVault Assistant" title="Ask the MediVault Assistant"
            className="group fixed bottom-5 right-5 z-[55] flex items-center gap-2 rounded-full bg-gradient-to-br from-brand-500 to-accent-600 py-3 pl-3 pr-4 text-white shadow-glow"
            initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} transition={SPRING}>
            <span className="relative grid h-7 w-7 place-items-center rounded-full bg-white/20"><Bot size={17} /><span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-300 ring-2 ring-brand-600" /></span>
            <span className="text-sm font-semibold">Ask AI</span>
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <motion.div role="dialog" aria-label="MediVault Assistant"
            className="card fixed inset-x-2 bottom-2 z-[56] flex h-[min(620px,calc(100vh-1rem))] flex-col overflow-hidden !bg-white shadow-2xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[400px] dark:!bg-ink-900"
            initial={{ opacity: 0, y: 30, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.96, transition: { duration: 0.15 } }} transition={SPRING} style={{ transformOrigin: 'bottom right' }}>
            {/* header */}
            <div className="relative flex items-center gap-3 overflow-hidden bg-gradient-to-br from-brand-600 to-accent-700 px-4 py-3 text-white">
              <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
              <div className="relative grid h-9 w-9 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25"><Sparkles size={18} /></div>
              <div className="relative min-w-0 flex-1"><div className="font-display font-bold leading-tight">MediVault Assistant</div><div className="flex items-center gap-1.5 text-[11px] text-white/75"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />Online · helping as {ROLES[user.role]?.label}</div></div>
              <button className="relative rounded-lg p-1.5 hover:bg-white/15" onClick={() => setMsgs([{ from: 'bot', ...greeting(user) }])} title="New conversation" aria-label="New conversation"><RotateCcw size={16} /></button>
              <button className="relative rounded-lg p-1.5 hover:bg-white/15" onClick={() => setOpen(false)} aria-label="Close assistant"><X size={17} /></button>
            </div>

            {/* messages */}
            <div className="flex-1 space-y-3 overflow-y-auto px-3 py-4" aria-live="polite">
              {msgs.map((m, i) => (
                <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className={cx('flex gap-2', m.from === 'me' && 'justify-end')}>
                  {m.from === 'bot' && <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-accent-500 text-white"><Bot size={14} /></div>}
                  <div className={cx('max-w-[85%] space-y-0.5 rounded-2xl px-3 py-2 text-[13px] leading-relaxed', m.from === 'me' ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md bg-slate-100 text-slate-700 dark:bg-white/[.06] dark:text-slate-200')}>
                    {m.from === 'me' ? m.text : <Rich text={m.text} />}
                    {m.actions?.length > 0 && <div className="flex flex-wrap gap-1.5 pt-2">{m.actions.map((a) => (
                      <button key={a.label} onClick={() => act(a)} className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-brand-700 shadow-sm ring-1 ring-brand-500/30 transition hover:bg-brand-50 dark:bg-white/10 dark:text-brand-300 dark:hover:bg-white/15">{a.label}<ArrowRight size={12} /></button>))}</div>}
                  </div>
                </motion.div>
              ))}
              {typing && (
                <div className="flex gap-2"><div className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-accent-500 text-white"><Bot size={14} /></div>
                  <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-slate-100 px-3 py-3 dark:bg-white/[.06]">{[0, 1, 2].map((d) => <motion.span key={d} className="h-1.5 w-1.5 rounded-full bg-slate-400" animate={{ y: [0, -4, 0] }} transition={{ duration: 0.6, repeat: Infinity, delay: d * 0.15 }} />)}</div></div>
              )}
              <div ref={endRef} />
            </div>

            {/* suggestions + input */}
            {!typing && chips.length > 0 && lastBot && (
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pb-2">{chips.map((c) => <button key={c} onClick={() => ask(c)} className="shrink-0 whitespace-nowrap rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-brand-500 hover:text-brand-600 dark:border-white/10 dark:text-slate-300">{c}</button>)}</div>
            )}
            <form className="flex items-center gap-2 border-t border-slate-100 p-3 dark:border-white/5" onSubmit={(e) => { e.preventDefault(); ask(input) }}>
              <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} maxLength={300} placeholder="Ask about medicines, orders, stock…" className="input !rounded-full !py-2.5" aria-label="Message" />
              <motion.button whileTap={{ scale: 0.9 }} disabled={!input.trim() || typing} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-600 text-white transition disabled:opacity-40" aria-label="Send"><Send size={16} /></motion.button>
            </form>
            <div className="pb-2 text-center text-[10px] text-slate-400">Runs in your browser · general info only, not medical advice</div>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body,
  )
}
