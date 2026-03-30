import { useState, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Upload, FileText, X, Sparkles, AlertCircle } from 'lucide-react'
import { useApp } from '../lib/store.jsx'
import { extractPDF, MOCK_EXTRACTION } from '../lib/api.js'

const INSTITUTIONS = [
  'XP Investimentos', 'BTG Pactual', 'Itaú', 'Bradesco', 'Nubank',
  'Rico', 'Clear', 'Avenue', 'Inter', 'Santander', 'Outra'
]

function delay(ms) { return new Promise(r => setTimeout(r, ms)) }

export default function UploadPage() {
  const navigate = useNavigate()
  const { setExtraction, clients } = useApp()
  const [file, setFile]                     = useState(null)
  const [dragging, setDragging]             = useState(false)
  const [clientMode, setClientMode]         = useState('existing')
  const [selectedClient, setSelectedClient] = useState('')
  const [clientName, setClientName]         = useState('')
  const [institution, setInstitution]       = useState('')
  const [cpfPrefix, setCpfPrefix]           = useState('')
  const [loading, setLoading]               = useState(false)
  const [loadingStep, setLoadingStep]       = useState(0)
  const [error, setError]                   = useState(null)
  const inputRef = useRef()

  const realClients   = clients.filter(c => c.id)
  const effectiveMode = realClients.length === 0 ? 'new' : clientMode

  const resolvedName = effectiveMode === 'existing'
    ? (realClients.find(c => c.id === selectedClient)?.name || '')
    : clientName

  const loadingSteps = [
    'Lendo o documento PDF...',
    'Aplicando OCR inteligente...',
    'Extraindo posições com IA...',
    'Validando dados com bases CVM/B3...',
    'Calculando scores de confiança...',
  ]

  const onDrop = useCallback((e) => {
    e.preventDefault()
    setDragging(false)
    const f = e.dataTransfer?.files[0] || e.target.files[0]
    if (f && f.type === 'application/pdf') { setFile(f); setError(null) }
    else if (f) setError('Por favor, envie um arquivo PDF.')
  }, [])

  async function handleExtract() {
    if (!resolvedName.trim()) {
      setError(effectiveMode === 'existing' ? 'Selecione um cliente.' : 'Informe o nome do cliente.')
      return
    }
    setLoading(true)
    setError(null)

    for (let i = 0; i < loadingSteps.length; i++) {
      setLoadingStep(i)
      await delay(700 + Math.random() * 400)
    }

    try {
      // sem arquivo = modo demo com dados simulados
      const data = file
        ? await extractPDF(file, resolvedName, cpfPrefix)
        : { ...MOCK_EXTRACTION, client_name: resolvedName, institution: institution || MOCK_EXTRACTION.institution }
      setExtraction(data)
      navigate('/review')
    } catch (err) {
      setError(err.message || 'Erro na extração. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <div className="mb-10 animate-fade-up stagger-1">
        <span className="badge mb-3 inline-block" style={{ background: 'rgba(192,57,43,0.15)', color: '#C0392B', border: '1px solid rgba(192,57,43,0.25)' }}>SCAN PDF</span>
        <h1 className="font-display text-3xl font-bold mb-2" style={{ color: '#E8E8F0' }}>Novo Extrato</h1>
        <p style={{ color: '#8888A0', fontSize: 15 }}>Faça upload do extrato em PDF. A IA extrai todas as posições automaticamente.</p>
      </div>

      <div className="card p-6 mb-6 animate-fade-up stagger-2">
        <h2 className="font-display font-semibold mb-4" style={{ color: '#E8E8F0' }}>Dados do Cliente</h2>

        {realClients.length > 0 && (
          <div className="flex gap-1 p-1 rounded-lg mb-5" style={{ background: '#1A1A24', width: 'fit-content' }}>
            {[['existing', 'Cliente existente'], ['new', 'Novo cliente']].map(([mode, label]) => (
              <button
                key={mode}
                onClick={() => { setClientMode(mode); setError(null) }}
                className="px-4 py-1.5 rounded-md text-sm font-medium transition-all"
                style={effectiveMode === mode
                  ? { background: '#C0392B', color: '#fff', fontFamily: 'Syne, sans-serif' }
                  : { color: '#8888A0' }
                }
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {effectiveMode === 'existing' ? (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm mb-2" style={{ color: '#8888A0' }}>Selecionar cliente *</label>
              <select
                className="input-field"
                value={selectedClient}
                onChange={e => setSelectedClient(e.target.value)}
                style={{ cursor: 'pointer' }}
              >
                <option value="">Escolha o cliente...</option>
                {realClients.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              {selectedClient && (
                <p className="text-xs mt-1.5" style={{ color: '#27AE60' }}>
                  ✓ Novo extrato será adicionado às posições existentes de {resolvedName}
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm mb-2" style={{ color: '#8888A0' }}>Instituição financeira</label>
              <select className="input-field" value={institution} onChange={e => setInstitution(e.target.value)} style={{ cursor: 'pointer' }}>
                <option value="">Selecione...</option>
                {INSTITUTIONS.map(i => <option key={i} value={i}>{i}</option>)}
              </select>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm mb-2" style={{ color: '#8888A0' }}>Nome do cliente *</label>
              <input className="input-field" placeholder="Ex: João Silva" value={clientName} onChange={e => setClientName(e.target.value)} />
            </div>
            <div>
              <label className="block text-sm mb-2" style={{ color: '#8888A0' }}>Instituição financeira</label>
              <select className="input-field" value={institution} onChange={e => setInstitution(e.target.value)} style={{ cursor: 'pointer' }}>
                <option value="">Selecione...</option>
                {INSTITUTIONS.map(i => <option key={i} value={i}>{i}</option>)}
              </select>
            </div>
          </div>
        )}

        {file && (
          <div className="mt-4 pt-4 border-t" style={{ borderColor: '#2A2A35' }}>
            <label className="block text-sm mb-1" style={{ color: '#8888A0' }}>
              Senha do PDF
              <span className="ml-2 badge" style={{ background: '#1E1E28', color: '#555570', border: '1px solid #2A2A35' }}>6 primeiros dígitos do CPF</span>
            </label>
            <p className="text-xs mb-2" style={{ color: '#555570' }}>
              Ex: CPF 123.456.789-00 → senha <span style={{ fontFamily: 'JetBrains Mono', color: '#8888A0' }}>123456</span>
            </p>
            <input
              className="input-field"
              style={{ maxWidth: 200, fontFamily: 'JetBrains Mono', letterSpacing: '0.15em' }}
              type="password" inputMode="numeric" maxLength={6} placeholder="000000"
              value={cpfPrefix}
              onChange={e => setCpfPrefix(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            {cpfPrefix.length > 0 && cpfPrefix.length < 6 && (
              <p className="text-xs mt-1" style={{ color: '#F39C12' }}>{6 - cpfPrefix.length} dígito{6 - cpfPrefix.length !== 1 ? 's' : ''} restante{6 - cpfPrefix.length !== 1 ? 's' : ''}</p>
            )}
            {cpfPrefix.length === 6 && <p className="text-xs mt-1" style={{ color: '#27AE60' }}>✓ Senha preenchida</p>}
          </div>
        )}
      </div>

      <div className="animate-fade-up stagger-3">
        <div
          className={`drop-zone p-12 text-center cursor-pointer mb-2 ${dragging ? 'active' : ''} ${file ? 'border-solid' : ''}`}
          style={file ? { borderColor: 'rgba(192,57,43,0.4)', background: 'rgba(192,57,43,0.04)' } : {}}
          onClick={() => inputRef.current.click()}
          onDragOver={e => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <input ref={inputRef} type="file" accept=".pdf" className="hidden" onChange={onDrop} />
          {file ? (
            <div>
              <div className="flex items-center justify-center gap-3 mb-3">
                <div className="w-12 h-12 rounded-xl flex items-center justify-center" style={{ background: 'rgba(192,57,43,0.15)' }}>
                  <FileText size={24} style={{ color: '#C0392B' }} />
                </div>
                <div className="text-left">
                  <p className="font-medium" style={{ color: '#E8E8F0' }}>{file.name}</p>
                  <p className="text-sm" style={{ color: '#8888A0' }}>{(file.size / 1024).toFixed(1)} KB</p>
                </div>
                <button onClick={e => { e.stopPropagation(); setFile(null); setCpfPrefix('') }} className="ml-4 p-1 rounded" style={{ color: '#8888A0' }}>
                  <X size={18} />
                </button>
              </div>
              <p className="text-sm" style={{ color: '#27AE60' }}>✓ PDF carregado com sucesso</p>
            </div>
          ) : (
            <div>
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: '#1E1E28', border: '1px solid #2A2A35' }}>
                <Upload size={28} style={{ color: '#8888A0' }} />
              </div>
              <p className="font-display font-semibold text-lg mb-1" style={{ color: '#E8E8F0' }}>Arraste o extrato aqui</p>
              <p className="text-sm mb-4" style={{ color: '#8888A0' }}>ou clique para selecionar um arquivo PDF</p>
              <span className="badge" style={{ background: '#1E1E28', color: '#8888A0', border: '1px solid #2A2A35' }}>PDF até 20MB</span>
            </div>
          )}
        </div>

        {!file && (
          <div className="flex items-start gap-3 p-4 rounded-xl mb-6" style={{ background: '#1A1A28', border: '1px solid #2A2A35' }}>
            <Sparkles size={16} style={{ color: '#F39C12', marginTop: 2, flexShrink: 0 }} />
            <p className="text-sm" style={{ color: '#8888A0' }}>
              <span style={{ color: '#F39C12', fontWeight: 600 }}>Modo demo: </span>
              sem um PDF, a extração usará dados simulados para demonstração.
            </p>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-3 p-4 rounded-xl mb-6" style={{ background: 'rgba(192,57,43,0.1)', border: '1px solid rgba(192,57,43,0.3)' }}>
          <AlertCircle size={16} style={{ color: '#C0392B' }} />
          <p className="text-sm" style={{ color: '#E8E8F0' }}>{error}</p>
        </div>
      )}

      {loading && (
        <div className="fixed inset-0 flex items-center justify-center z-50" style={{ background: 'rgba(15,15,20,0.92)', backdropFilter: 'blur(8px)' }}>
          <div className="card p-10 text-center max-w-sm w-full mx-4">
            <div className="relative w-16 h-16 mx-auto mb-6">
              <div className="w-16 h-16 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: 'rgba(192,57,43,0.3)', borderTopColor: '#C0392B' }} />
              <Sparkles size={20} className="absolute inset-0 m-auto" style={{ color: '#C0392B' }} />
            </div>
            <p className="font-display font-semibold text-lg mb-2" style={{ color: '#E8E8F0' }}>Extraindo dados...</p>
            <p className="text-sm mb-6" style={{ color: '#8888A0' }}>{loadingSteps[loadingStep]}</p>
            <div className="progress-bar">
              <div className="progress-fill" style={{ width: `${((loadingStep + 1) / loadingSteps.length) * 100}%` }} />
            </div>
            <p className="text-xs mt-3" style={{ color: '#555570', fontFamily: 'JetBrains Mono' }}>
              {Math.round(((loadingStep + 1) / loadingSteps.length) * 100)}%
            </p>
          </div>
        </div>
      )}

      <div className="flex items-center gap-4 mt-4 animate-fade-up stagger-4">
        <button className="btn-primary flex items-center gap-2" onClick={handleExtract} disabled={loading}>
          <Sparkles size={16} />
          Extrair com IA
        </button>
        <p className="text-sm" style={{ color: '#555570' }}>{file ? 'Pronto para processar' : 'Usará dados de demonstração'}</p>
      </div>
    </div>
  )
}
