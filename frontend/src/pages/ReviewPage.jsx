import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, AlertTriangle, Edit2, Trash2, Plus, Check, X, ArrowRight, Calendar } from 'lucide-react'
import { useApp } from '../lib/store.jsx'
import { confirmClient } from '../lib/api.js'

const ASSET_TYPES = ['Renda Fixa', 'Renda Variável', 'Fundo', 'FII', 'Previdência', 'Cripto', 'Estruturado', 'Offshore']

const TYPE_COLORS = {
  'Renda Fixa':     { bg: 'rgba(39,174,96,0.12)',  text: '#27AE60',  border: 'rgba(39,174,96,0.25)'  },
  'Renda Variável': { bg: 'rgba(52,152,219,0.12)', text: '#3498DB',  border: 'rgba(52,152,219,0.25)' },
  'Fundo':          { bg: 'rgba(155,89,182,0.12)', text: '#9B59B6',  border: 'rgba(155,89,182,0.25)' },
  'FII':            { bg: 'rgba(243,156,18,0.12)', text: '#F39C12',  border: 'rgba(243,156,18,0.25)' },
  'Previdência':    { bg: 'rgba(26,188,156,0.12)', text: '#1ABC9C',  border: 'rgba(26,188,156,0.25)' },
  'Cripto':         { bg: 'rgba(230,126,34,0.12)', text: '#E67E22',  border: 'rgba(230,126,34,0.25)' },
}

function TypeBadge({ type }) {
  const c = TYPE_COLORS[type] || { bg: 'rgba(136,136,160,0.12)', text: '#8888A0', border: 'rgba(136,136,160,0.25)' }
  return <span className="badge" style={{ background: c.bg, color: c.text, border: `1px solid ${c.border}` }}>{type}</span>
}

function ConfBar({ value }) {
  const pct   = Math.round(value * 100)
  const color = value >= 0.9 ? '#27AE60' : value >= 0.75 ? '#F39C12' : '#C0392B'
  const cls   = value >= 0.9 ? 'conf-high' : value >= 0.75 ? 'conf-medium' : 'conf-low'
  return (
    <div className="flex items-center gap-2">
      <div style={{ width: 40, height: 4, background: '#2A2A35', borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 2 }} />
      </div>
      <span className={`text-xs ${cls}`} style={{ fontFamily: 'JetBrains Mono', minWidth: 32 }}>{pct}%</span>
    </div>
  )
}

// data editável direto na célula, sem precisar abrir o modo de edição completo
function DateCell({ value, referenceDate, onChange }) {
  const isFromAI = !!value && value !== referenceDate
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="date"
        value={value || ''}
        onChange={e => onChange(e.target.value || null)}
        className="input-field"
        style={{ fontSize: 12, padding: '3px 6px', width: 130, fontFamily: 'JetBrains Mono' }}
      />
      {isFromAI && (
        <span title="Data extraída automaticamente pela IA" style={{ fontSize: 10, color: '#27AE60', fontFamily: 'JetBrains Mono', whiteSpace: 'nowrap' }}>IA ✓</span>
      )}
    </div>
  )
}

function fmt(n) { return n?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) ?? '—' }

