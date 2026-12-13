import Link from "next/link"
import { AppNav } from "@/components/app-nav"
import { SiteFooter } from "@/components/site-footer"
import { createClient } from "@/lib/supabase/server"
import { hasActiveAccess } from "@/lib/subscription"
import { PricingCards } from "./pricing-cards"

export const dynamic = "force-dynamic"

export default async function PricingPage() {
  // Signed-in users without an active plan (e.g. just signed up) get a note
  // confirming their account exists and that a plan unlocks the database.
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  let showWelcome = false
  let firstName = ""
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, subscription_status, trial_ends_at, is_admin")
      .eq("id", user.id)
      .maybeSingle()
    showWelcome = !hasActiveAccess(profile)
    firstName = (profile?.full_name ?? "").trim().split(/\s+/)[0]
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Nav */}
      <AppNav activePage="pricing" />

      <div className="page-container py-16 pb-24">
        {showWelcome && (
          <div
            role="status"
            className="mx-auto mb-10 max-w-[600px] border-l-2 border-l-accent-green bg-card px-6 py-4"
          >
            <p className="font-serif text-[15px] font-semibold text-foreground">
              {firstName ? `Welcome, ${firstName}! ` : "Welcome! "}Your account is ready.
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
              Choose a plan below to unlock the AI Radar database.
            </p>
          </div>
        )}

        {/* Header */}
        <div className="mb-12 text-center">
          <p className="section-kicker mb-3">Pricing</p>
          <h1 className="mb-3 font-serif text-[32px] font-bold tracking-tight text-foreground md:text-[40px]">
            Access the French AI Radar
          </h1>
          <p className="mx-auto max-w-[500px] text-[16px] text-muted-foreground">
            Early-stage AI intelligence across France—before it reaches the market.
          </p>
          <p className="mx-auto mt-3 max-w-[460px] text-[13px] text-muted-foreground/70">
            We're starting with a curated set of high-signal companies and expanding the database weekly.
          </p>
        </div>

        <p className="mx-auto -mt-6 mb-10 max-w-[560px] text-center text-[13px] text-muted-foreground">
          Not sure yet? <Link href="/sample-brief" className="text-primary hover:underline">Read a complete example brief</Link> with a
          free account, or <Link href="/walkthrough?from=pricing" className="text-primary hover:underline">book a 10-minute Radar walkthrough</Link>.
        </p>

        {/* Billing toggle + tier cards (client) */}
        <PricingCards />

        {/* Early Access Pricing note */}
        <div className="mx-auto mt-12 max-w-[600px] border-l-2 border-l-primary bg-card px-7 py-6 text-center">
          <p className="mb-1.5 font-serif text-[13px] font-semibold text-foreground">Early Access Pricing</p>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            We're offering discounted access for early users as we build the most comprehensive
            intelligence layer on the French AI ecosystem. Pricing will increase as the database
            and feature set expand.
          </p>
        </div>

        {/* Trust signals */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-2">
          {[
            "Cancel anytime",
            "No long-term commitment",
            "Secure payments via Stripe",
          ].map((item) => (
            <span key={item} className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <svg className="h-3.5 w-3.5 text-accent-green" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <polyline points="2.5 8 6.5 12 13.5 4" />
              </svg>
              {item}
            </span>
          ))}
        </div>

        {/* FAQ */}
        <div className="mx-auto mt-20 max-w-[640px]">
          <h2 className="mb-6 text-center font-serif text-[20px] font-bold tracking-tight text-foreground">
            Frequently Asked Questions
          </h2>
          <div className="space-y-2">
            {FAQ_ITEMS.map((item) => (
              <details
                key={item.q}
                className="group border-l-2 border-l-border bg-card px-5 py-4"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[14px] font-semibold text-foreground">
                  {item.q}
                  <span className="shrink-0 text-muted-foreground transition-transform duration-300 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </div>

      {/* Footer */}
      <SiteFooter />
    </div>
  )
}

const FAQ_ITEMS = [
  {
    q: "Where does the data come from?",
    a: "Official registers and company filings (BODACC, RCS), patent records, the tech press and news, and our editors' own research into each company and its founders. Automated monitoring proposes signals; an editor reviews every signal and brief before it is published. See How it works for the full process.",
  },
  {
    q: "How often is the database updated?",
    a: "Signals are processed continuously. The editorial team publishes new investor briefs and curated updates weekly. New startups are added as soon as they show meaningful early signals.",
  },
  {
    q: "Can I cancel at any time?",
    a: "Yes. You can cancel your subscription at any time from your account settings. You'll retain access until the end of your current billing period — no proration, no penalties.",
  },
  {
    q: "Is there a free trial?",
    a: "There's no free trial, but you can see the product before paying: a free account opens our example brief in full, a real editor-reviewed Radar file with nothing blurred. You can also book a 10-minute walkthrough with one of the editors at /walkthrough. Explorer at €9/month then lets you browse the database and open 3 profiles a month.",
  },
  {
    q: "How does AI Radar fit with Crunchbase or Dealroom?",
    a: "They are built for breadth: screening companies worldwide and recording rounds once they are announced. AI Radar covers one ecosystem, French AI, in depth and earlier: we pick up companies at incorporation or first public trace, research them, and write a brief on why each one matters, what is still unverified and what to ask on a first call. Many readers use both: a platform to see the market, the Radar to decide whom to call.",
  },
]
