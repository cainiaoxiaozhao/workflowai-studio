import { useEffect, type ReactNode } from 'react';

export type LegalDocKey = 'terms' | 'privacy' | 'refund';

export function stripMarkdown(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '')
    )
    .replace(/^(---+|\*\*\*+|___+)\s*$/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*•]\s+/gm, '• ')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*([^*\s][^*]*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*.+?\*\*|\*[^*\s][^*]*?\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 3) {
      return (
        <em key={idx} className="italic text-slate-600">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 3) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-indigo-700"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export function MarkdownOutput({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <pre
          key={`code-${i}`}
          className="my-3 overflow-x-auto rounded-xl bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    if (/^(---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-4 border-slate-200/80" />);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h5 key={`h3-${i}`} className="mt-4 mb-1.5 text-sm font-bold text-slate-800">
          {renderInline(trimmed.slice(4))}
        </h5>
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h4
          key={`h2-${i}`}
          className="mt-5 mb-2 text-xs font-bold uppercase tracking-wider text-indigo-700"
        >
          {renderInline(trimmed.slice(3))}
        </h4>
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('# ')) {
      blocks.push(
        <h3
          key={`h1-${i}`}
          className="mb-3 text-lg font-extrabold tracking-tight text-slate-900"
        >
          {renderInline(trimmed.slice(2))}
        </h3>
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const paragraphs = quoteLines
        .join('\n')
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);

      blocks.push(
        <blockquote
          key={`quote-${i}`}
          className="my-3 space-y-2 rounded-xl border-l-4 border-indigo-500 bg-indigo-50/50 px-4 py-3 text-sm leading-relaxed text-slate-700"
        >
          {paragraphs.map((p, idx) => (
            <p key={idx}>{renderInline(p)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^[-*•]\s+/.test(cur)) {
          items.push(cur.replace(/^[-*•]\s+/, ''));
          i += 1;
        } else if (
          cur === '' &&
          i + 1 < lines.length &&
          /^[-*•]\s+/.test(lines[i + 1].trim())
        ) {
          i += 1;
        } else {
          break;
        }
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2.5 space-y-2.5">
          {items.map((item, idx) => (
            <li
              key={idx}
              className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700"
            >
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
              <div>{renderInline(item)}</div>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^\d+\.\s+/.test(cur)) {
          items.push(cur.replace(/^\d+\.\s+/, ''));
          i += 1;
        } else if (
          cur === '' &&
          i + 1 < lines.length &&
          /^\d+\.\s+/.test(lines[i + 1].trim())
        ) {
          i += 1;
        } else {
          break;
        }
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          className="my-2.5 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-700"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-2 text-sm leading-relaxed text-slate-700">
        {renderInline(trimmed)}
      </p>
    );
    i += 1;
  }

  return <div>{blocks}</div>;
}

interface LegalSection {
  heading: string;
  body: string;
}

const LEGAL_CONTENT: Record<
  LegalDocKey,
  { title: string; updated: string; sections: LegalSection[] }
> = {
  terms: {
    title: 'Terms of Service',
    updated: 'Last Updated: November 2026',
    sections: [
      {
        heading: '1. Overview & Service Scope',
        body: 'WorkflowAI ("Service") provides cloud-hosted AI listing optimization, copywriting, and studio visual prompt automation for e-commerce sellers and digital operators. By accessing or using the Service, you agree to be bound by these Terms.',
      },
      {
        heading: '2. Credits, Subscriptions & Billing',
        body: 'Standard AI tasks consume 10 credits per execution. Paid plans (Starter, Pro, Business) are billed in advance on a monthly or annual cycle via our authorized Merchant of Record, which handles global tax compliance and invoicing. Monthly subscription credits refresh each billing period, while optional top-up credit packs do not expire.',
      },
      {
        heading: '3. Commercial License & AI Output',
        body: 'You retain full commercial usage rights to all product titles, bullet points, and visual prompts generated under your account. Because outputs are generated probabilistically by large language models, you remain responsible for reviewing final listings for marketplace compliance and factual accuracy.',
      },
      {
        heading: '4. Acceptable Use',
        body: 'You may not use automated scripts to abuse free trial quotas, reverse-engineer backend endpoints, share account credentials across unauthorized organizations, or submit unlawful, infringing, or deceptive product content.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    updated: 'Last Updated: November 2026',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'We collect only the minimum data necessary to operate the Service: your account identifier or email address, cloud credit ledger balances, and task inputs/outputs stored in your workspace history. Payment card details are processed directly by our PCI-DSS Level 1 compliant Merchant of Record and are never stored on our servers.',
      },
      {
        heading: '2. How We Process & Protect Data',
        body: 'Application state and encrypted API secrets are hosted on Cloudflare global edge infrastructure and D1 SQL storage. Submitted product prompts are transmitted over TLS strictly for real-time AI inference and are never sold to third parties or used to train public foundation models.',
      },
      {
        heading: '3. Cookies & Local Storage',
        body: 'We use lightweight browser local storage strictly to maintain session continuity, remember trial quota identifiers, and prevent duplicate task submissions. We do not run third-party behavioral ad trackers.',
      },
      {
        heading: '4. Your Data Rights',
        body: 'You may request an export or permanent deletion of your account record and stored generation logs at any time by contacting support@workflowai.app.',
      },
    ],
  },
  refund: {
    title: 'Refund & Cancellation Policy',
    updated: 'Last Updated: November 2026',
    sections: [
      {
        heading: '1. 1-Click Anytime Cancellation',
        body: 'You can cancel your monthly or yearly subscription at any time in one click via your billing portal or by emailing support. Upon cancellation, no future recurring charges will occur, and your remaining plan credits stay active until the end of the current billing period.',
      },
      {
        heading: '2. 7-Day Fair Refund Guarantee',
        body: 'If you are unsatisfied with your initial subscription purchase, you may request a 100% full refund within 7 calendar days of billing, provided fewer than 20% of your plan credits (or no more than 5 tasks) have been consumed during that cycle.',
      },
      {
        heading: '3. Automatic Credit Protection on Errors',
        body: 'If an upstream AI model timeout or network error prevents a task from completing, our cloud ledger automatically refunds the 10 deducted credits back to your balance immediately.',
      },
      {
        heading: '4. How to Request a Refund',
        body: 'Send your order receipt number or registered email address to support@workflowai.app. Approved refunds are issued via our Merchant of Record back to your original payment method within 3–5 business days.',
      },
    ],
  },
};

export function LegalModal({
  docKey,
  onClose,
}: {
  docKey: LegalDocKey | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!docKey) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [docKey, onClose]);

  if (!docKey) return null;
  const doc = LEGAL_CONTENT[docKey];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h3 id="legal-modal-title" className="text-lg font-bold text-slate-900">
              {doc.title}
            </h3>
            <p className="text-xs text-slate-500">{doc.updated}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-slate-600">
          {doc.sections.map((sec) => (
            <div key={sec.heading}>
              <h4 className="font-semibold text-slate-900">{sec.heading}</h4>
              <p className="mt-1">{sec.body}</p>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-6 py-3.5">
          <span className="text-xs text-slate-500">
            Questions? Contact support@workflowai.app
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
