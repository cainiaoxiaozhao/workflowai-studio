import { useState } from 'react';

type BillingCycle = 'monthly' | 'annual';

interface PlanTier {
  id: 'starter' | 'pro' | 'scale';
  name: string;
  badge?: string;
  tagline: string;
  monthlyPrice: number;
  annualMonthlyPrice: number;
  annualTotal: number;
  credits: number;
  studioPacks: number;
  copyTasks: number;
  costPerStudioPack: string;
  highlight?: boolean;
  ctaText: string;
  features: string[];
}

// Configure hosted Merchant-of-Record checkout URLs (e.g., Stripe, Paddle, or Lemon Squeezy)
const CHECKOUT_LINKS: Record<string, string> = {
  starter_monthly: '',
  starter_annual: '',
  pro_monthly: '',
  pro_annual: '',
  scale_monthly: '',
  scale_annual: '',
  topup_1000: '',
};

const PLANS: PlanTier[] = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'For solo sellers launching & testing new product listings.',
    monthlyPrice: 15,
    annualMonthlyPrice: 12,
    annualTotal: 144,
    credits: 1000,
    studioPacks: 50,
    copyTasks: 100,
    costPerStudioPack: '$0.30',
    ctaText: 'Start with Starter',
    features: [
      '1,000 monthly credits (mix Studio & Copy freely)',
      'Up to 50 Studio Photo + SEO Listing packs (20 cr)',
      'Or up to 100 SEO Copy-only tasks (10 cr)',
      'All 4 studio scenes (#FFFFFF White, Lifestyle, Minimal, Dark)',
      'Pixel-locked product preservation & HD watermark-free export',
      'Full royalty-free commercial merchandising rights',
    ],
  },
  {
    id: 'pro',
    name: 'Pro Studio',
    badge: 'Most Popular',
    tagline: 'Built for active Amazon, Shopify & TikTok Shop sellers.',
    monthlyPrice: 32,
    annualMonthlyPrice: 26,
    annualTotal: 312,
    credits: 2900,
    studioPacks: 145,
    copyTasks: 290,
    costPerStudioPack: '$0.22',
    highlight: true,
    ctaText: 'Claim Pro Studio',
    features: [
      '2,900 monthly credits (~$0.22 per Studio Photo pack)',
      'Up to 145 Studio Photo + SEO Listing packs (20 cr)',
      'Or up to 290 SEO Copy-only tasks (10 cr)',
      'Unlock 10× Batch Studio Mode & marketplace CSV export',
      '20% monthly credit rollover to the following billing cycle',
      'Priority cloud rendering queue & auto-refund protection',
    ],
  },
  {
    id: 'scale',
    name: 'Agency / Scale',
    tagline: 'For multi-brand stores, catalog teams, and e-commerce agencies.',
    monthlyPrice: 79,
    annualMonthlyPrice: 64,
    annualTotal: 768,
    credits: 8000,
    studioPacks: 400,
    copyTasks: 800,
    costPerStudioPack: '$0.19',
    ctaText: 'Upgrade to Scale',
    features: [
      '8,000 monthly credits (~$0.19 per Studio Photo pack)',
      'Up to 400 Studio Photo + SEO Listing packs (20 cr)',
      'Or up to 800 SEO Copy-only tasks (10 cr)',
      'High-concurrency 10× Batch Mode & multi-store workflow',
      '50% monthly credit rollover to protect seasonal peaks',
      'Priority support & custom scene prompt tuning',
    ],
  },
];

