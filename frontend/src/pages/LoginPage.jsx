import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Zap, Eye, EyeOff, AlertCircle, ArrowRight, Loader2 } from 'lucide-react'
import { login, signup } from '../lib/api.js'
import { saveSession } from '../lib/auth.js'
import { useApp } from '../lib/store.jsx'

export default function LoginPage() {
  const navigate = useNavigate()
  const { signIn } = useApp()
  const [mode, setMode]         = useState('login')
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [showPw, setShowPw]     = useState(false)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState(null)
  const [success, setSuccess]   = useState(null)

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSuccess(null)
    setLoading(true)

    try {
      if (mode === 'login') {
        const data = await login(email, password)
        saveSession(data.access_token, data.user, data.refresh_token)
        signIn(data.user)
        navigate('/dashboard')
      } else {
        if (!fullName.trim()) { setError('Informe seu nome completo.'); setLoading(false); return }
        await signup(email, password, fullName)
        setSuccess('Conta criada! Verifique seu e-mail para confirmar e depois faça login.')
        setMode('login')
      }
    } catch (err) {
      setError(err.message || 'Ocorreu um erro. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: '#0A0A10' }}>
      <div className="fixed inset-0 opacity-20" style={{
        backgroundImage: 'linear-gradient(#2A2A35 1px, transparent 1px), linear-gradient(90deg, #2A2A35 1px, transparent 1px)',
        backgroundSize: '40px 40px'
      }} />

      <div className="relative w-full max-w-md animate-fade-up">
        <div className="text-center mb-10">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4"
            style={{ background: 'rgba(192,57,43,0.15)', border: '1px solid rgba(192,57,43,0.3)' }}>
            <Zap size={28} style={{ color: '#C0392B' }} />
          </div>
          <h1 className="font-display text-3xl font-bold" style={{ color: '#E8E8F0' }}>PatriScan</h1>
          <p className="mt-1 text-sm" style={{ color: '#8888A0' }}>Consolidação Patrimonial Inteligente</p>
        </div>

        <div className="card p-8">
          <div className="flex gap-1 p-1 rounded-lg mb-8" style={{ background: '#1A1A24' }}>
            {['login', 'signup'].map(m => (
              <button
                key={m}
                onClick={() => { setMode(m); setError(null); setSuccess(null) }}
                className="flex-1 py-2 rounded-md text-sm font-medium transition-all"
                style={mode === m
                  ? { background: '#C0392B', color: '#fff', fontFamily: 'Syne, sans-serif' }
                  : { color: '#8888A0' }
                }
              >
                {m === 'login' ? 'Entrar' : 'Criar conta'}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-sm mb-2" style={{ color: '#8888A0' }}>Nome completo</label>
                <input
                  className="input-field"
                  placeholder="João Silva"
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-sm mb-2" style={{ color: '#8888A0' }}>E-mail</label>
              <input
                className="input-field"
                type="email"
                placeholder="consultor@portfel.com.br"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="block text-sm mb-2" style={{ color: '#8888A0' }}>Senha</label>
              <div className="relative">
                <input
                  className="input-field pr-10"
                  type={showPw ? 'text' : 'password'}
                  placeholder="Mínimo 6 caracteres"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  minLength={6}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                  style={{ color: '#8888A0' }}
                >
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-lg" style={{ background: 'rgba(192,57,43,0.1)', border: '1px solid rgba(192,57,43,0.25)' }}>
                <AlertCircle size={15} style={{ color: '#C0392B', marginTop: 1, flexShrink: 0 }} />
                <p className="text-sm" style={{ color: '#E8E8F0' }}>{error}</p>
              </div>
            )}

            {success && (
              <div className="p-3 rounded-lg" style={{ background: 'rgba(39,174,96,0.1)', border: '1px solid rgba(39,174,96,0.25)' }}>
                <p className="text-sm" style={{ color: '#27AE60' }}>{success}</p>
              </div>
            )}

            <button type="submit" className="btn-primary flex items-center justify-center gap-2 mt-2" disabled={loading}>
              {loading
                ? <><Loader2 size={16} className="animate-spin" /> Aguarde...</>
                : <>{mode === 'login' ? 'Entrar' : 'Criar conta'} <ArrowRight size={16} /></>
              }
            </button>
          </form>
        </div>

        <p className="text-center text-xs mt-6" style={{ color: '#555570' }}>
          Hackathon Portfel 2026 · Escola de Engenharia Mackenzie
        </p>
      </div>
    </div>
  )
}
