import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { TrendingUp, TrendingDown, RefreshCw, Loader2, AlertCircle, Info } from 'lucide-react'
import { useApp } from '../lib/store.jsx'
import { getClientPricing, getCDI } from '../lib/api.js'

function fmt(n)      { return n?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) ?? '—' }
function fmtPct(n)   { return n != null ? `${n >= 0 ? '+' : ''}${n.toFixed(2)}%` : '—' }
function fmtShort(n) {
  if (Math.abs(n) >= 1_000_000) return `R$ ${(n / 1_000_000).toFixed(2)}M`
  if (Math.abs(n) >= 1_000)     return `R$ ${(n / 1_000).toFixed(1)}k`
  return fmt(n)
}

function PctBadge({ value, size = 'sm' }) {
  if (value == null) return <span style={{ color: '#555570', fontSize: size === 'lg' ? 18 : 13 }}>—</span>
  const pos   = value >= 0
  const color = pos ? '#27AE60' : '#C0392B'
  const bg    = pos ? 'rgba(39,174,96,0.12)' : 'rgba(192,57,43,0.12)'
  const Icon  = pos ? TrendingUp : TrendingDown
  return (
    <span className="badge flex items-center gap-1" style={{ background: bg, color, border: `1px solid ${color}28`, fontSize: size === 'lg' ? 15 : 12 }}>
      <Icon size={size === 'lg' ? 14 : 11} />
      {fmtPct(value)}
    </span>
  )
}

