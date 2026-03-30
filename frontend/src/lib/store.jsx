import { createContext, useContext, useState, useEffect } from 'react'
import { getUser, clearSession } from './auth.js'
import { getClients } from './api.js'

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [user, setUser]                     = useState(getUser)
  const [extraction, setExtraction]         = useState(null)
  const [clients, setClients]               = useState([])
  const [loadingClients, setLoadingClients] = useState(false)

  useEffect(() => {
    if (user) fetchClients()
  }, [user])

  async function fetchClients() {
    setLoadingClients(true)
    try {
      const data = await getClients()
      // o campo institutions do banco pode estar desatualizado — recalcula a partir das positions
      const fixed = data.map(c => {
        const positions = c.positions || []
        const instCount = positions.length > 0
          ? new Set(positions.map(p => p.institution).filter(Boolean)).size
          : (c.institutions || 0)
        return { ...c, institutions: instCount }
      })
      setClients(fixed)
    } catch {
      // sem backend ou token expirado — mantém lista vazia silenciosamente
    } finally {
      setLoadingClients(false)
    }
  }

  function signIn(userData) {
    setUser(userData)
    fetchClients()
  }

  function signOut() {
    clearSession()
    setUser(null)
    setClients([])
    setExtraction(null)
  }

  function removeClient(id) {
    setClients(prev => prev.filter(c => c.id !== id))
  }

  function addOrUpdateClient(client) {
    const positions = client.positions || []
    const instCount = positions.length > 0
      ? new Set(positions.map(p => p.institution).filter(Boolean)).size
      : (client.institutions || 0)
    const fixed = { ...client, institutions: instCount }

    setClients(prev => {
      const idx = prev.findIndex(c => c.id === fixed.id || c.name === fixed.name)
      if (idx >= 0) { const u = [...prev]; u[idx] = fixed; return u }
      return [...prev, fixed]
    })
  }

  return (
    <AppContext.Provider value={{
      user, signIn, signOut,
      extraction, setExtraction,
      clients, loadingClients, fetchClients,
      removeClient, addOrUpdateClient
    }}>
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => useContext(AppContext)
