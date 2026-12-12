import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type MouseEvent,
} from 'react';
import PricingSection from './PricingSection';
import BatchStudioPanel, {
  compressImageToDataUrl,
  SCENE_OPTIONS,
  type ScenePresetId,
} from './BatchStudioPanel';
import {
  processStudioCompliance,
  triggerStudioDownload,
  type StudioComplianceReport,
} from './studioCompliance';
import {
  buildInfographicDraft,
  InfographicBuilderPanel,
  type InfographicDraft,
} from './InfographicStudio';
import {
  AmazonComplianceChecker,
  HeroBeforeAfterShowcase,
  useSamplePresets,
  type SamplePresetMeta,
} from './P0ConversionKit';
import {
  LegalModal,
  MarkdownOutput,
  stripMarkdown,
  type LegalDocKey,
} from './ContentWidgets';
import HistoryDrawer from './HistoryDrawer';
import {
  exportAmazonSellerCsv,
  exportShopifyProductCsv,
  fetchCloudHistory,
  uploadStudioAssetToR2,
  type StructuredListingData,
  type StudioHistoryItem,
} from './cloudAssets';

const TOKEN_STORAGE_KEY = 'wf_auth_token';
const EMAIL_STORAGE_KEY = 'wf_auth_email';

type WorkspaceTab = 'single' | 'batch' | 'audit';

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const studioCardRef = useRef<HTMLDivElement | null>(null);

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceTab>(() =>
    window.location.hash === '#audit' ? 'audit' : 'single'
  );

  const samples = useSamplePresets();

  const [taskInput, setTaskInput] = useState('');
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [scenePreset, setScenePreset] = useState<ScenePresetId>('amazon_white');
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [authToken, setAuthToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_STORAGE_KEY)
  );
  const [userEmail, setUserEmail] = useState<string | null>(() =>
    localStorage.getItem(EMAIL_STORAGE_KEY)
  );
  const [userPlan, setUserPlan] = useState<string>('guest');

  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authStep, setAuthStep] = useState<'email' | 'code'>('email');
  const [emailInput, setEmailInput] = useState<string>(
    () => localStorage.getItem(EMAIL_STORAGE_KEY) || ''
  );
  const [codeInput, setCodeInput] = useState<string>('');
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState<number>(0);

  const [creditsBalance, setCreditsBalance] = useState<number>(0);
  const [quotaLoading, setQuotaLoading] = useState<boolean>(true);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isCalibrating, setIsCalibrating] = useState<boolean>(false);

  const [resultOutput, setResultOutput] = useState<string | null>(null);
  const [resultImageUrl, setResultImageUrl] = useState<string | null>(null);
  const [infographicDraft, setInfographicDraft] = useState<InfographicDraft | null>(
    null
  );
  const [complianceReport, setComplianceReport] = useState<StudioComplianceReport | null>(
    null
  );
  const [beforeImageSnapshot, setBeforeImageSnapshot] = useState<string | null>(null);
  const [complianceNotes, setComplianceNotes] = useState<string[]>([]);
  const [edgeColo, setEdgeColo] = useState<string | null>(null);
  const [modelName, setModelName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedMode, setCopiedMode] = useState<'clean' | 'raw' | null>(null);
  const [copiedMainR2, setCopiedMainR2] = useState<boolean>(false);
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocKey | null>(null);

  const [historyDrawerOpen, setHistoryDrawerOpen] = useState<boolean>(false);
  const [historyCount, setHistoryCount] = useState<number | null>(null);
  const [historyRefreshSignal, setHistoryRefreshSignal] = useState<number>(0);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [r2MainImageUrl, setR2MainImageUrl] = useState<string | null>(null);
  const [r2InfographicUrl, setR2InfographicUrl] = useState<string | null>(null);
  const [activeStructured, setActiveStructured] =
    useState<StructuredListingData | null>(null);

  const requiredCredits = uploadedImage ? 20 : 10;
  const isProPlan = userPlan === 'pro' || userPlan === 'scale';

  const switchWorkspaceMode = (mode: WorkspaceTab) => {
    setWorkspaceMode(mode);
    if (mode === 'audit') {
      window.history.replaceState(null, '', '#audit');
    } else if (window.location.hash === '#audit') {
      window.history.replaceState(null, '', window.location.pathname);
    }
  };

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#audit') {
        setWorkspaceMode('audit');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const refreshQuota = useCallback(async () => {
    if (!authToken) {
      setUserEmail(null);
      setUserPlan('guest');
      setCreditsBalance(0);
      setQuotaLoading(false);
      return;
    }
    setQuotaLoading(true);
    try {
      const res = await fetch('/api/quota', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (res.ok && data.ok && data.authenticated) {
        setUserEmail(data.email);
        setUserPlan((data.plan || 'free_trial').toLowerCase());
        setCreditsBalance(data.totalCredits ?? 0);
        localStorage.setItem(EMAIL_STORAGE_KEY, data.email);
      } else {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        localStorage.removeItem(EMAIL_STORAGE_KEY);
        setAuthToken(null);
        setUserEmail(null);
        setUserPlan('guest');
        setCreditsBalance(0);
      }
    } catch {
      // Ignore offline init errors
    } finally {
      setQuotaLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void refreshQuota();
  }, [refreshQuota]);

  useEffect(() => {
    if (!authToken) {
      setHistoryCount(null);
      return;
    }
    let cancelled = false;
    fetchCloudHistory(authToken)
      .then((res) => {
        if (!cancelled && res.ok) {
          setHistoryCount(res.items.length);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authToken]);

  const openSignInModal = () => {
    setAuthError(null);
    setAuthStep('email');
    setCodeInput('');
    setAuthModalOpen(true);
  };

  const handleSignOut = () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(EMAIL_STORAGE_KEY);
    setAuthToken(null);
    setUserEmail(null);
    setUserPlan('guest');
    setCreditsBalance(0);
    setHistoryCount(null);
  };

  const handleSendCode = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (cooldown > 0 || authLoading) return;

    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail) {
      setAuthError('Please enter your email address.');
      return;
    }

    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthError(data.error || 'Failed to send verification code.');
        return;
      }
      setEmailInput(cleanEmail);
      setAuthStep('code');
      setCodeInput('');
      setCooldown(60);
    } catch {
      setAuthError('Network error while sending verification code.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyCode = async (e: FormEvent) => {
    e.preventDefault();
    if (authLoading) return;

    const cleanCode = codeInput.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setAuthError('Please enter the 6-digit numeric code from your email.');
      return;
    }

    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailInput.trim().toLowerCase(),
          code: cleanCode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthError(data.error || 'Verification failed.');
        return;
      }

      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      localStorage.setItem(EMAIL_STORAGE_KEY, data.email);
      setAuthToken(data.token);
      setUserEmail(data.email);
      setUserPlan((data.plan || 'free_trial').toLowerCase());
      setCreditsBalance(data.totalCredits ?? 0);
      setQuotaLoading(false);
      setAuthModalOpen(false);
      setErrorMsg(null);
    } catch {
      setAuthError('Network error while verifying code.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRootClick = (e: MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement).closest('a');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    if (href === '/terms' || href === '/privacy' || href === '/refund') {
      e.preventDefault();
      setActiveLegalDoc(href.slice(1) as LegalDocKey);
    }
  };

  const scrollToPricing = () => {
    document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleLoadSampleToStudio = (sample: SamplePresetMeta) => {
    switchWorkspaceMode('single');
    setUploadedImage(sample.beforeUrl);
    setUploadedFileName(`sample-${sample.id}-raw.jpg`);
    setScenePreset(sample.recommendedScene);
    setTaskInput(sample.defaultSpecs);
    setErrorMsg(null);
    studioCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Zero-Credit Instant Preview of #1 Main Shot + #2 Live Infographic Studio + 5-Bullet Copy
  const handleRunInstantZeroCreditDemo = async (sample: SamplePresetMeta) => {
    switchWorkspaceMode('single');
    setErrorMsg(null);
    setActiveHistoryId(null);
    setR2MainImageUrl(null);
    setR2InfographicUrl(null);
    setBeforeImageSnapshot(sample.beforeUrl);
    setScenePreset('amazon_white');
    setIsCalibrating(true);

    const demoStructured: StructuredListingData = {
      title: sample.title,
      mobileTitle: sample.name.split('(')[0].trim(),
      bullets: sample.bullets,
      searchKeywords: sample.keywords,
    };

    const demoMarkdown = [
      '## 1. [Optimized Title]',
      sample.title,
      `Mobile Ad: ${sample.name.split('(')[0].trim()}`,
      '## 2. [Key Bullet Points]',
      ...sample.bullets.map((b) => `- ${b}`),
      '## 3. [Backend Search Keywords]',
      sample.keywords,
    ].join('\n');

    try {
      const report = await processStudioCompliance(sample.afterWhiteUrl, 'amazon_white');
      setResultImageUrl(report.objectUrl);
      setComplianceReport(report);
    } catch {
      setResultImageUrl(sample.afterWhiteUrl);
      setComplianceReport(null);
    } finally {
      setIsCalibrating(false);
    }

    setActiveStructured(demoStructured);
    setInfographicDraft(
      buildInfographicDraft(demoStructured, demoMarkdown, sample.defaultSpecs)
    );
    setResultOutput(demoMarkdown);
    setComplianceNotes([]);
    setModelName('WorkflowAI PixelLock v3 (Interactive Demo)');
    setEdgeColo('LOCAL-ZERO-CREDIT');
  };

  const handleReopenFromHistory = (item: StudioHistoryItem) => {
    setHistoryDrawerOpen(false);
    switchWorkspaceMode('single');
    setErrorMsg(null);
    setActiveHistoryId(item.id);
    setScenePreset(item.scenePreset);
    setTaskInput(item.taskInput);
    setBeforeImageSnapshot(null);
    setComplianceReport(null);
    setResultImageUrl(item.mainImageUrl);
    setR2MainImageUrl(item.isPermanentMain ? item.mainImageUrl : null);
    setR2InfographicUrl(
      item.isPermanentInfographic ? item.infographicImageUrl : null
    );
    setActiveStructured(item.structured);
    setResultOutput(item.output);
    setComplianceNotes([]);
    setModelName('Cloud Archive (30-Day R2)');
    setEdgeColo('CLOUDFLARE-R2');
    if (item.mainImageUrl) {
      setInfographicDraft(
        buildInfographicDraft(item.structured, item.output, item.taskInput)
      );
    } else {
      setInfographicDraft(null);
    }
    studioCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleFixFromAudit = (imageDataUrl: string, auditedName: string) => {
    switchWorkspaceMode('single');
    setUploadedImage(imageDataUrl);
    setUploadedFileName(auditedName);
    setScenePreset('amazon_white');
    setErrorMsg(null);
    studioCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const processSelectedFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select an image file (JPG, PNG, or WebP).');
      return;
    }
    setErrorMsg(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      setUploadedImage(compressed);
      setUploadedFileName(file.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process image.');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    void processSelectedFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    void processSelectedFile(e.dataTransfer.files?.[0]);
  };

  const handleCopy = async (mode: 'clean' | 'raw') => {
    if (!resultOutput) return;
    const textToCopy = mode === 'clean' ? stripMarkdown(resultOutput) : resultOutput;
    try {
      await navigator.clipboard.writeText(textToCopy);
    } catch {
      const temp = document.createElement('textarea');
      temp.value = textToCopy;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      document.body.removeChild(temp);
    }
    setCopiedMode(mode);
    setTimeout(() => setCopiedMode(null), 2000);
  };

  const handleDownloadDualPack = async (shot2BlobUrl: string) => {
    if (resultImageUrl) {
      triggerStudioDownload(
        resultImageUrl,
        `workflowai-01-main-${scenePreset}-2000x2000`
      );
      await new Promise((r) => window.setTimeout(r, 380));
    }
    triggerStudioDownload(shot2BlobUrl, 'workflowai-02-infographic-2000x2000');
  };

  const handleRunTask = async () => {
    if (!authToken || !userEmail) {
      openSignInModal();
      return;
    }

    if (creditsBalance < requiredCredits) {
      scrollToPricing();
      return;
    }

    setIsRunning(true);
    setErrorMsg(null);
    setCopiedMode(null);
    setActiveHistoryId(null);
    setR2MainImageUrl(null);
    setR2InfographicUrl(null);
    const snapshotUsed = uploadedImage;
    const activePreset = scenePreset;

    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          input: taskInput,
          imageBase64: uploadedImage || undefined,
          scenePreset: activePreset,
        }),
      });

      const data = await res.json();
      if (res.status === 401 || data.code === 'AUTH_REQUIRED') {
        handleSignOut();
        openSignInModal();
        setAuthError('Session expired. Please verify your email again.');
        return;
      }

      if (!res.ok || !data.ok) {
        if (data.code === 'INSUFFICIENT_CREDITS' && typeof data.totalCredits === 'number') {
          setCreditsBalance(data.totalCredits);
        }
        setErrorMsg(data.error || 'Request failed');
        return;
      }

      const newHistoryId = typeof data.historyId === 'string' ? data.historyId : null;
      setActiveHistoryId(newHistoryId);
      setActiveStructured(data.structured || null);
      setResultOutput(data.output);
      setBeforeImageSnapshot(data.imageUrl ? snapshotUsed : null);
      setComplianceNotes(Array.isArray(data.complianceNotes) ? data.complianceNotes : []);
      setEdgeColo(data.edgeNode);
      setModelName(data.modelProvider);
      setCreditsBalance(data.totalCredits ?? 0);
      setHistoryCount((c) => (c ?? 0) + 1);
      setHistoryRefreshSignal((s) => s + 1);

      if (data.imageUrl) {
        setIsCalibrating(true);
        let calibratedReport: StudioComplianceReport | null = null;
        try {
          calibratedReport = await processStudioCompliance(data.imageUrl, activePreset);
          setResultImageUrl(calibratedReport.objectUrl);
          setComplianceReport(calibratedReport);
        } catch {
          setResultImageUrl(data.imageUrl);
          setComplianceReport(null);
        } finally {
          setIsCalibrating(false);
        }

        if (newHistoryId) {
          const uploadSource = calibratedReport ? calibratedReport.blob : data.imageUrl;
          const specStr = calibratedReport ? calibratedReport.specLabel : '';
          void uploadStudioAssetToR2({
            authToken,
            historyId: newHistoryId,
            slot: 'main',
            source: uploadSource,
            spec: specStr,
          }).then((uploadedUrl) => {
            if (uploadedUrl) {
              setR2MainImageUrl(uploadedUrl);
              setHistoryRefreshSignal((s) => s + 1);
            }
          });
        }

        // P1: Build Shot #2 Feature Callout Infographic Draft from extracted bullets
        setInfographicDraft(
          buildInfographicDraft(data.structured, data.output, taskInput)
        );
      } else {
        setResultImageUrl(null);
        setComplianceReport(null);
        setInfographicDraft(null);
      }
    } catch {
      setErrorMsg('Failed to connect to Cloudflare Worker backend.');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div onClick={handleRootClick} className="min-h-screen bg-white text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
              W
            </div>
            <span className="text-lg font-extrabold tracking-tight">WorkflowAI</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                switchWorkspaceMode('audit');
                studioCardRef.current?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="hidden rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 md:inline-block"
            >
              🛡 Free Image Audit
            </button>

            <button
              type="button"
              onClick={() => setHistoryDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700"
            >
              <span>🕘 History</span>
              {userEmail && historyCount !== null && historyCount > 0 && (
                <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-700">
                  {historyCount}
                </span>
              )}
            </button>

            {userEmail ? (
              <>
                <span className="hidden max-w-[180px] truncate rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 sm:inline-block">
                  {userEmail}
                </span>
                {isProPlan && (
                  <span className="rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    {userPlan}
                  </span>
                )}
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    creditsBalance >= 20
                      ? 'bg-emerald-50 text-emerald-700'
                      : creditsBalance >= 10
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {quotaLoading ? 'Syncing...' : `${creditsBalance} Credits`}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={openSignInModal}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Sign In · 40 Free Credits
              </button>
            )}
            {!isProPlan && (
              <button
                type="button"
                onClick={scrollToPricing}
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Upgrade Pro
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
            ✨ New: 1 Upload → #1 Pure White Main + #2 Feature Infographic + SEO Copy
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Turn Raw Product Photos into Complete Listing Packs
          </h1>
          <p className="mt-3 text-base text-slate-600 sm:text-lg">
            One click delivers a 2000×2000px #FFFFFF main shot, an editable #2 feature callout infographic (0 extra credits), and 5-bullet Amazon copy.
          </p>
        </div>

        <div
          ref={studioCardRef}
          className="mt-9 rounded-3xl border border-slate-200 bg-slate-50/70 p-6 shadow-sm sm:p-8"
        >
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => switchWorkspaceMode('single')}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  workspaceMode === 'single'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ✨ Single SKU (2-Shot Pack)
              </button>
              <button
                type="button"
                onClick={() => switchWorkspaceMode('batch')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  workspaceMode === 'batch'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                {isProPlan ? '⚡' : '🔒'} 10× Batch &amp; CSV
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                    workspaceMode === 'batch'
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  Pro
                </span>
              </button>
              <button
                type="button"
                onClick={() => switchWorkspaceMode('audit')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  workspaceMode === 'audit'
                    ? 'bg-emerald-600 text-white'
                    : 'text-emerald-800 hover:bg-emerald-50'
                }`}
              >
                🛡 Free Image Audit
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                    workspaceMode === 'audit'
                      ? 'bg-white/20 text-white'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  0 Cr
                </span>
              </button>
            </div>

            <span className="text-xs text-slate-500">
              ✓ #1 Pure #FFFFFF · ✓ #2 Infographic · ✓ 2000×2000px
            </span>
          </div>

          {workspaceMode === 'audit' ? (
            <AmazonComplianceChecker onFixInStudio={handleFixFromAudit} />
          ) : workspaceMode === 'batch' ? (
            <BatchStudioPanel
              authToken={authToken}
              userEmail={userEmail}
              userPlan={userPlan}
              creditsBalance={creditsBalance}
              onRequireSignIn={openSignInModal}
              onScrollToPricing={scrollToPricing}
              onCreditsChange={setCreditsBalance}
              onRefreshQuota={refreshQuota}
              onBatchCompleted={() => {
                setHistoryRefreshSignal((s) => s + 1);
                if (authToken) {
                  void fetchCloudHistory(authToken).then((r) => {
                    if (r.ok) setHistoryCount(r.items.length);
                  });
                }
              }}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-semibold text-slate-800">
                  1. Upload Raw Product Photo{' '}
                  <span className="font-normal text-slate-500">
                    (20 Credits = #1 Main Shot + #2 Feature Infographic + 5-Bullet Copy)
                  </span>
                </label>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />

              {!uploadedImage ? (
                <>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
                      isDragging
                        ? 'border-indigo-600 bg-indigo-50/60'
                        : 'border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-50 text-lg text-indigo-600">
                      📸
                    </div>
                    <p className="mt-2.5 text-sm font-semibold text-slate-800">
                      Click to upload or drag &amp; drop your raw product photo
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      JPG, PNG or WebP · Tip: Peel off sample barcode stickers before shooting for cleanest studio results
                    </p>
                  </div>

                  {samples.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-500">
                          1-click raw sample:
                        </span>
                        {samples.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleLoadSampleToStudio(s)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700"
                          >
                            {s.shortPill}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleRunInstantZeroCreditDemo(samples[0])}
                        className="rounded-lg bg-indigo-50 px-3 py-1 font-bold text-indigo-700 ring-1 ring-inset ring-indigo-600/20 hover:bg-indigo-100"
                      >
                        🎨 Preview #2 Infographic Designer (0 Cr) →
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="mt-3 rounded-2xl border border-indigo-200 bg-white p-4">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3.5">
                      <img
                        src={uploadedImage}
                        alt="Uploaded product preview"
                        className="h-20 w-20 rounded-xl border border-slate-200 object-cover"
                      />
                      <div>
                        <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          ✓ Dual-Shot Pack Active (#1 Main + #2 Infographic)
                        </span>
                        <p className="mt-1 max-w-xs truncate text-xs text-slate-600">
                          {uploadedFileName || 'raw-product.jpg'}
                        </p>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="mt-1 text-xs font-semibold text-indigo-600 hover:underline"
                        >
                          Replace photo
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setUploadedImage(null);
                        setUploadedFileName('');
                      }}
                      className="self-start rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 sm:self-center"
                    >
                      Remove Photo (Switch to 10 Credits)
                    </button>
                  </div>

                  <div className="mt-4 border-t border-slate-100 pt-3.5">
                    <p className="text-xs font-semibold text-slate-700">
                      Choose Shot #1 Studio Scene Style (Shot #2 Infographic auto-adapts):
                    </p>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {SCENE_OPTIONS.map((opt) => {
                        const active = scenePreset === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setScenePreset(opt.id)}
                            className={`flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition ${
                              active
                                ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <span className="text-xs font-bold text-slate-900">
                              {opt.label}
                            </span>
                            <span className="mt-0.5 text-[11px] text-slate-500">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-5">
                <label className="text-sm font-semibold text-slate-800">
                  2. Product Name / Key Specs{' '}
                  <span className="font-normal text-slate-500">
                    {uploadedImage
                      ? '(Optional — leave blank to auto-detect from photo)'
                      : '(Required if no photo · 10 Credits)'}
                  </span>
                </label>
                <textarea
                  rows={2}
                  value={taskInput}
                  onChange={(e) => setTaskInput(e.target.value)}
                  placeholder="Leave blank to auto-detect from photo, or add specific specs (e.g. 500ml BPA-Free Insulated Tumbler)..."
                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900 shadow-inner focus:border-indigo-600 focus:outline-none"
                />
              </div>

              {errorMsg && (
                <p className="mt-3 text-xs font-medium text-rose-600">{errorMsg}</p>
              )}

              {userEmail &&
                !quotaLoading &&
                creditsBalance > 0 &&
                creditsBalance < requiredCredits && (
                  <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-sm font-bold text-amber-950">
                        2-Shot Studio Pack + Copy requires 20 Credits ({creditsBalance} Credits remaining)
                      </p>
                      <p className="mt-0.5 text-xs text-amber-800">
                        Remove the photo above to run a Copy-Only task (10 Credits), or upgrade to Pro for 2,900 monthly credits.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={scrollToPricing}
                      className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500"
                    >
                      Upgrade Pro ($32/mo) →
                    </button>
                  </div>
                )}

              {userEmail && creditsBalance === 0 && !quotaLoading && (
                <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-bold text-indigo-950">
                      All free trial credits used — ready to scale your store visuals?
                    </p>
                    <p className="mt-0.5 text-xs text-indigo-800">
                      Upgrade to Pro for 2,900 credits/mo, 10× Dual-Shot Batch + CSV export, and full commercial license.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={scrollToPricing}
                    className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500"
                  >
                    Claim Pro ($32/mo) →
                  </button>
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs text-slate-500">
                  {!userEmail
                    ? '🎁 Sign in with email to unlock 40 Free Credits (2 Full Dual-Shot Packs)'
                    : uploadedImage
                    ? 'Mode: #1 Main + #2 Infographic + 5-Bullet Listing (20 Credits · ~12–18s)'
                    : 'Mode: 5-Bullet Listing Copy Only (10 Credits · Upload photo above for Dual-Shot Pack)'}
                </span>
                <button
                  type="button"
                  disabled={isRunning || isCalibrating || (Boolean(userEmail) && quotaLoading)}
                  onClick={() => void handleRunTask()}
                  className="rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
                >
                  {isCalibrating
                    ? 'Calibrating 2000px Main & Infographic...'
                    : isRunning
                    ? uploadedImage
                      ? 'Rendering 2-Shot Pack & Listing (~15s)...'
                      : 'Generating Listing Copy...'
                    : !userEmail
                    ? 'Sign In to Generate (40 Free Credits) →'
                    : creditsBalance >= requiredCredits
                    ? uploadedImage
                      ? 'Generate 2-Shot Pack + Listing (20 Credits) →'
                      : 'Run Copy Task (10 Credits) →'
                    : 'Unlock More Credits Below ↓'}
                </button>
              </div>

              {/* Shot #1: 2000x2000px Marketplace-Calibrated Main Image Card */}
              {resultImageUrl && (
                <div className="mt-6 rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                          Shot #1 · Main Image
                        </span>
                        <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                          Commercial Studio Render
                        </span>
                        {complianceReport && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                            ✓ {complianceReport.specLabel}
                          </span>
                        )}
                        {r2MainImageUrl && (
                          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
                            ☁ R2 Archived (30d)
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {complianceReport?.pureWhiteVerified
                          ? 'Amazon Main Listing Verified: Perimeter pixels locked to pure RGB(255,255,255) with Zoom-ready 2000×2000px resolution.'
                          : 'Marketplace Zoom Verified: Exported at 2000×2000px 1:1 square high-definition JPEG.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {r2MainImageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard
                              .writeText(r2MainImageUrl)
                              .then(() => {
                                setCopiedMainR2(true);
                                window.setTimeout(() => setCopiedMainR2(false), 1800);
                              })
                              .catch(() => {});
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {copiedMainR2 ? '✓ Copied #1 URL' : '🔗 Copy #1 URL'}
                        </button>
                      )}
                      {complianceReport ||
                      resultImageUrl.startsWith('blob:') ||
                      resultImageUrl.startsWith('data:') ||
                      resultImageUrl.includes('/cdn/studio/') ? (
                        <button
                          type="button"
                          onClick={() =>
                            triggerStudioDownload(
                              resultImageUrl,
                              `workflowai-01-main-${scenePreset}-2000x2000`
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                        >
                          ⬇ Download #1 Main (2000×2000)
                        </button>
                      ) : (
                        <a
                          href={`/api/download-image?url=${encodeURIComponent(resultImageUrl)}`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                        >
                          ⬇ Download #1 Main Image
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {beforeImageSnapshot && (
                      <div className="flex flex-col">
                        <span className="mb-1.5 text-xs font-semibold text-slate-500">
                          BEFORE (Raw Phone Upload)
                        </span>
                        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                          <img
                            src={beforeImageSnapshot}
                            alt="Original uploaded product"
                            className="aspect-square w-full object-contain"
                          />
                        </div>
                      </div>
                    )}
                    <div className={beforeImageSnapshot ? 'flex flex-col' : 'sm:col-span-2'}>
                      <span className="mb-1.5 text-xs font-semibold text-emerald-700">
                        AFTER · Shot #1 ({complianceReport ? '2000×2000px Calibrated' : 'Studio Shot'})
                      </span>
                      <div className="overflow-hidden rounded-xl border border-emerald-300 bg-white">
                        <img
                          src={resultImageUrl}
                          alt="AI generated studio commercial product shot"
                          className="aspect-square w-full object-contain"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Shot #2: Zero-API-Cost 2000x2000px Feature Callout Infographic Synthesizer */}
              {resultImageUrl && infographicDraft && (
                <InfographicBuilderPanel
                  baseShotUrl={resultImageUrl}
                  initialDraft={infographicDraft}
                  authToken={authToken}
                  historyId={activeHistoryId}
                  initialCloudUrl={r2InfographicUrl}
                  onCloudUrlSynced={(syncedUrl) => {
                    setR2InfographicUrl(syncedUrl);
                    setHistoryRefreshSignal((s) => s + 1);
                  }}
                  onDownloadBothPack={(shot2Url) =>
                    void handleDownloadDualPack(shot2Url)
                  }
                />
              )}

              {resultOutput && (
                <div className="mt-6 rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                        Live AI Listing Copy
                      </span>
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                        ✓ Amazon Policy Checked
                        {complianceNotes.length > 0
                          ? ` (${complianceNotes.length} term sanitized)`
                          : ''}
                      </span>
                      {modelName && (
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs text-indigo-700">
                          {modelName}
                        </span>
                      )}
                      {edgeColo && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                          Edge: {edgeColo}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {activeHistoryId && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              exportAmazonSellerCsv(
                                [
                                  {
                                    sku: 'SKU-001',
                                    notes: taskInput,
                                    structured: activeStructured,
                                    mainImageUrl: r2MainImageUrl,
                                    otherImageUrl1: r2InfographicUrl,
                                    complianceSpec: complianceReport?.specLabel,
                                    scenePreset,
                                  },
                                ],
                                'workflowai-single-amazon'
                              )
                            }
                            className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                          >
                            📊 Amazon CSV
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportShopifyProductCsv(
                                [
                                  {
                                    sku: 'SKU-001',
                                    notes: taskInput,
                                    structured: activeStructured,
                                    mainImageUrl: r2MainImageUrl,
                                    otherImageUrl1: r2InfographicUrl,
                                    complianceSpec: complianceReport?.specLabel,
                                    scenePreset,
                                  },
                                ],
                                'workflowai-single-shopify'
                              )
                            }
                            className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                          >
                            🛍 Shopify CSV
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopy('clean')}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          copiedMode === 'clean'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-indigo-600 text-white hover:bg-indigo-500'
                        }`}
                      >
                        {copiedMode === 'clean' ? '✓ Copied Clean Text' : 'Copy Clean Text'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy('raw')}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        {copiedMode === 'raw' ? '✓ Copied MD' : 'Copy Markdown'}
                      </button>
                    </div>
                  </div>

                  <div className="mt-4">
                    <MarkdownOutput content={resultOutput} />
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <HeroBeforeAfterShowcase
          samples={samples}
          onLoadSampleToStudio={handleLoadSampleToStudio}
          onOpenAuditTab={() => {
            switchWorkspaceMode('audit');
            studioCardRef.current?.scrollIntoView({ behavior: 'smooth' });
          }}
        />
      </main>

      <PricingSection />

      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} WorkflowAI. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveLegalDoc('terms')}
              className="hover:text-slate-800 hover:underline"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => setActiveLegalDoc('privacy')}
              className="hover:text-slate-800 hover:underline"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setActiveLegalDoc('refund')}
              className="hover:text-slate-800 hover:underline"
            >
              Refund Policy
            </button>
            <a
              href="mailto:support@workflowai.app"
              className="hover:text-slate-800 hover:underline"
            >
              support@workflowai.app
            </a>
          </div>
        </div>
      </footer>

      {authModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-7">
            <div className="flex items-start justify-between">
              <div>
                <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                  Passwordless Email Auth
                </span>
                <h2 className="mt-2 text-xl font-extrabold text-slate-900">
                  {authStep === 'email' ? 'Sign in to WorkflowAI' : 'Enter 6-Digit Code'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {authStep === 'email'
                    ? 'New accounts automatically unlock 40 Free Credits (2 Full Dual-Shot Packs).'
                    : `We sent a one-time code to ${emailInput}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {authStep === 'email' ? (
              <form onSubmit={handleSendCode} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Work or Personal Email
                  </label>
                  <input
                    type="email"
                    required
                    autoFocus
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="you@company.com"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                {authError && (
                  <p className="text-xs font-medium text-rose-600">{authError}</p>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {authLoading ? 'Sending Verification Code...' : 'Send 6-Digit Code →'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyCode} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    6-Digit Verification Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    autoFocus
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center font-mono text-xl font-bold tracking-[0.4em] text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                {authError && (
                  <p className="text-xs font-medium text-rose-600">{authError}</p>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {authLoading ? 'Verifying...' : 'Verify & Unlock Studio →'}
                </button>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthStep('email');
                      setAuthError(null);
                    }}
                    className="font-medium text-slate-500 hover:text-slate-800"
                  >
                    ← Change email
                  </button>
                  <button
                    type="button"
                    disabled={cooldown > 0 || authLoading}
                    onClick={() => void handleSendCode()}
                    className="font-semibold text-indigo-600 hover:underline disabled:text-slate-400 disabled:no-underline"
                  >
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <HistoryDrawer
        open={historyDrawerOpen}
        authToken={authToken}
        userEmail={userEmail}
        onClose={() => setHistoryDrawerOpen(false)}
        onRequireSignIn={openSignInModal}
        onAuthExpired={() => {
          setHistoryDrawerOpen(false);
          handleSignOut();
          openSignInModal();
          setAuthError('Session expired. Please verify your email again.');
        }}
        onReopenInStudio={handleReopenFromHistory}
        onHistoryCountChange={setHistoryCount}
        refreshSignal={historyRefreshSignal}
      />

      <LegalModal docKey={activeLegalDoc} onClose={() => setActiveLegalDoc(null)} />
    </div>
  );
}
// === END OF App.tsx ===