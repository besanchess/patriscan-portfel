import { authHeaders, saveSession, clearSession, getRefreshToken } from './auth.js'

const BASE = '/api'

let isRefreshing = false
let refreshQueue = []  // requests que chegaram enquanto um refresh já estava em andamento

async function attemptRefresh() {
  const refreshToken = getRefreshToken()
  if (!refreshToken) throw new Error('Sessão expirada. Faça login novamente.')

  const res = await fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken })
  })
  if (!res.ok) {
    clearSession()
    window.location.href = '/login'
    throw new Error('Sessão expirada. Faça login novamente.')
  }
  const data = await res.json()
  saveSession(data.access_token, data.user, data.refresh_token)
  return data.access_token
}

async function req(method, path, body, isForm = false) {
  const doRequest = async (token) => {
    const headers = token ? { Authorization: `Bearer ${token}` } : authHeaders()
    const opts = { method, headers }
    if (body) {
      if (isForm) {
        opts.body = body
      } else {
        opts.body = JSON.stringify(body)
        opts.headers['Content-Type'] = 'application/json'
      }
    }
    return fetch(`${BASE}${path}`, opts)
  }

  let res = await doRequest(null)

  if (res.status === 401) {
    if (isRefreshing) {
      // já tem um refresh rolando — enfileira e reusa o token novo quando terminar
      await new Promise(resolve => refreshQueue.push(resolve))
      res = await doRequest(null)
    } else {
      isRefreshing = true
      try {
        const newToken = await attemptRefresh()
        refreshQueue.forEach(cb => cb())
        refreshQueue = []
        res = await doRequest(newToken)
      } catch (e) {
        refreshQueue.forEach(cb => cb())
        refreshQueue = []
        throw e
      } finally {
        isRefreshing = false
      }
    }
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Erro ${res.status}`)
  return data
}

export const login   = (email, password)            => req('POST', '/auth/login',  { email, password })
export const signup  = (email, password, full_name) => req('POST', '/auth/signup', { email, password, full_name })
export const logout  = ()                           => req('POST', '/auth/logout')

export const getClients    = ()        => req('GET',    '/clients')
export const getClient     = (id)      => req('GET',    `/clients/${id}`)
export const deleteClient  = (id)      => req('DELETE', `/clients/${id}`)
export const confirmClient = (payload) => req('POST',   '/confirm', payload)

export async function extractPDF(file, clientName, cpfPrefix) {
  const form = new FormData()
  form.append('file', file)
  form.append('client_name', clientName)
  form.append('cpf_prefix', cpfPrefix || '')
  return req('POST', '/extract', form, true)
}

export const getClientPricing = (clientId) => req('GET',  `/clients/${clientId}/pricing`)
export const getCDI            = ()         => req('GET',  '/pricing/cdi')
export const updatePricingNow  = ()         => req('POST', '/pricing/update-now')

export const getExtratos = () => req('GET', '/extratos')

export const MOCK_EXTRACTION = {
  client_name: 'João Silva',
  institution: 'XP Investimentos',
  reference_date: '2024-08-31',
  positions: [
    { id: 1, asset: 'Tesouro IPCA+ 2029',      type: 'Renda Fixa',     institution: 'XP Investimentos', quantity: 1,   unit_price: 4823.10,   total: 4823.10,   confidence: 0.97 },
    { id: 2, asset: 'CDB Banco Inter 120%CDI',  type: 'Renda Fixa',     institution: 'XP Investimentos', quantity: 1,   unit_price: 52400.00,  total: 52400.00,  confidence: 0.94 },
    { id: 3, asset: 'PETR4',                    type: 'Renda Variável', institution: 'XP Investimentos', quantity: 850, unit_price: 38.72,     total: 32912.00,  confidence: 0.99 },
    { id: 4, asset: 'VALE3',                    type: 'Renda Variável', institution: 'XP Investimentos', quantity: 400, unit_price: 62.15,     total: 24860.00,  confidence: 0.99 },
    { id: 5, asset: 'HGLG11',                   type: 'FII',            institution: 'XP Investimentos', quantity: 120, unit_price: 168.40,    total: 20208.00,  confidence: 0.96 },
    { id: 6, asset: 'BTG Pactual FIC FIM',      type: 'Fundo',          institution: 'XP Investimentos', quantity: 1,   unit_price: 198450.00, total: 198450.00, confidence: 0.91 },
    { id: 7, asset: 'LCA Itaú 96%CDI',          type: 'Renda Fixa',     institution: 'XP Investimentos', quantity: 1,   unit_price: 75000.00,  total: 75000.00,  confidence: 0.88 },
    { id: 8, asset: 'ETF BOVA11',               type: 'Renda Variável', institution: 'XP Investimentos', quantity: 310, unit_price: 112.50,    total: 34875.00,  confidence: 0.98 },
    { id: 9, asset: 'PGBL Brasilprev',           type: 'Previdência',    institution: 'XP Investimentos', quantity: 1,   unit_price: 43792.40,  total: 43792.40,  confidence: 0.85 },
  ]
}
