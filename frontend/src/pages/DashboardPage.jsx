import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid
} from 'recharts'
import { TrendingUp, Building2, FileText, ArrowUpRight, Plus, ChevronDown, ChevronUp, Loader2, Download } from 'lucide-react'
import { useApp } from '../lib/store.jsx'

const PIE_COLORS = ['#C0392B', '#3498DB', '#9B59B6', '#F39C12', '#1ABC9C', '#E67E22', '#27AE60']

const TYPE_COLORS = {
  'Renda Fixa':     '#27AE60',
  'Renda Variável': '#3498DB',
  'Fundo':          '#9B59B6',
  'FII':            '#F39C12',
  'Previdência':    '#1ABC9C',
  'Cripto':         '#E67E22',
}

function fmt(n)      { return n?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) ?? '—' }
function fmtShort(n) {
  if (!n && n !== 0) return '—'
  if (n >= 1_000_000) return `R$ ${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000)     return `R$ ${(n / 1_000).toFixed(0)}k`
  return fmt(n)
}

const CustomTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null
  const data   = payload[0].payload
  const label  = data.name
  const amount = data.value ?? data.displayTotal ?? data.total ?? 0
  return (
    <div className="card px-4 py-3" style={{ minWidth: 160 }}>
      <p style={{ color: '#8888A0', fontSize: 12, marginBottom: 4 }}>{label}</p>
      <p style={{ color: '#E8E8F0', fontWeight: 600, fontFamily: 'JetBrains Mono', fontSize: 14 }}>{fmt(amount)}</p>
    </div>
  )
}

function exportCSV(client) {
  const total     = client.total || 0
  const positions = client.positions || []

  const rows = [
    [`Relatório Patrimonial — ${client.name}`],
    [`Gerado em: ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')}`],
    [`Última atualização: ${client.last_update || '—'}`],
    [],
    ['Ativo', 'Tipo', 'Instituição', 'Quantidade', 'Preço Unitário (R$)', 'Total (R$)', '% Carteira', 'Data Aplicação'],
  ]

  positions.forEach(p => {
    const pct = total > 0 ? (p.total / total * 100) : 0
    rows.push([
      p.asset,
      p.type,
      p.institution,
      p.quantity,
      p.unit_price,
      p.total,
      parseFloat(pct.toFixed(2)),
      p.entry_date || '—',
    ])
  })

  rows.push([])
  rows.push(['TOTAL', '', '', '', '', total, 100, ''])

  const escape = cell => {
    if (cell === null || cell === undefined) return ''
    // ponto-e-vírgula como separador e vírgula decimal para o Excel abrir direto no pt-BR
    const s = String(cell).replace('.', ',')
    return (s.includes(';') || s.includes('"') || s.includes('\n'))
      ? `"${s.replace(/"/g, '""')}"` : s
  }

  const csv  = rows.map(r => r.map(escape).join(';')).join('\n')
  // BOM necessário para o Excel reconhecer a codificação UTF-8
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = `PatriScan_${client.name.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const { clients, loadingClients } = useApp()
  const [selectedClient, setSelectedClient]       = useState(null)
  const [expandedPositions, setExpandedPositions] = useState(false)

  const activeClient = selectedClient
    ? clients.find(c => (c.id || c.name) === selectedClient)
    : clients[0]

  const totalEntry   = clients.reduce((s, c) => s + (c.total || 0), 0)
  const totalCurrent = clients.reduce((s, c) => s + (c.total_current || c.total || 0), 0)
  const totalGainAbs = totalCurrent - totalEntry
  const totalGainPct = totalEntry > 0 ? (totalGainAbs / totalEntry * 100) : 0
  const hasPricing   = clients.some(c => c.total_current != null)

  const globalByClass = {}
  clients.forEach(c => {
    (c.by_class || []).forEach(({ name, value }) => {
      globalByClass[name] = (globalByClass[name] || 0) + value
    })
  })
  const globalPie = Object.entries(globalByClass).map(([name, value]) => ({ name, value }))

  const allPositions       = activeClient?.positions || []
  const displayedPositions = expandedPositions ? allPositions : allPositions.slice(0, 6)

  if (loadingClients) return (
    <div className="flex items-center justify-center min-h-screen">
      <Loader2 size={32} className="animate-spin" style={{ color: '#C0392B' }} />
    </div>
  )

  if (!loadingClients && clients.length === 0) return (
    <div className="p-8 flex items-center justify-center min-h-screen">
      <div className="text-center">
        <p className="font-display text-2xl font-bold mb-2" style={{ color: '#E8E8F0' }}>Nenhum cliente ainda</p>
        <p className="text-sm mb-6" style={{ color: '#8888A0' }}>Faça upload do primeiro extrato para ver o painel.</p>
        <button className="btn-primary" onClick={() => navigate('/upload')}>Novo Extrato</button>
      </div>
    </div>
  )

  return (
    <div className="p-8">
      <div className="flex items-start justify-between mb-8 animate-fade-up stagger-1">
        <div>
          <span className="badge mb-2 inline-block" style={{ background: 'rgba(39,174,96,0.15)', color: '#27AE60', border: '1px solid rgba(39,174,96,0.25)' }}>
            PAINEL
          </span>
          <h1 className="font-display text-3xl font-bold mb-1" style={{ color: '#E8E8F0' }}>Consolidação Patrimonial</h1>
          <p style={{ color: '#8888A0' }}>
            {clients.length} clientes · Entrada {fmtShort(totalEntry)}
            {hasPricing && <span> · Atual <span style={{ color: '#E8E8F0' }}>{fmtShort(totalCurrent)}</span></span>}
          </p>
        </div>
        <button className="btn-primary flex items-center gap-2" onClick={() => navigate('/upload')}>
          <Plus size={16} /> Novo Extrato
        </button>
      </div>

      <div className="grid grid-cols-4 gap-4 mb-8 animate-fade-up stagger-2">
        {[
          { label: hasPricing ? 'AUM Atual'   : 'AUM Total',  value: fmtShort(hasPricing ? totalCurrent : totalEntry), sub: hasPricing ? `Entrada: ${fmtShort(totalEntry)}` : null, icon: TrendingUp,   color: '#C0392B' },
          { label: hasPricing ? 'Ganho Total' : 'Clientes',   value: hasPricing ? fmtShort(totalGainAbs) : clients.length, sub: hasPricing ? `${totalGainPct >= 0 ? '+' : ''}${totalGainPct.toFixed(2)}% desde entrada` : null, icon: FileText, color: hasPricing && totalGainAbs >= 0 ? '#27AE60' : '#3498DB' },
          { label: 'Instituições',    value: clients.reduce((s, c) => s + (c.institutions || 0), 0),      icon: Building2,   color: '#9B59B6' },
          { label: 'Posições Totais', value: clients.reduce((s, c) => s + (c.positions?.length || 0), 0), icon: ArrowUpRight, color: '#27AE60' },
        ].map(({ label, value, sub, icon: Icon, color }) => (
          <div key={label} className="card p-5 card-hover">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center mb-3" style={{ background: `${color}18`, border: `1px solid ${color}30` }}>
              <Icon size={16} style={{ color }} />
            </div>
            <p className="text-xs mb-1" style={{ color: '#8888A0', fontFamily: 'JetBrains Mono', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</p>
            <p className="font-display text-2xl font-bold" style={{ color: '#E8E8F0' }}>{value}</p>
            {sub && <p className="text-xs mt-1" style={{ color: '#555570' }}>{sub}</p>}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-6 mb-8">
        <div className="card p-6 animate-fade-up stagger-3">
          <h3 className="font-display font-semibold mb-1" style={{ color: '#E8E8F0' }}>Distribuição Global</h3>
          <p className="text-xs mb-5" style={{ color: '#8888A0' }}>Todos os clientes · por classe</p>
          {globalPie.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie data={globalPie} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="value">
                    {globalPie.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} stroke="none" />)}
                  </Pie>
                  <Tooltip content={<CustomTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-2 mt-2">
                {globalPie.map((item, i) => (
                  <div key={item.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                      <span style={{ color: '#8888A0', fontSize: 13 }}>{item.name}</span>
                    </div>
                    <span style={{ color: '#E8E8F0', fontSize: 13, fontFamily: 'JetBrains Mono' }}>
                      {totalEntry > 0 ? ((item.value / totalEntry) * 100).toFixed(1) : '0.0'}%
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-center py-10" style={{ color: '#555570' }}>Sem dados de alocação</p>
          )}
        </div>

        <div className="card p-6 col-span-2 animate-fade-up stagger-3">
          <h3 className="font-display font-semibold mb-1" style={{ color: '#E8E8F0' }}>Patrimônio por Cliente</h3>
          <p className="text-xs mb-5" style={{ color: '#8888A0' }}>{hasPricing ? 'Valor de mercado atual' : 'Valor de entrada'}</p>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={clients.map(c => ({ ...c, displayTotal: c.total_current || c.total }))} barSize={28} margin={{ top: 0, right: 0, bottom: 0, left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2A2A35" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: '#8888A0', fontSize: 11, fontFamily: 'DM Sans' }} axisLine={false} tickLine={false}
                tickFormatter={n => n.split(' ')[0]} />
              <YAxis tick={{ fill: '#555570', fontSize: 11, fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false}
                tickFormatter={v => fmtShort(v)} />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
              <Bar dataKey="displayTotal" fill="#C0392B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="animate-fade-up stagger-4">
        <div className="flex items-center gap-3 mb-4">
          <h3 className="font-display font-semibold" style={{ color: '#E8E8F0' }}>Posições do Cliente</h3>
          <div className="flex gap-2 flex-wrap">
            {clients.map(c => {
              const key      = c.id || c.name
              const isActive = (selectedClient || (clients[0]?.id || clients[0]?.name)) === key
              return (
                <button key={key} onClick={() => { setSelectedClient(key); setExpandedPositions(false) }}
                  className="badge cursor-pointer transition-all"
                  style={isActive
                    ? { background: 'rgba(192,57,43,0.15)', color: '#C0392B', border: '1px solid rgba(192,57,43,0.3)' }
                    : { background: '#1E1E28', color: '#8888A0', border: '1px solid #2A2A35' }
                  }>
                  {c.name.split(' ')[0]}
                </button>
              )
            })}
          </div>
        </div>

        {activeClient && (
          <div className="card overflow-hidden">
            <div className="p-5 border-b flex items-center justify-between" style={{ borderColor: '#2A2A35' }}>
              <div>
                <p className="font-display font-semibold" style={{ color: '#E8E8F0' }}>{activeClient.name}</p>
                <p className="text-sm" style={{ color: '#8888A0' }}>
                  {activeClient.institutions || 0} instituições
                  {activeClient.last_update && ` · Atualizado ${activeClient.last_update}`}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="text-xs mb-1" style={{ color: '#8888A0', fontFamily: 'JetBrains Mono', textTransform: 'uppercase' }}>Total</p>
                  <p className="font-display text-xl font-bold" style={{ color: '#C0392B' }}>{fmt(activeClient.total)}</p>
                </div>
                {allPositions.length > 0 && (
                  <button
                    onClick={() => exportCSV(activeClient)}
                    className="btn-ghost flex items-center gap-2 text-sm"
                    title="Baixar posições em CSV (abre no Excel)"
                  >
                    <Download size={14} />
                    Exportar
                  </button>
                )}
              </div>
            </div>

            {allPositions.length > 0 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Ativo</th><th>Tipo</th><th>Instituição</th>
                        <th style={{ textAlign: 'right' }}>Qtd</th>
                        <th style={{ textAlign: 'right' }}>Total</th>
                        <th style={{ textAlign: 'right' }}>% Carteira</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedPositions.map((p, i) => {
                        const pct   = activeClient.total > 0 ? (p.total / activeClient.total) * 100 : 0
                        const color = TYPE_COLORS[p.type] || '#8888A0'
                        return (
                          <tr key={p.id || i}>
                            <td style={{ color: '#E8E8F0', fontWeight: 500 }}>{p.asset}</td>
                            <td>
                              <span className="badge" style={{ background: `${color}18`, color, border: `1px solid ${color}28` }}>{p.type}</span>
                            </td>
                            <td style={{ color: '#8888A0', fontSize: 13 }}>{p.institution}</td>
                            <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono', fontSize: 13, color: '#8888A0' }}>
                              {p.quantity?.toLocaleString('pt-BR')}
                            </td>
                            <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono', fontSize: 13, color: '#E8E8F0', fontWeight: 500 }}>
                              {fmt(p.total)}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="flex items-center justify-end gap-2">
                                <div style={{ width: 48, height: 4, background: '#2A2A35', borderRadius: 2, overflow: 'hidden' }}>
                                  <div style={{ width: `${Math.min(pct, 100)}%`, height: '100%', background: color, borderRadius: 2 }} />
                                </div>
                                <span style={{ fontFamily: 'JetBrains Mono', fontSize: 12, color: '#8888A0', minWidth: 36 }}>
                                  {pct.toFixed(1)}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                {allPositions.length > 6 && (
                  <div className="p-4 border-t flex justify-center" style={{ borderColor: '#2A2A35' }}>
                    <button onClick={() => setExpandedPositions(!expandedPositions)} className="btn-ghost flex items-center gap-2 text-sm">
                      {expandedPositions
                        ? <><ChevronUp size={14} /> Ver menos</>
                        : <><ChevronDown size={14} /> Ver todas as {allPositions.length} posições</>}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="p-10 text-center" style={{ color: '#8888A0' }}>
                <p className="text-sm">Posições não disponíveis para este cliente.</p>
                <p className="text-xs mt-1" style={{ color: '#555570' }}>Faça upload do extrato para ver as posições.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