function SummaryCard({ label, value, subValue, subLabel, highlight }) {
  return (
    <div className="card p-5">
      <p className="text-xs mb-2" style={{ color: '#8888A0', fontFamily: 'JetBrains Mono', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</p>
      <p className="font-display text-2xl font-bold mb-1" style={{ color: highlight || '#E8E8F0' }}>{value}</p>
      {subValue != null && (
        <div className="flex items-center gap-2">
          <PctBadge value={subValue} />
          {subLabel && <span className="text-xs" style={{ color: '#555570' }}>{subLabel}</span>}
        </div>
      )}
    </div>
  )
}

const SOURCE_LABELS = {
  'Yahoo Finance (B3 ~15min delay)': { label: 'B3 ~15min', color: '#3498DB' },
  'Tesouro Direto':                  { label: 'Tesouro',   color: '#27AE60' },
  'CVM':                             { label: 'CVM',       color: '#9B59B6' },
  'Cálculo CDI (Bacen)':             { label: 'CDI/Bacen', color: '#F39C12' },
  'Estimativa CDI (Bacen)':          { label: 'Est. CDI',  color: '#E67E22' },
}

export default function RentabilidadePage() {
  const navigate    = useNavigate()
  const { clients } = useApp()

  const [selectedId, setSelectedId] = useState(null)
  const [pricing, setPricing]       = useState(null)
  const [cdi, setCdi]               = useState(null)
  const [loading, setLoading]       = useState(false)
  const [error, setError]           = useState(null)
  const [lastUpdate, setLastUpdate] = useState(null)

  // apenas clientes reais (com UUID do Supabase) — demos não têm cotação
  const realClients = clients.filter(c => c.id)

  // selectedId = seleção manual; activeId = fallback pro primeiro da lista
  const activeId = selectedId || realClients[0]?.id

  useEffect(() => {
    getCDI().then(setCdi).catch(() => {})
  }, [])

  useEffect(() => {
    if (!activeId || selectedId) return
    fetchPricing(activeId)
  }, [activeId]) // eslint-disable-line

  async function fetchPricing(id) {
    if (!id) return
    setLoading(true)
    setError(null)
    try {
      const data = await getClientPricing(id)
      setPricing(data)
      setLastUpdate(new Date().toLocaleTimeString('pt-BR'))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  function handleSelectClient(id) {
    setSelectedId(id)
    setPricing(null)      // limpa imediatamente para mostrar o loading
    fetchPricing(id)
  }

  if (clients.length === 0) return (
    <div className="p-8 flex items-center justify-center min-h-screen">
      <div className="text-center">
        <p className="font-display text-xl font-bold mb-2" style={{ color: '#E8E8F0' }}>Nenhum cliente cadastrado</p>
        <button className="btn-primary mt-4" onClick={() => navigate('/upload')}>Novo Extrato</button>
      </div>
    </div>
  )

  if (realClients.length === 0) return (
    <div className="p-8 flex items-center justify-center min-h-screen">
      <div className="text-center card p-10 max-w-md">
        <p className="font-display text-xl font-bold mb-2" style={{ color: '#E8E8F0' }}>Rentabilidade requer dados reais</p>
        <p className="text-sm mb-6" style={{ color: '#8888A0' }}>
          Os clientes em modo demo não têm UUID no banco, então não é possível buscar cotações.
          Confirme um extrato real para ver a rentabilidade.
        </p>
        <button className="btn-primary" onClick={() => navigate('/upload')}>Novo Extrato</button>
      </div>
    </div>
  )

  const summary   = pricing?.summary || {}
  const positions = pricing?.positions_enriched || []

  return (
    <div className="p-8">
      <div className="flex items-start justify-between mb-8 animate-fade-up stagger-1">
        <div>
          <span className="badge mb-2 inline-block" style={{ background: 'rgba(39,174,96,0.15)', color: '#27AE60', border: '1px solid rgba(39,174,96,0.25)' }}>
            RENTABILIDADE
          </span>
          <h1 className="font-display text-3xl font-bold mb-1" style={{ color: '#E8E8F0' }}>Rentabilidade</h1>
          <p style={{ color: '#8888A0' }}>
            Cotações em tempo quase real · CDI {cdi ? `${cdi.cdi_annual.toFixed(2)}% a.a.` : '...'}
            {lastUpdate && <span className="ml-3" style={{ color: '#555570' }}>Atualizado às {lastUpdate}</span>}
          </p>
        </div>
        <button
          className="btn-ghost flex items-center gap-2"
          onClick={() => fetchPricing(activeId)}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Atualizar
        </button>
      </div>

      <div className="flex gap-2 mb-8 flex-wrap">
        {realClients.map(c => (
          <button
            key={c.id}
            onClick={() => handleSelectClient(c.id)}
            className="badge cursor-pointer transition-all"
            style={activeId === c.id
              ? { background: 'rgba(192,57,43,0.15)', color: '#C0392B', border: '1px solid rgba(192,57,43,0.3)', padding: '6px 14px' }
              : { background: '#1E1E28', color: '#8888A0', border: '1px solid #2A2A35', padding: '6px 14px' }
            }
          >
            {c.name}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-start gap-3 p-4 rounded-xl mb-6" style={{ background: 'rgba(192,57,43,0.08)', border: '1px solid rgba(192,57,43,0.2)' }}>
          <AlertCircle size={16} style={{ color: '#C0392B', marginTop: 2, flexShrink: 0 }} />
          <p className="text-sm" style={{ color: '#E8E8F0' }}>{error}</p>
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-20">
          <div className="text-center">
            <Loader2 size={32} className="animate-spin mx-auto mb-3" style={{ color: '#C0392B' }} />
            <p className="text-sm" style={{ color: '#8888A0' }}>Buscando cotações e calculando rentabilidade...</p>
          </div>
        </div>
      )}

      {!loading && pricing && (
        <>
          <div className="grid grid-cols-4 gap-4 mb-8 animate-fade-up stagger-2">
            <SummaryCard
              label="Patrimônio Atual"
              value={fmtShort(summary.total_current || 0)}
              highlight="#E8E8F0"
            />
            <SummaryCard
              label="Ganho Hoje"
              value={fmtShort(summary.day_gain_abs || 0)}
              subValue={summary.day_gain_pct}
              subLabel="vs. ontem"
              highlight={summary.day_gain_abs >= 0 ? '#27AE60' : '#C0392B'}
            />
            <SummaryCard
              label="Ganho Total (desde entrada)"
              value={fmtShort(summary.acc_gain_abs || 0)}
              subValue={summary.acc_gain_pct}
              subLabel="desde entrada"
              highlight={summary.acc_gain_abs >= 0 ? '#27AE60' : '#C0392B'}
            />
            <SummaryCard
              label="Patrimônio de Entrada"
              value={fmtShort(summary.total_entry || 0)}
              highlight="#8888A0"
            />
          </div>

          <div className="flex items-start gap-3 p-4 rounded-xl mb-6" style={{ background: '#1A1A28', border: '1px solid #2A2A35' }}>
            <Info size={15} style={{ color: '#8888A0', marginTop: 2, flexShrink: 0 }} />
            <p className="text-xs" style={{ color: '#8888A0' }}>
              Ações, ETFs e FIIs via Yahoo Finance com delay de ~15min da B3. Renda fixa calculada com CDI do Banco Central.
              Tesouro Direto via API oficial. Rentabilidade desde a entrada requer data de compra cadastrada.
            </p>
          </div>

          <div className="card overflow-hidden animate-fade-up stagger-3">
            <div className="p-5 border-b" style={{ borderColor: '#2A2A35' }}>
              <h3 className="font-display font-semibold" style={{ color: '#E8E8F0' }}>Posições com Rentabilidade</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Ativo</th>
                    <th>Tipo</th>
                    <th style={{ textAlign: 'right' }}>Entrada</th>
                    <th style={{ textAlign: 'right' }}>Valor Atual</th>
                    <th style={{ textAlign: 'right' }}>Ganho Hoje</th>
                    <th style={{ textAlign: 'right' }}>Rentab. Total</th>
                    <th>Fonte</th>
                  </tr>
                </thead>
                <tbody>
                  {positions.map((pos, i) => {
                    const p          = pos.pricing || {}
                    const src        = SOURCE_LABELS[p.source] || { label: p.source || '—', color: '#555570' }
                    const entryTotal   = pos.total || 0
                    const currentTotal = p.current_total ?? entryTotal
                    const dayGainAbs   = p.change_abs_day ?? 0
                    const dayGainPct   = p.change_pct_day ?? null
                    const accGainAbs   = p.accumulated_abs ?? 0
                    const accGainPct   = p.accumulated_pct ?? null
                    const hasPricing   = p.source && p.source !== 'N/A'

                    return (
                      <tr key={pos.id || i}>
                        <td>
                          <p style={{ color: '#E8E8F0', fontWeight: 500 }}>{pos.asset}</p>
                          {p.days_held > 0 && (
                            <p className="text-xs mt-0.5" style={{ color: '#555570' }}>{p.days_held} dias em carteira</p>
                          )}
                        </td>
                        <td>
                          <span className="badge" style={{ background: '#1E1E28', color: '#8888A0', border: '1px solid #2A2A35' }}>
                            {pos.type}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono', fontSize: 13, color: '#8888A0' }}>
                          {fmt(entryTotal)}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono', fontSize: 13, color: '#E8E8F0', fontWeight: 500 }}>
                          {hasPricing ? fmt(currentTotal) : <span style={{ color: '#555570' }}>—</span>}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {hasPricing ? (
                            <div className="flex flex-col items-end gap-1">
                              <span style={{ fontFamily: 'JetBrains Mono', fontSize: 12, color: dayGainAbs >= 0 ? '#27AE60' : '#C0392B' }}>
                                {dayGainAbs >= 0 ? '+' : ''}{fmt(dayGainAbs)}
                              </span>
                              <PctBadge value={dayGainPct} />
                            </div>
                          ) : <span style={{ color: '#555570', fontSize: 13 }}>—</span>}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {hasPricing ? (
                            <div className="flex flex-col items-end gap-1">
                              <span style={{ fontFamily: 'JetBrains Mono', fontSize: 12, color: accGainAbs >= 0 ? '#27AE60' : '#C0392B' }}>
                                {accGainAbs >= 0 ? '+' : ''}{fmt(accGainAbs)}
                              </span>
                              <PctBadge value={accGainPct} />
                            </div>
                          ) : <span style={{ color: '#555570', fontSize: 13 }}>—</span>}
                        </td>
                        <td>
                          <span className="badge" style={{ background: `${src.color}18`, color: src.color, border: `1px solid ${src.color}28`, fontSize: 11 }}>
                            {src.label}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
