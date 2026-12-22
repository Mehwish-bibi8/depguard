import { Navigate, createBrowserRouter } from "react-router"
import AppShell from "../components/AppShell"
import { useApp } from "../context/AppContext"
import AuthPage from "../pages/AuthPage"
import Dashboard from "../pages/Dashboard"
import Projects from "../pages/Projects"
import ProjectDetail from "../pages/ProjectDetail"
import ScanPage from "../pages/ScanPage"
import VulnerabilitiesPage from "../pages/VulnerabilitiesPage"
import AlertsPage from "../pages/AlertsPage"
import SchedulerPage from "../pages/SchedulerPage"
import ReportsPage from "../pages/ReportsPage"
import SettingsPage from "../pages/SettingsPage"
import HelpPage from "../pages/HelpPage"
import { GlobalErrorPage, NotFoundPage } from "../pages/ErrorPages"

function ProtectedLayout() {
  const { token } = useApp()
  return token ? <AppShell /> : <Navigate to="/login" replace />
}

function LoginRoute() {
  const { token } = useApp()
  return token ? <Navigate to="/" replace /> : <AuthPage />
}

export const router = createBrowserRouter([
  { path: "/login", Component: LoginRoute, ErrorBoundary: GlobalErrorPage },
  {
    path: "/",
    Component: ProtectedLayout,
    ErrorBoundary: GlobalErrorPage,
    children: [
      { index: true, Component: Dashboard },
      { path: "projects", Component: Projects },
      { path: "projects/:projectId", Component: ProjectDetail },
      { path: "scan", Component: ScanPage },
      { path: "vulnerabilities", Component: VulnerabilitiesPage },
      { path: "alerts", Component: AlertsPage },
      { path: "scheduler", Component: SchedulerPage },
      { path: "reports", Component: ReportsPage },
      { path: "settings", Component: SettingsPage },
      { path: "help", Component: HelpPage },
      { path: "*", Component: NotFoundPage },
    ],
  },
])
