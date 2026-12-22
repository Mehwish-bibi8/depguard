import { useEffect, useState } from "react"
import {
  BellRing,
  ChevronDown,
  DatabaseZap,
  FileSearch,
  GraduationCap,
  ShieldCheck,
} from "lucide-react"
import { Badge, Card, PageSkeleton } from "../components/UI"

const faqs = [
  [
    "Does DepGuard upload my source code?",
    "No. DepGuard only reads dependency names and installed versions from requirements.txt or package.json. Your application source code is never required.",
  ],
  [
    "Where does vulnerability data come from?",
    "DepGuard queries OSV.dev, an open database that aggregates advisories from ecosystems including PyPI, npm, GitHub Security Advisories, and national vulnerability databases.",
  ],
  [
    "What does a security score mean?",
    "The 0–100 score weighs issue severity, vulnerability count, fix availability, and dependency exposure. A higher score indicates lower current risk.",
  ],
  [
    "Can I ignore a false positive?",
    "Yes. Open any vulnerability and choose Ignore. It remains visible for audit history but no longer contributes to active remediation work.",
  ],
  [
    "How often should projects be scanned?",
    "Daily scans are a good default. Internet-facing or high-change projects benefit from scans every six hours.",
  ],
]

export default function HelpPage() {
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 350)
    return () => clearTimeout(timer)
  }, [])
  if (loading) return <PageSkeleton />
  const steps = [
    [
      FileSearch,
      "Read the manifest",
      "DepGuard parses package names and exact installed versions.",
    ],
    [
      DatabaseZap,
      "Query OSV.dev",
      "Each dependency is matched against current public advisories.",
    ],
    [
      ShieldCheck,
      "Calculate risk",
      "CVSS scores and severity determine project security health.",
    ],
    [
      BellRing,
      "Alert your team",
      "Actionable fixes arrive through email, Telegram, or Discord.",
    ],
  ]
  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <div className="help-hero">
        <GraduationCap size={30} />
        <h2 className="mt-4 text-2xl font-bold">Understand DepGuard</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted">
          Learn how dependency scanning works and what each security signal
          means.
        </p>
      </div>
      <section>
        <h3 className="text-lg font-semibold">How DepGuard works</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-4">
          {steps.map(([Icon, title, description], index) => (
            <Card key={title} className="relative">
              <span className="step-number">0{index + 1}</span>
              <div className="report-icon">
                <Icon size={21} />
              </div>
              <h4 className="mt-4 font-semibold">{title}</h4>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                {description}
              </p>
            </Card>
          ))}
        </div>
      </section>
      <section>
        <h3 className="text-lg font-semibold">Severity guide</h3>
        <Card className="mt-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              [
                "Critical",
                "Immediate exploitation or severe impact is likely. Remediate now.",
                "9.0–10.0",
              ],
              [
                "High",
                "Significant impact with practical exploitation paths.",
                "7.0–8.9",
              ],
              [
                "Medium",
                "Moderate impact requiring specific conditions.",
                "4.0–6.9",
              ],
              ["Low", "Limited impact or difficult exploitation.", "0.1–3.9"],
            ].map(([level, description, score]) => (
              <div key={level} className="rounded-xl bg-soft p-4">
                <div className="flex items-center justify-between">
                  <Badge severity={level}>{level}</Badge>
                  <span className="font-mono text-xs text-muted">{score}</span>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </section>
      <section>
        <h3 className="text-lg font-semibold">Frequently asked questions</h3>
        <Card className="mt-4 !p-0 overflow-hidden">
          <div className="divide-y divide-theme">
            {faqs.map(([question, answer], index) => (
              <div key={question}>
                <button
                  className="flex w-full items-center justify-between gap-4 p-5 text-left text-sm font-semibold"
                  onClick={() => setOpen(open === index ? -1 : index)}
                >
                  {question}
                  <ChevronDown
                    className={`flex-none transition ${
                      open === index ? "rotate-180" : ""
                    }`}
                    size={17}
                  />
                </button>
                {open === index && (
                  <p className="px-5 pb-5 text-sm leading-relaxed text-muted">
                    {answer}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Card>
      </section>
      <Card className="border-cyan-400/20 bg-cyan-400/[.035] text-center">
        <GraduationCap className="mx-auto text-cyan-500" size={23} />
        <h3 className="mt-3 font-semibold">A security education project</h3>
        <p className="mx-auto mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          DepGuard is designed to teach practical software supply-chain
          security. Findings should support—not replace—professional security
          review, testing, and responsible patch management.
        </p>
      </Card>
    </div>
  )
}
