import { useEffect, useRef, useState } from "react"
import { NavLink, Outlet, useLocation, useNavigate } from "react-router"
import {
  Bell,
  CalendarClock,
  ChevronDown,
  CircleHelp,
  FileBarChart,
  FolderKanban,
  LayoutDashboard,
  Menu,
  Moon,
  Radar,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  X,
  Zap,
} from "lucide-react"
import Logo from "./Logo"
import { Toasts } from "./UI"
import { useApp } from "../context/AppContext"
import { checkHealth, getAlerts } from "../services/api"

const nav = [
  ["Dashboard", "/", LayoutDashboard],
  ["Projects", "/projects", FolderKanban],
  ["Scan", "/scan", Radar],
  ["Vulnerabilities", "/vulnerabilities", ShieldAlert],
  ["Alerts", "/alerts", Bell],
  ["Scheduler", "/scheduler", CalendarClock],
  ["Reports", "/reports", FileBarChart],
  ["Settings", "/settings", Settings],
  ["Help", "/help", CircleHelp],
]

export default function AppShell() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [search, setSearch] = useState("")
  const { theme, setTheme, user, logout, toast, toasts } = useApp()
  const [unread, setUnread] = useState(0)
  const [online, setOnline] = useState(true)
  const searchRef = useRef(null)
  const initials = (user?.name || "?")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
  const location = useLocation()
  const navigate = useNavigate()
  const current =
    nav.find((item) =>
      item[1] === "/"
        ? location.pathname === "/"
        : location.pathname.startsWith(item[1]),
    )?.[0] || "DepGuard"

  const scan = () => navigate("/scan")

  // Keep the unread-alert counter and backend status fresh.
  useEffect(() => {
    let alive = true
    const tick = async () => {
      try {
        const ok = await checkHealth()
        if (alive) setOnline(ok)
        const alerts = await getAlerts()
        if (alive) setUnread(alerts.filter((a) => !a.read).length)
      } catch {
        if (alive) setOnline(false)
      }
    }
    tick()
    const timer = setInterval(tick, 30000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [location.pathname])

  // Ctrl/Cmd + K focuses the search box.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const submitSearch = (e) => {
    e.preventDefault()
    if (!search.trim()) return
    navigate(`/vulnerabilities?q=${encodeURIComponent(search)}`)
  }

  return (
    <div className="min-h-screen bg-app text-main">
      {mobileOpen && (
        <button
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        />
      )}
      <aside
        className={`sidebar ${collapsed ? "lg:w-[82px]" : "lg:w-[252px]"} ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="flex h-20 items-center justify-between border-b border-theme px-5">
          <Logo compact={collapsed} />
          <button
            className="icon-btn lg:hidden"
            onClick={() => setMobileOpen(false)}
          >
            <X size={19} />
          </button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
          {nav.map(([label, path, Icon], index) => (
            <div key={label}>
              {index === 7 && <div className="my-4 border-t border-theme" />}
              <NavLink
                to={path}
                end={path === "/"}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
              >
                <Icon size={19} />
                <span className={collapsed ? "lg:hidden" : ""}>{label}</span>
                {label === "Alerts" && unread > 0 && (
                  <span
                    className={`ml-auto rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white ${
                      collapsed ? "lg:hidden" : ""
                    }`}
                  >
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </NavLink>
            </div>
          ))}
        </nav>
        <div className="border-t border-theme p-3">
          {!collapsed && (
            <div className="mx-1 mb-3 hidden rounded-xl border border-cyan-400/20 bg-cyan-400/[.06] p-3 lg:block">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan-400">
                <Zap size={14} /> {online ? "Protection active" : "Backend offline"}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                {online
                  ? "Connected to the DepGuard server and OSV.dev."
                  : "Start the backend server, then refresh."}
              </p>
            </div>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="nav-link hidden w-full lg:flex"
          >
            <Menu size={19} />
            <span className={collapsed ? "hidden" : ""}>Collapse sidebar</span>
          </button>
        </div>
      </aside>

      <div
        className={`transition-all duration-300 ${
          collapsed ? "lg:pl-[82px]" : "lg:pl-[252px]"
        }`}
      >
        <header className="topbar">
          <div className="flex min-w-0 items-center gap-3">
            <button
              className="icon-btn lg:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} />
            </button>
            <div>
              <p className="hidden text-[10px] font-semibold uppercase tracking-[.18em] text-muted sm:block">
                Security workspace
              </p>
              <h1 className="truncate text-lg font-semibold">{current}</h1>
            </div>
          </div>
          <form onSubmit={submitSearch} className="search-box">
            <Search size={17} />
            <input
              ref={searchRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search CVEs, packages, projects…"
              aria-label="Global search"
            />
            <kbd>Ctrl K</kbd>
          </form>
          <div className="flex items-center gap-2">
            <button className="btn-primary hidden sm:flex" onClick={scan}>
              <Radar size={16} /> Scan now
            </button>
            <button
              className="icon-btn"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle color theme"
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              className="icon-btn relative"
              onClick={() => navigate("/alerts")}
              aria-label="Notifications"
            >
              <Bell size={18} />
              {unread > 0 && (
                <span className="notification-dot">{unread > 9 ? "9+" : unread}</span>
              )}
            </button>
            <div className="relative">
              <button
                className="flex items-center gap-2 rounded-xl p-1.5 hover:bg-hover"
                onClick={() => setProfileOpen(!profileOpen)}
              >
                <span className="avatar">{initials}</span>
                <ChevronDown className="hidden sm:block" size={14} />
              </button>
              {profileOpen && (
                <div className="profile-menu">
                  <div className="border-b border-theme px-4 py-3">
                    <p className="text-sm font-semibold">{user?.name}</p>
                    <p className="text-xs text-muted">{user?.email}</p>
                  </div>
                  <button
                    onClick={() => {
                      navigate("/settings")
                      setProfileOpen(false)
                    }}
                  >
                    Account settings
                  </button>
                  <button
                    className="text-red-400"
                    onClick={() => {
                      logout()
                      navigate("/login")
                    }}
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="main-content">
          <Outlet />
        </main>
      </div>
      <Toasts items={toasts} />
    </div>
  )
}