export default function ReviewPage() {
  const navigate = useNavigate()
  const { extraction, setExtraction, addOrUpdateClient, fetchClients } = useApp()
  const [editingId, setEditingId]     = useState(null)
  const [editRow, setEditRow]         = useState(null)
  const [saving, setSaving]           = useState(false)
  const [confirmed, setConfirmed]     = useState(false)
  const [error, setError]             = useState(null)
  const [mergeResult, setMergeResult] = useState(null)

  if (!extraction) return (
    <div className="p-8 text-center" style={{ color: '#8888A0' }}>
      <p className="mb-4">Nenhum extrato para revisar.</p>
      <button className="btn-primary" onClick={() => navigate('/upload')}>Ir para Upload</button>
    </div>
  )

  const referenceDate = extraction.reference_date || null
  const positions     = extraction.positions || []
  const total         = positions.reduce((s, p) => s + (p.total || 0), 0)
  const lowConf       = positions.filter(p => p.confidence < 0.85).length
  const highConf      = positions.filter(p => p.confidence >= 0.9).length
  const withDate      = positions.filter(p => p.entry_date).length

  function updateEntryDate(id, date) {
    setExtraction({
      ...extraction,
      positions: positions.map(p => p.id === id ? { ...p, entry_date: date } : p)
    })
  }

  function startEdit(row) { setEditingId(row.id); setEditRow({ ...row }) }
  function cancelEdit()   { setEditingId(null); setEditRow(null) }
  function saveEdit() {
    setExtraction({ ...extraction, positions: positions.map(p => p.id === editingId ? { ...editRow } : p) })
    setEditingId(null)
    setEditRow(null)
  }
  function deleteRow(id) { setExtraction({ ...extraction, positions: positions.filter(p => p.id !== id) }) }
  function addRow() {
    const newRow = { id: Date.now(), asset: 'Novo Ativo', type: 'Renda Fixa', institution: extraction.institution || '', quantity: 1, unit_price: 0, total: 0, confidence: 1.0, entry_date: null }
    setExtraction({ ...extraction, positions: [...positions, newRow] })
    startEdit(newRow)
  }

  async function handleConfirm() {
    setSaving(true)
    setError(null)
    try {
      const payload = {
        client_name:    extraction.client_name,
        positions,
        pdf_path:       extraction.pdf_path || '',
        reference_date: referenceDate
      }
      const result = await confirmClient(payload)
      setMergeResult({ added: result.added || 0, updated: result.updated || 0 })
      await fetchClients()
      setConfirmed(true)
      setTimeout(() => navigate('/dashboard'), 2200)
    } catch (err) {
      // fallback modo demo — salva localmente se o backend não responder
      const fallback = {
        name:         extraction.client_name,
        total,
        positions,
        by_class:     computeByClass(positions),
        last_update:  new Date().toISOString().slice(0, 10),
        institutions: new Set(positions.map(p => p.institution)).size
      }
      addOrUpdateClient(fallback)
      setConfirmed(true)
      setTimeout(() => navigate('/dashboard'), 1800)
    } finally {
      setSaving(false)
    }
  }

  if (confirmed) return (
    <div className="p-8 flex items-center justify-center min-h-screen">
      <div className="text-center animate-fade-up">
        <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6" style={{ background: 'rgba(39,174,96,0.15)', border: '2px solid rgba(39,174,96,0.3)' }}>
          <CheckCircle2 size={40} style={{ color: '#27AE60' }} />
        </div>
        <h2 className="font-display text-2xl font-bold mb-2" style={{ color: '#E8E8F0' }}>Posições salvas!</h2>
        {mergeResult && (mergeResult.added > 0 || mergeResult.updated > 0) ? (
          <div className="flex gap-3 justify-center mt-3 mb-2">
            {mergeResult.added > 0 && (
              <span className="badge" style={{ background: 'rgba(39,174,96,0.15)', color: '#27AE60', border: '1px solid rgba(39,174,96,0.3)' }}>
                +{mergeResult.added} novo{mergeResult.added !== 1 ? 's' : ''}
              </span>
            )}
            {mergeResult.updated > 0 && (
              <span className="badge" style={{ background: 'rgba(52,152,219,0.15)', color: '#3498DB', border: '1px solid rgba(52,152,219,0.3)' }}>
                {mergeResult.updated} atualizado{mergeResult.updated !== 1 ? 's' : ''}
              </span>
            )}
          </div>
        ) : null}
        <p style={{ color: '#8888A0' }}>Redirecionando para o painel...</p>
      </div>
    </div>
  )

  return (
    <div className="p-8">
      <div className="flex items-start justify-between mb-8 animate-fade-up stagger-1">
        <div>
          <span className="badge mb-2 inline-block" style={{ background: 'rgba(243,156,18,0.15)', color: '#F39C12', border: '1px solid rgba(243,156,18,0.25)' }}>REVISÃO</span>
          <h1 className="font-display text-3xl font-bold mb-1" style={{ color: '#E8E8F0' }}>Revisar Extração</h1>
          <p style={{ color: '#8888A0' }}>
            <span style={{ color: '#E8E8F0' }}>{extraction.client_name}</span>
            {extraction.institution && ` · ${extraction.institution}`}
            {referenceDate && ` · Extrato de ${referenceDate}`}
          </p>
        </div>
        <button className="btn-primary flex items-center gap-2" onClick={handleConfirm} disabled={saving}>
          <Check size={16} /> {saving ? 'Salvando...' : 'Confirmar e Salvar'} <ArrowRight size={16} />
        </button>
      </div>

      <div className="grid grid-cols-4 gap-4 mb-6 animate-fade-up stagger-2">
        {[
          { label: 'Total Patrimônio',   value: fmt(total),                                                                          accent: true },
          { label: 'Posições Extraídas', value: positions.length },
          { label: 'Alta Confiança',     value: `${highConf} ativos`,            sub: '≥ 90%',                color: '#27AE60' },
          { label: 'Datas de Aplicação', value: `${withDate} / ${positions.length}`, sub: 'identificadas pela IA', color: withDate > 0 ? '#3498DB' : '#8888A0' },
        ].map(s => (
          <div key={s.label} className="card p-5">
            <p className="text-xs mb-1" style={{ color: '#8888A0', fontFamily: 'JetBrains Mono', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{s.label}</p>
            <p className="font-display text-xl font-bold" style={{ color: s.accent ? '#C0392B' : (s.color || '#E8E8F0') }}>{s.value}</p>
            {s.sub && <p className="text-xs mt-1" style={{ color: '#555570' }}>{s.sub}</p>}
          </div>
        ))}
      </div>

      {lowConf > 0 && (
        <div className="flex items-start gap-3 p-4 rounded-xl mb-3 animate-fade-up" style={{ background: 'rgba(243,156,18,0.08)', border: '1px solid rgba(243,156,18,0.2)' }}>
          <AlertTriangle size={16} style={{ color: '#F39C12', marginTop: 2, flexShrink: 0 }} />
          <p className="text-sm" style={{ color: '#E8E8F0' }}>
            <span style={{ color: '#F39C12', fontWeight: 600 }}>{lowConf} {lowConf === 1 ? 'posição' : 'posições'}</span> com confiança abaixo de 85%. Verifique antes de confirmar.
          </p>
        </div>
      )}

      <div className="flex items-start gap-3 p-4 rounded-xl mb-6 animate-fade-up" style={{ background: '#1A1A28', border: '1px solid #2A2A35' }}>
        <Calendar size={15} style={{ color: '#8888A0', marginTop: 2, flexShrink: 0 }} />
        <p className="text-sm" style={{ color: '#8888A0' }}>
          <span style={{ color: '#E8E8F0', fontWeight: 500 }}>Data de aplicação</span> — a IA tenta extrair automaticamente do extrato.
          Você pode corrigir ou preencher manualmente. Posições sem data usarão a data do extrato
          {referenceDate && <span style={{ color: '#3498DB' }}> ({referenceDate})</span>} como referência para o cálculo de rentabilidade.
        </p>
      </div>

      <div className="card overflow-hidden animate-fade-up stagger-3">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ativo</th>
                <th>Tipo</th>
                <th>Instituição</th>
                <th style={{ textAlign: 'right' }}>Qtd</th>
                <th style={{ textAlign: 'right' }}>Preço Unit.</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th>Data Aplicação</th>
                <th>Conf.</th>
                <th style={{ width: 72 }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {positions.map(row => (
                <tr key={row.id} style={row.confidence < 0.85 ? { background: 'rgba(243,156,18,0.04)' } : {}}>
                  {editingId === row.id ? (
                    <>
                      <td><input className="input-field" style={{ fontSize: 13 }} value={editRow.asset} onChange={e => setEditRow({ ...editRow, asset: e.target.value })} /></td>
                      <td>
                        <select className="input-field" style={{ fontSize: 13 }} value={editRow.type} onChange={e => setEditRow({ ...editRow, type: e.target.value })}>
                          {ASSET_TYPES.map(t => <option key={t}>{t}</option>)}
                        </select>
                      </td>
                      <td><input className="input-field" style={{ fontSize: 13 }} value={editRow.institution} onChange={e => setEditRow({ ...editRow, institution: e.target.value })} /></td>
                      <td>
                        <input className="input-field" style={{ fontSize: 13, textAlign: 'right' }} type="number" value={editRow.quantity}
                          onChange={e => { const q = parseFloat(e.target.value) || 0; setEditRow({ ...editRow, quantity: q, total: q * editRow.unit_price }) }} />
                      </td>
                      <td>
                        <input className="input-field" style={{ fontSize: 13, textAlign: 'right' }} type="number" value={editRow.unit_price}
                          onChange={e => { const up = parseFloat(e.target.value) || 0; setEditRow({ ...editRow, unit_price: up, total: editRow.quantity * up }) }} />
                      </td>
                      <td style={{ textAlign: 'right', color: '#E8E8F0', fontFamily: 'JetBrains Mono', fontSize: 13 }}>{fmt(editRow.total)}</td>
                      <td>
                        <input type="date" className="input-field" style={{ fontSize: 12, padding: '3px 6px', width: 130, fontFamily: 'JetBrains Mono' }}
                          value={editRow.entry_date || ''}
                          onChange={e => setEditRow({ ...editRow, entry_date: e.target.value || null })} />
                      </td>
                      <td><ConfBar value={1.0} /></td>
                      <td>
                        <div className="flex gap-1">
                          <button onClick={saveEdit} className="p-1.5 rounded" style={{ color: '#27AE60', background: 'rgba(39,174,96,0.1)' }}><Check size={14} /></button>
                          <button onClick={cancelEdit} className="p-1.5 rounded" style={{ color: '#C0392B', background: 'rgba(192,57,43,0.1)' }}><X size={14} /></button>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td>
                        <div className="flex items-center gap-2">
                          {row.confidence < 0.85 && <AlertTriangle size={13} style={{ color: '#F39C12', flexShrink: 0 }} />}
                          <span style={{ color: '#E8E8F0', fontWeight: 500 }}>{row.asset}</span>
                        </div>
                      </td>
                      <td><TypeBadge type={row.type} /></td>
                      <td style={{ color: '#8888A0', fontSize: 13 }}>{row.institution}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono', fontSize: 13, color: '#8888A0' }}>{row.quantity?.toLocaleString('pt-BR')}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono', fontSize: 13, color: '#8888A0' }}>{fmt(row.unit_price)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono', fontSize: 13, color: '#E8E8F0', fontWeight: 500 }}>{fmt(row.total)}</td>
                      <td>
                        <DateCell
                          value={row.entry_date}
                          referenceDate={referenceDate}
                          onChange={date => updateEntryDate(row.id, date)}
                        />
                      </td>
                      <td><ConfBar value={row.confidence} /></td>
                      <td>
                        <div className="flex gap-1">
                          <button onClick={() => startEdit(row)} className="p-1.5 rounded" style={{ color: '#8888A0' }}><Edit2 size={14} /></button>
                          <button onClick={() => deleteRow(row.id)} className="p-1.5 rounded" style={{ color: '#8888A0' }}><Trash2 size={14} /></button>
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t" style={{ borderColor: '#2A2A35' }}>
          <button onClick={addRow} className="btn-ghost flex items-center gap-2 text-sm"><Plus size={14} /> Adicionar posição manualmente</button>
        </div>
      </div>

      <div className="flex items-center justify-between mt-6 p-5 card animate-fade-up stagger-5">
        <div>
          <p className="font-display font-semibold" style={{ color: '#E8E8F0' }}>Tudo certo?</p>
          <p className="text-sm" style={{ color: '#8888A0' }}>
            {positions.length} posições · {fmt(total)} total
            {withDate > 0 && <span style={{ color: '#3498DB' }}> · {withDate} com data de aplicação</span>}
          </p>
        </div>
        <button className="btn-primary flex items-center gap-2" onClick={handleConfirm} disabled={saving}>
          <CheckCircle2 size={16} /> {saving ? 'Salvando...' : 'Confirmar e ir para o Painel'}
        </button>
      </div>
    </div>
  )
}

function computeByClass(positions) {
  const map   = {}
  const total = positions.reduce((s, p) => s + p.total, 0)
  for (const p of positions) { map[p.type] = (map[p.type] || 0) + p.total }
  return Object.entries(map).map(([name, value]) => ({ name, value, pct: total > 0 ? (value / total) * 100 : 0 }))
}
