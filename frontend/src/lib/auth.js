const TOKEN_KEY   = 'patriscan_token'
const REFRESH_KEY = 'patriscan_refresh'
const USER_KEY    = 'patriscan_user'

export function saveSession(accessToken, user, refreshToken = null) {
  localStorage.setItem(TOKEN_KEY, accessToken)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken)
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(REFRESH_KEY)
  localStorage.removeItem(USER_KEY)
}

export function getToken()        { return localStorage.getItem(TOKEN_KEY) }
export function getRefreshToken() { return localStorage.getItem(REFRESH_KEY) }
export function getUser()         { try { return JSON.parse(localStorage.getItem(USER_KEY)) } catch { return null } }
export function isLoggedIn()      { return !!getToken() }
export function authHeaders()     { const t = getToken(); return t ? { Authorization: `Bearer ${t}` } : {} }