export default function PricingSection() {
  const [billing, setBilling] = useState<BillingCycle>('monthly');
  const [selectedPlanNotice, setSelectedPlanNotice] = useState<string | null>(null);

  const handleCheckoutClick = (linkKey: string, label: string) => {
    const targetUrl = CHECKOUT_LINKS[linkKey];
    if (targetUrl) {
      window.location.href = targetUrl;
      return;
    }
    setSelectedPlanNotice(label);
  };

  return (
    <section
      id="pricing"
      className="border-t border-slate-200 bg-slate-50/60 py-20 text-slate-900"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
            Transparent Credit Pricing · Cancel Anytime
          </span>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Replace $50 Studio Shoots with Cents-Per-Pack AI
          </h2>
          <p className="mt-3 text-base text-slate-600">
            Every new email account starts with{' '}
            <span className="font-semibold text-slate-900">40 Free Credits</span> (2 full Studio
            Photo packs or 4 Copy tasks). Upgrade anytime as your SKU catalog grows.
          </p>

          {/* Credit-to-Task Conversion Rate Banner */}
          <div className="mt-6 inline-flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs shadow-sm sm:gap-4">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <span className="h-2 w-2 rounded-full bg-indigo-600" />
              📸 Studio Photo + Listing Copy ={' '}
              <strong className="text-indigo-700">20 Credits</strong>
            </span>
            <span className="hidden text-slate-300 sm:inline">|</span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              ✍️ SEO Copywriting Only ={' '}
              <strong className="text-emerald-700">10 Credits</strong>
            </span>
            <span className="hidden text-slate-300 sm:inline">|</span>
            <span className="text-slate-500">
              ⚡ Failed generations auto-refund 100% of credits
            </span>
          </div>

          {/* Monthly / Annual Billing Toggle */}
          <div className="mt-7 flex items-center justify-center">
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
              <button
                type="button"
                onClick={() => setBilling('monthly')}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                  billing === 'monthly'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Monthly Billing
              </button>
              <button
                type="button"
                onClick={() => setBilling('annual')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                  billing === 'annual'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Annual Billing
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    billing === 'annual'
                      ? 'bg-emerald-500 text-white'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  Save ~20%
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Pre-checkout notification banner when external checkout URLs are not yet configured */}
        {selectedPlanNotice && (
          <div className="mx-auto mt-8 flex max-w-3xl flex-col items-start justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-5 py-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-bold text-indigo-950">
                Selected: {selectedPlanNotice}
              </p>
              <p className="mt-0.5 text-xs text-indigo-800">
                Online card checkout is being finalized. Need instant credit activation for your account? Email{' '}
                <a
                  href="mailto:support@workflowai.app"
                  className="font-semibold underline"
                >
                  support@workflowai.app
                </a>{' '}
                with your sign-in email.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPlanNotice(null)}
              className="shrink-0 rounded-lg border border-indigo-300 bg-white px-3 py-1 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Subscription Tier Cards */}
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {PLANS.map((plan) => {
            const displayPrice =
              billing === 'monthly' ? plan.monthlyPrice : plan.annualMonthlyPrice;
            const linkKey = `${plan.id}_${billing}`;
            const planSummary = `${plan.name} (${
              billing === 'monthly'
                ? `$${plan.monthlyPrice}/mo`
                : `$${plan.annualTotal}/yr`
            } · ${plan.credits.toLocaleString()} Credits/mo)`;

            return (
              <div
                key={plan.id}
                className={`relative flex flex-col justify-between rounded-3xl border bg-white p-7 transition ${
                  plan.highlight
                    ? 'border-indigo-600 shadow-lg ring-2 ring-indigo-600'
                    : 'border-slate-200 shadow-sm hover:border-slate-300'
                }`}
              >
                {plan.badge && (
                  <span className="absolute -top-3.5 left-7 rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-sm">
                    {plan.badge}
                  </span>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-extrabold text-slate-900">{plan.name}</h3>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-700">
                      {plan.credits.toLocaleString()} Credits/mo
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">{plan.tagline}</p>

                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="text-4xl font-extrabold tracking-tight text-slate-900">
                      ${displayPrice}
                    </span>
                    <span className="text-xs font-medium text-slate-500">/ month</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {billing === 'annual'
                      ? `Billed $${plan.annualTotal} yearly · Save $${
                          (plan.monthlyPrice - plan.annualMonthlyPrice) * 12
                        }/yr`
                      : `Billed monthly · Est. ${plan.costPerStudioPack} per Studio Photo pack`}
                  </p>

                  {/* Studio Packs vs. Copy-Only Tasks Capacity Breakdown */}
                  <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl border border-slate-100 bg-slate-50 p-3 text-center">
                    <div className="rounded-xl bg-white p-2.5 shadow-2xs">
                      <p className="text-lg font-extrabold text-indigo-600">
                        {plan.studioPacks}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-700">
                        Studio Photo Packs
                      </p>
                      <p className="text-[10px] text-slate-400">20 Credits each</p>
                    </div>
                    <div className="rounded-xl bg-white p-2.5 shadow-2xs">
                      <p className="text-lg font-extrabold text-emerald-600">
                        {plan.copyTasks}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-700">
                        Copy-Only Listings
                      </p>
                      <p className="text-[10px] text-slate-400">10 Credits each</p>
                    </div>
                  </div>

                  <ul className="mt-6 space-y-2.5 text-xs text-slate-600">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <span className="mt-0.5 font-bold text-emerald-600">✓</span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleCheckoutClick(linkKey, planSummary)}
                  className={`mt-7 w-full rounded-xl py-3 text-xs font-bold shadow-sm transition ${
                    plan.highlight
                      ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  {plan.ctaText} →
                </button>
              </div>
            );
          })}
        </div>

        {/* Non-Expiring Pay-As-You-Go Credit Booster Pack (maps to D1 `topup_credits`) */}
        <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:p-7">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                Pay-As-You-Go Top-Up
              </span>
              <h3 className="text-base font-extrabold text-slate-900">
                Need extra seasonal capacity without changing plans?
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Grab a{' '}
              <strong className="text-slate-900">1,000-Credit Booster Pack ($18 one-time)</strong>{' '}
              — good for <strong>50 Studio Photo packs</strong> or{' '}
              <strong>100 Copy-only tasks</strong>. Top-up credits never expire and are only consumed
              after your monthly plan credits reach zero.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              handleCheckoutClick(
                'topup_1000',
                '1,000-Credit Non-Expiring Booster Pack ($18 one-time)'
              )
            }
            className="shrink-0 rounded-xl border border-slate-300 bg-slate-50 px-5 py-2.5 text-xs font-bold text-slate-900 hover:bg-slate-100"
          >
            Buy 1,000 Credits ($18) →
          </button>
        </div>

        {/* Billing, Credit Refund Protection & Commercial Licensing FAQ */}
        <div className="mt-12 grid grid-cols-1 gap-6 border-t border-slate-200 pt-10 text-xs text-slate-600 sm:grid-cols-2">
          <div>
            <h4 className="font-bold text-slate-900">
              How are 10 vs. 20 credits calculated?
            </h4>
            <p className="mt-1 leading-relaxed">
              Generating an SEO listing from text notes alone deducts{' '}
              <strong>10 Credits</strong>. Uploading a raw product photo to render a pixel-locked
              studio background plus vision-inspected copy deducts <strong>20 Credits</strong>. If an
              upstream AI request ever times out, our cloud ledger automatically refunds your exact
              10 or 20 credits instantly.
            </p>
          </div>
          <div>
            <h4 className="font-bold text-slate-900">
              What about commercial rights, cancellations &amp; refunds?
            </h4>
            <p className="mt-1 leading-relaxed">
              You retain full commercial merchandising rights for all generated product shots and
              copy on Amazon, Shopify, eBay, and social ads. Subscriptions can be canceled anytime in
              one click; unused credit packs are covered under our{' '}
              <a href="/refund" className="font-semibold text-indigo-600 hover:underline">
                Refund Policy
              </a>{' '}
              and{' '}
              <a href="/terms" className="font-semibold text-indigo-600 hover:underline">
                Terms of Service
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}