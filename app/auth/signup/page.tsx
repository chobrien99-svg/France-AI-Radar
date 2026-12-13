"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Events } from "@/lib/analytics"
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button"
import { FREE_TIER_LABEL } from "@/lib/subscription"

export default function SignupPage() {
  const router = useRouter()

  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  // Where to go once the account is confirmed: ?next= if given (e.g. a
  // profile), otherwise the guided "Start here" page.
  function nextPath() {
    const n = new URLSearchParams(window.location.search).get("next")
    return n && n.startsWith("/") && !n.startsWith("//") ? n : "/start"
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    Events.signupStarted()

    const supabase = createClient()
    const { data: authData, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: `${window.location.origin}/auth/callback?${new URLSearchParams({ next: nextPath() }).toString()}`,
      },
    })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    if (authData.user) {
      Events.signupCompleted(authData.user.id)
    }
    setSuccess(true)
    setLoading(false)
  }

  if (success) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-md">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center bg-accent-green/10">
            <span className="text-xl text-accent-green">✓</span>
          </div>
          <h1 className="mb-2 font-serif text-lg font-semibold text-foreground">Check your email</h1>
          <p className="mb-6 text-sm text-muted-foreground">
            We sent a confirmation link to <strong>{email}</strong>. Click it to activate your free {FREE_TIER_LABEL} account.
          </p>
          <ol className="space-y-3 text-left text-[13px]">
            <li className="border-l-2 border-l-primary bg-card px-4 py-3">
              <strong className="text-foreground">1. Confirm your email</strong>
              <span className="block text-muted-foreground">The link opens the Radar, signed in.</span>
            </li>
            <li className="border-l-2 border-l-border bg-card px-4 py-3">
              <strong className="text-foreground">2. Read strong sample briefings, in full</strong>
              <span className="block text-muted-foreground">Real, editor-approved files: signals, founders, why each company matters, open questions.</span>
            </li>
            <li className="border-l-2 border-l-border bg-card px-4 py-3">
              <strong className="text-foreground">3. Talk to us, or choose a plan</strong>
              <span className="block text-muted-foreground">
                <Link href="/walkthrough?from=signup_success" className="text-primary hover:underline">Book a 10-minute walkthrough</Link>
                {" "}or{" "}
                <Link href="/pricing" className="text-primary hover:underline">see plans</Link>. No card needed until then.
              </span>
            </li>
          </ol>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="grid w-full max-w-4xl items-center gap-10 md:grid-cols-[1fr_minmax(0,380px)]">
        {/* What a free account gives you */}
        <div className="order-2 md:order-1">
          <p className="section-kicker mb-2">Free {FREE_TIER_LABEL} account · no card</p>
          <h2 className="mb-3 font-serif text-[26px] font-bold leading-tight tracking-tight text-foreground">
            See what the Radar delivers before you pay for anything.
          </h2>
          <p className="mb-5 text-[14px] leading-relaxed text-muted-foreground">
            A {FREE_TIER_LABEL} account opens every briefing our editors have approved as a sample, in full: real companies,
            nothing blurred. They are the same kind of file subscribers read on every company we track. Depth varies with
            what can be verified.
          </p>
          <ul className="space-y-2.5 text-[13.5px]">
            {[
              ["The signals", "each one sourced and scored for strength"],
              ["The founders", "track records, labs, previous companies"],
              ["Why it matters", "the editor's case for or against a first call"],
              ["What remains unverified", "and the questions worth asking"],
            ].map(([k, v]) => (
              <li key={k} className="flex gap-2.5">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 bg-primary" />
                <span><strong className="text-foreground">{k}:</strong> <span className="text-muted-foreground">{v}</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-[13px] text-muted-foreground">
            Prefer a guided tour?{" "}
            <Link href="/walkthrough?from=signup_page" className="text-primary hover:underline">Book a 10-minute Radar walkthrough</Link>
            {" "}· <Link href="/how-it-works" className="text-primary hover:underline">How it works</Link>
          </p>
        </div>

      <div className="order-1 w-full md:order-2">
        {/* Logo */}
        <div className="mb-8 text-center">
          <Link href="/" className="inline-flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center bg-primary text-[13px] font-bold text-primary-foreground">
              AR
            </div>
            <span className="font-serif text-sm font-semibold text-foreground">AI Radar</span>
          </Link>
        </div>

        <div className="data-card-compact bg-card p-6">
          <h1 className="mb-1 font-serif text-lg font-semibold text-foreground">Create a free {FREE_TIER_LABEL} account</h1>
          <p className="mb-6 text-sm text-muted-foreground">
            Explorer and Professional plans are separate; choose one only when you&apos;re ready.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="metric-label" htmlFor="fullName">
                Full name
              </label>
              <Input
                id="fullName"
                type="text"
                placeholder="Jane Smith"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                autoComplete="name"
              />
            </div>

            <div className="space-y-1.5">
              <label className="metric-label" htmlFor="email">
                Email
              </label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>

            <div className="space-y-1.5">
              <label className="metric-label" htmlFor="password">
                Password
              </label>
              <Input
                id="password"
                type="password"
                placeholder="Min. 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
              />
            </div>

            {error && (
              <p className="border-l-2 border-l-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Creating account…" : "Create free account"}
            </Button>
          </form>

          <div className="mt-4">
            <GoogleSignInButton defaultNext="/start" label="Sign up with Google" onStart={() => Events.signupStarted("google")} />
          </div>
        </div>

        <p className="mt-4 text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/auth/login" className="text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </div>
      </div>
    </div>
  )
}
