import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, ArrowRight, Plus, Trash2, AlertTriangle, RefreshCw, Loader2, TrendingUp, TrendingDown } from 'lucide-react'
import { useApp } from '../lib/store.jsx'
import { deleteClient as apiDeleteClient, updatePricingNow } from '../lib/api.js'

function fmt(n)      { return n?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) ?? '—' }
function fmtShort(n) {
  if (!n && n !== 0) return '—'
  if (Math.abs(n) >= 1_000_000) return `R$ ${(n / 1_000_000).toFixed(2)}M`
  if (Math.abs(n) >= 1_000)     return `R$ ${(n / 1_000).toFixed(1)}k`
  return fmt(n)
}

function GainBadge({ abs, pct }) {
  if (abs == null || pct == null) return null
  const pos   = abs >= 0
  const color = pos ? '#27AE60' : '#C0392B'
  const bg    = pos ? 'rgba(39,174,96,0.1)' : 'rgba(192,57,43,0.1)'
  const Icon  = pos ? TrendingUp : TrendingDown
  return (
    <div className="flex items-center gap-1.5 mt-1">
      <div className="flex items-center gap-1 px-2 py-0.5 rounded" style={{ background: bg }}>
        <Icon size={11} style={{ color }} />
        <span style={{ color, fontSize: 12, fontFamily: 'JetBrains Mono', fontWeight: 500 }}>
          {abs >= 0 ? '+' : ''}{fmtShort(abs)}
        </span>
        <span style={{ color, fontSize: 11, fontFamily: 'JetBrains Mono' }}>
          ({pct >= 0 ? '+' : ''}{pct?.toFixed(2)}%)
        </span>
      </div>
      <span style={{ color: '#555570', fontSize: 11 }}>desde entrada</span>
    </div>
  )
}

