import { AlertTriangle, ArrowLeft, Home, SearchX } from "lucide-react"
import { isRouteErrorResponse, useNavigate, useRouteError } from "react-router"
import Logo from "../components/Logo"

export function NotFoundPage() {
  const navigate = useNavigate()
  return (
    <div className="error-page">
      <Logo />
      <div className="error-code">404</div>
      <SearchX size={42} className="text-cyan-500" />
      <h1 className="mt-5 text-2xl font-bold">Page not found</h1>
      <p className="mt-2 max-w-md text-center text-sm text-muted">
        The page may have moved, or the address may be incorrect.
      </p>
      <div className="mt-6 flex gap-3">
        <button className="btn-secondary" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} /> Go back
        </button>
        <button className="btn-primary" onClick={() => navigate("/")}>
          <Home size={16} /> Dashboard
        </button>
      </div>
    </div>
  )
}

export function GlobalErrorPage() {
  const error = useRouteError()
  const navigate = useNavigate()
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error?.message || "An unexpected application error occurred."
  return (
    <div className="error-page">
      <Logo />
      <AlertTriangle size={48} className="mt-16 text-red-400" />
      <h1 className="mt-5 text-2xl font-bold">DepGuard hit an error</h1>
      <p className="mt-2 max-w-lg text-center text-sm text-muted">{message}</p>
      <button className="btn-primary mt-6" onClick={() => navigate("/")}>
        <Home size={16} /> Return to dashboard
      </button>
    </div>
  )
}
