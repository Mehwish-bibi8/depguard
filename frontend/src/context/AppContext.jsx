import { createContext, useContext, useEffect, useMemo, useState } from "react"

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [theme, setTheme] = useState(
    () => localStorage.getItem("depguard-theme") || "dark",
  )
  const [token, setToken] = useState(() =>
    localStorage.getItem("depguard-token"),
  )
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("depguard-user"))
    } catch {
      return null
    }
  })
  const [toasts, setToasts] = useState([])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem("depguard-theme", theme)
  }, [theme])

  const toast = (message, type = "success") => {
    const id = Date.now()
    setToasts((current) => [...current, { id, message, type }])
    setTimeout(
      () => setToasts((current) => current.filter((item) => item.id !== id)),
      3500,
    )
  }

  const login = (nextToken, nextUser) => {
    localStorage.setItem("depguard-token", nextToken)
    localStorage.setItem("depguard-user", JSON.stringify(nextUser))
    setToken(nextToken)
    setUser(nextUser)
  }
  const logout = () => {
    localStorage.removeItem("depguard-token")
    localStorage.removeItem("depguard-user")
    setToken(null)
    setUser(null)
  }

  const value = useMemo(
    () => ({ theme, setTheme, token, user, login, logout, toast, toasts }),
    [theme, token, user, toasts],
  )
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export const useApp = () => useContext(AppContext)
