import { useState } from "react"
import { useNavigate } from "react-router"
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Radar,
  ShieldCheck,
  Sparkles,
} from "lucide-react"
import Logo from "../components/Logo"
import { Spinner, Toasts } from "../components/UI"
import { useApp } from "../context/AppContext"
import { loginUser, signupUser } from "../services/api"

export default function AuthPage() {
  const [mode, setMode] = useState("login")
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)
  const { login, toast, toasts } = useApp()
  const navigate = useNavigate()

  const submit = async (e) => {
    e.preventDefault()
    setLoading(true)
    const form = new FormData(e.currentTarget)
    try {
      const response =
        mode === "login"
          ? await loginUser({
              email: form.get("email"),
              password: form.get("password"),
            })
          : await signupUser({
              name: form.get("name"),
              email: form.get("email"),
              password: form.get("password"),
            })
      login(response.token, response.user)
      toast(
        mode === "login"
          ? "Welcome back to DepGuard"
          : "Your workspace is ready",
      )
      navigate("/")
    } catch (error) {
      toast(error.message, "error")
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-visual">
        <div className="absolute left-10 top-9">
          <Logo />
        </div>
        <div className="radar-orbit orbit-one" />
        <div className="radar-orbit orbit-two" />
        <div className="relative z-10 max-w-lg">
          <div className="security-illustration">
            <div className="scan-line" />
            <ShieldCheck size={76} strokeWidth={1.3} />
            <Radar
              className="absolute bottom-8 right-8 text-cyan-400"
              size={32}
            />
            <span className="threat-dot dot-1" />
            <span className="threat-dot dot-2" />
            <span className="safe-dot" />
          </div>
          <p className="mt-10 text-xs font-bold uppercase tracking-[.25em] text-cyan-400">
            Always-on dependency defense
          </p>
          <h1 className="mt-4 text-4xl font-bold leading-tight">
            Secure every package.
            <br />
            Ship with confidence.
          </h1>
          <p className="mt-5 max-w-md leading-relaxed text-slate-400">
            DepGuard continuously checks your open-source dependencies and
            alerts your team before vulnerabilities reach production.
          </p>
          <div className="mt-8 flex flex-wrap gap-5 text-sm text-slate-300">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-green-400" /> OSV.dev
              intelligence
            </span>
            <span className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-green-400" /> Automated
              monitoring
            </span>
          </div>
        </div>
      </div>
      <div className="auth-form-wrap">
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>
          <div className="mb-8">
            <p className="flex items-center gap-2 text-sm font-semibold text-cyan-500">
              <Sparkles size={15} /> Security starts here
            </p>
            <h2 className="mt-3 text-3xl font-bold">
              {mode === "login" ? "Welcome back" : "Create your account"}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {mode === "login"
                ? "Sign in to monitor your dependency health."
                : "Start protecting your projects in minutes."}
            </p>
          </div>
          <form onSubmit={submit} className="space-y-5">
            {mode === "signup" && (
              <label className="field-label">
                Full name
                <input className="input" name="name" required minLength={2} placeholder="Your full name" />
              </label>
            )}
            <label className="field-label">
              Work email
              <input
                className="input"
                type="email"
                name="email"
                required
                placeholder="you@example.com"
              />
            </label>
            <label className="field-label">
              Password
              <div className="relative">
                <input
                  className="input pr-12"
                  type={show ? "text" : "password"}
                  name="password"
                  required
                  minLength={mode === "signup" ? 8 : 1}
                  placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                />
                <button
                  type="button"
                  onClick={() => setShow(!show)}
                  className="password-toggle"
                >
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>
            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 text-muted">
                <input type="checkbox" defaultChecked /> Remember me
              </label>
            </div>
            <button
              disabled={loading}
              className="btn-primary h-12 w-full justify-center"
            >
              {loading ? (
                <Spinner label="Securing session…" />
              ) : (
                <>
                  {mode === "login" ? "Sign in" : "Create account"}
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>
          <p className="mt-6 text-center text-sm text-muted">
            {mode === "login" ? "New to DepGuard?" : "Already have an account?"}{" "}
            <button
              type="button"
              className="font-semibold text-cyan-500"
              onClick={() => setMode(mode === "login" ? "signup" : "login")}
            >
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
        </div>
      </div>
      <Toasts items={toasts} />
    </div>
  )
}