function ConfirmModal({ client, onConfirm, onCancel, loading }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(15,15,20,0.85)', backdropFilter: 'blur(6px)' }}>
      <div className="card p-8 max-w-sm w-full mx-4 animate-fade-up">
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-5"
          style={{ background: 'rgba(192,57,43,0.12)', border: '1px solid rgba(192,57,43,0.25)' }}>
          <Trash2 size={24} style={{ color: '#C0392B' }} />
        </div>
        <h2 className="font-display text-xl font-bold text-center mb-2" style={{ color: '#E8E8F0' }}>Excluir cliente?</h2>
        <p className="text-sm text-center mb-1" style={{ color: '#8888A0' }}>Você está prestes a excluir</p>
        <p className="font-semibold text-center mb-5" style={{ color: '#E8E8F0' }}>{client.name}</p>
        <div className="flex items-start gap-2 p-3 rounded-lg mb-6" style={{ background: 'rgba(243,156,18,0.08)', border: '1px solid rgba(243,156,18,0.2)' }}>
          <AlertTriangle size={14} style={{ color: '#F39C12', marginTop: 2, flexShrink: 0 }} />
          <p className="text-xs" style={{ color: '#8888A0' }}>
            Todas as posições ({client.positions?.length || 0} ativos · {fmtShort(client.total)}) serão removidas.
          </p>
        </div>
        <div className="flex gap-3">
          <button className="btn-ghost flex-1" onClick={onCancel} disabled={loading}>Cancelar</button>
          <button className="btn-primary flex-1 flex items-center justify-center gap-2" onClick={onConfirm} disabled={loading}>
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            {loading ? 'Excluindo...' : 'Excluir'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function ClientsPage() {
  const navigate = useNavigate()
  const { clients, loadingClients, fetchClients, removeClient } = useApp()
  const [deletingClient, setDeletingClient] = useState(null)
  const [deleteLoading, setDeleteLoading]   = useState(false)
  const [updatingPrices, setUpdatingPrices] = useState(false)
  const [updateMsg, setUpdateMsg]           = useState(null)

  const totalEntry   = clients.reduce((s, c) => s + (c.total || 0), 0)
  const totalCurrent = clients.reduce((s, c) => s + (c.total_current || c.total || 0), 0)
  const totalGainAbs = totalCurrent - totalEntry
  const totalGainPct = totalEntry > 0 ? (totalGainAbs / totalEntry * 100) : 0
  const hasPricing   = clients.some(c => c.total_current != null)

  function handleDeleteClick(e, client) {
    e.stopPropagation()  // não navega para o dashboard ao clicar em excluir
    setDeletingClient(client)
  }

  async function handleConfirmDelete() {
    setDeleteLoading(true)
    try {
      if (deletingClient.id) await apiDeleteClient(deletingClient.id)
    } catch {}
    removeClient(deletingClient.id || deletingClient.name)
    setDeletingClient(null)
    setDeleteLoading(false)
    fetchClients()
  }

  async function handleUpdatePrices() {
    setUpdatingPrices(true)
    setUpdateMsg(null)
    try {
      const result = await updatePricingNow()
      setUpdateMsg(result.message)
      await fetchClients()
    } catch (e) {
      setUpdateMsg('Erro ao atualizar preços.')
    } finally {
      setUpdatingPrices(false)
      setTimeout(() => setUpdateMsg(null), 4000)
    }
  }

  return (
    <div className="p-8">
      {deletingClient && (
        <ConfirmModal
          client={deletingClient}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeletingClient(null)}
          loading={deleteLoading}
        />
      )}

      <div className="flex items-start justify-between mb-8 animate-fade-up stagger-1">
        <div>
          <span className="badge mb-2 inline-block" style={{ background: 'rgba(52,152,219,0.15)', color: '#3498DB', border: '1px solid rgba(52,152,219,0.25)' }}>CLIENTES</span>
          <h1 className="font-display text-3xl font-bold mb-1" style={{ color: '#E8E8F0' }}>Carteira de Clientes</h1>
          <div className="flex items-center gap-3 flex-wrap">
            <p style={{ color: '#8888A0' }}>{clients.length} clientes</p>
            <span style={{ color: '#2A2A35' }}>·</span>
            <p style={{ color: '#8888A0' }}>
              Entrada: <span style={{ color: '#E8E8F0' }}>{fmtShort(totalEntry)}</span>
            </p>
            {hasPricing && (
              <>
                <span style={{ color: '#2A2A35' }}>·</span>
                <p style={{ color: '#8888A0' }}>
                  Atual: <span style={{ color: '#E8E8F0' }}>{fmtShort(totalCurrent)}</span>
                </p>
                <GainBadge abs={totalGainAbs} pct={totalGainPct} />
              </>
            )}
          </div>
          {updateMsg && <p className="text-xs mt-1" style={{ color: '#27AE60' }}>✓ {updateMsg}</p>}
        </div>
        <div className="flex gap-3">
          <button
            className="btn-ghost flex items-center gap-2"
            onClick={handleUpdatePrices}
            disabled={updatingPrices || loadingClients}
            title="Atualizar valores de mercado agora"
          >
            <TrendingUp size={14} style={{ color: updatingPrices ? '#C0392B' : undefined }} />
            {updatingPrices ? 'Atualizando...' : 'Atualizar Preços'}
          </button>
          <button className="btn-ghost flex items-center gap-2" onClick={fetchClients} disabled={loadingClients}>
            <RefreshCw size={14} className={loadingClients ? 'animate-spin' : ''} />
          </button>
          <button className="btn-primary flex items-center gap-2" onClick={() => navigate('/upload')}>
            <Plus size={16} /> Novo Extrato
          </button>
        </div>
      </div>

      {loadingClients && (
        <div className="flex items-center justify-center py-20">
          <Loader2 size={32} className="animate-spin" style={{ color: '#C0392B' }} />
        </div>
      )}

      {!loadingClients && clients.length === 0 && (
        <div className="text-center py-20">
          <p className="font-display text-xl font-semibold mb-2" style={{ color: '#E8E8F0' }}>Nenhum cliente ainda</p>
          <p className="text-sm mb-6" style={{ color: '#8888A0' }}>Faça upload do primeiro extrato para começar.</p>
          <button className="btn-primary" onClick={() => navigate('/upload')}>Novo Extrato</button>
        </div>
      )}

      {!loadingClients && clients.length > 0 && (
        <div className="grid grid-cols-1 gap-4 animate-fade-up stagger-2">
          {clients.map((client, i) => {
            const byClass     = client.by_class || []
            const top3        = [...byClass].sort((a, b) => b.value - a.value).slice(0, 3)
            const hasCurrent  = client.total_current != null
            const currentVal  = client.total_current || client.total || 0
            const gainAbs     = hasCurrent ? currentVal - (client.total || 0) : null
            const gainPct     = hasCurrent && client.total > 0 ? (gainAbs / client.total * 100) : null
            const pricingDate = client.pricing_updated_at
              ? new Date(client.pricing_updated_at).toLocaleDateString('pt-BR')
              : null

            return (
              <div key={client.id || client.name} className="card card-hover p-6 cursor-pointer" onClick={() => navigate('/dashboard')}>
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center font-display font-bold text-lg flex-shrink-0"
                      style={{ background: `hsl(${(i * 60 + 200) % 360}, 40%, 20%)`, color: `hsl(${(i * 60 + 200) % 360}, 60%, 70%)`, border: `1px solid hsl(${(i * 60 + 200) % 360}, 40%, 30%)` }}>
                      {client.name.split(' ').map(n => n[0]).slice(0, 2).join('')}
                    </div>
                    <div>
                      <p className="font-display font-semibold text-lg" style={{ color: '#E8E8F0' }}>{client.name}</p>
                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <Building2 size={13} style={{ color: '#8888A0' }} />
                          <span className="text-sm" style={{ color: '#8888A0' }}>{client.institutions || 0} instituições</span>
                        </div>
                        {client.last_update && (
                          <><span style={{ color: '#2A2A35' }}>·</span>
                          <span className="text-sm" style={{ color: '#8888A0' }}>Extrato {client.last_update}</span></>
                        )}
                        {pricingDate && (
                          <><span style={{ color: '#2A2A35' }}>·</span>
                          <span className="text-sm" style={{ color: '#555570' }}>Preços {pricingDate}</span></>
                        )}
                      </div>
                      <div className="flex gap-2 mt-3 flex-wrap">
                        {top3.map(cls => (
                          <span key={cls.name} className="badge" style={{ background: '#1E1E28', color: '#8888A0', border: '1px solid #2A2A35' }}>
                            {cls.name} · {cls.pct?.toFixed(0)}%
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="text-right">
                      <p className="text-xs mb-1" style={{ color: '#8888A0', fontFamily: 'JetBrains Mono', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        {hasCurrent ? 'Valor Atual' : 'Patrimônio'}
                      </p>
                      <p className="font-display text-2xl font-bold" style={{ color: '#C0392B' }}>
                        {fmtShort(currentVal)}
                      </p>
                      {hasCurrent && (
                        <p className="text-xs mt-0.5" style={{ color: '#555570', fontFamily: 'JetBrains Mono' }}>
                          Entrada: {fmtShort(client.total)}
                        </p>
                      )}
                      <GainBadge abs={gainAbs} pct={gainPct} />
                    </div>

                    <div className="flex flex-col items-center gap-2 mt-1">
                      <ArrowRight size={18} style={{ color: '#555570' }} />
                      <button
                        onClick={e => handleDeleteClick(e, client)}
                        title="Excluir cliente"
                        className="p-1.5 rounded-lg transition-all"
                        style={{ color: '#555570', border: '1px solid transparent' }}
                        onMouseEnter={e => { e.currentTarget.style.color = '#C0392B'; e.currentTarget.style.background = 'rgba(192,57,43,0.1)'; e.currentTarget.style.borderColor = 'rgba(192,57,43,0.2)' }}
                        onMouseLeave={e => { e.currentTarget.style.color = '#555570'; e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'transparent' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>

                {byClass.length > 0 && (
                  <div className="mt-5">
                    <div className="flex rounded-full overflow-hidden" style={{ height: 6 }}>
                      {byClass.map((cls, j) => (
                        <div key={cls.name} title={`${cls.name}: ${cls.pct?.toFixed(1)}%`}
                          style={{ width: `${cls.pct}%`, background: ['#C0392B', '#3498DB', '#9B59B6', '#F39C12', '#1ABC9C', '#E67E22'][j % 6], transition: 'width 0.5s' }} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
