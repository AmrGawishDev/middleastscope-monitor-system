'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ImageOff,
  Layers,
  Link as LinkIcon,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import type {
  InstagramAspect,
  InstagramFormat,
  InstagramSlide,
  InstagramTheme,
  LanguageMode,
  NewsArticle,
  WorkflowStatus,
} from '@/lib/types';
import {
  buildDefaultCarouselSlides,
  buildDefaultInstagramCaption,
  isSafeHttpUrl,
  normalizePriorityScore,
  normalizeSourceUrl,
} from '@/lib/news-engine';
import { renderInstagramSlideToCanvas } from '@/lib/canvas-renderer';

interface InstagramStudioViewProps {
  articles: NewsArticle[];
  selectedArticleId: string;
  onSelectArticleId: (id: string) => void;
  defaultLanguage: LanguageMode;
  onMarkDrafted: (articleId: string) => void;
  onUpdateStatus: (articleId: string, status: WorkflowStatus) => void;
  getAuthToken: () => Promise<string | null>;
}

const THEMES: Array<{ id: InstagramTheme; label: string; swatch: string }> = [
  { id: 'broadsheet-ink', label: 'Midnight Slate', swatch: 'bg-[#0F172A]' },
  {
    id: 'alabaster-press',
    label: 'Crisp Alabaster',
    swatch: 'bg-[#F8FAFC] border border-slate-300',
  },
  { id: 'crimson-breaking', label: 'Breaking Crimson', swatch: 'bg-[#7F1D1D]' },
];

export default function InstagramStudioView({
  articles,
  selectedArticleId,
  onSelectArticleId,
  defaultLanguage,
  onMarkDrafted,
  onUpdateStatus,
  getAuthToken,
}: InstagramStudioViewProps) {
  const activeArticle =
    articles.find((a) => a.id === selectedArticleId) ?? articles[0] ?? null;

  const [format, setFormat] = useState<InstagramFormat>('carousel');
  const [aspect, setAspect] = useState<InstagramAspect>('portrait');
  const [theme, setTheme] = useState<InstagramTheme>('broadsheet-ink');
  const [language, setLanguage] = useState<LanguageMode>(defaultLanguage);
  const [pageHandle, setPageHandle] = useState('@mes.news');
  const [backgroundImage, setBackgroundImage] = useState<string>(
    activeArticle?.imageUrl || ''
  );
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [photoUrlError, setPhotoUrlError] = useState<string | null>(null);
  const [slides, setSlides] = useState<InstagramSlide[]>(() =>
    activeArticle ? buildDefaultCarouselSlides(activeArticle, defaultLanguage, 'carousel') : []
  );
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [caption, setCaption] = useState(() =>
    activeArticle ? buildDefaultInstagramCaption(activeArticle, defaultLanguage).caption : ''
  );
  const [hashtags, setHashtags] = useState<string[]>(() =>
    activeArticle ? buildDefaultInstagramCaption(activeArticle, defaultLanguage).hashtags : []
  );
  const [isDraftingAI, setIsDraftingAI] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [isExportingAll, setIsExportingAll] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastArticleKeyRef = useRef<string>('');

  useEffect(() => {
    if (!activeArticle) return;
    const key = `${activeArticle.id}|${format}|${language}`;
    if (lastArticleKeyRef.current === key) return;
    lastArticleKeyRef.current = key;

    const nextSlides = buildDefaultCarouselSlides(activeArticle, language, format);
    const nextMeta = buildDefaultInstagramCaption(activeArticle, language);
    setSlides(nextSlides);
    setActiveSlideIndex(0);
    setCaption(nextMeta.caption);
    setHashtags(nextMeta.hashtags);
    setBackgroundImage(activeArticle.imageUrl || '');
    setPhotoUrlInput('');
    setPhotoUrlError(null);
    setAiError(null);
  }, [activeArticle, format, language]);

  const currentSlide = slides[activeSlideIndex] ?? slides[0] ?? null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentSlide) return;
    let cancelled = false;
    renderInstagramSlideToCanvas(canvas, {
      slide: currentSlide,
      slideIndex: activeSlideIndex,
      totalSlides: slides.length,
      aspect,
      theme,
      language,
      pageHandle,
      backgroundImage: backgroundImage || undefined,
      getAuthToken,
    }).catch(() => {
      if (!cancelled) {
        // Typographic fallback handled cleanly inside renderer
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    currentSlide,
    activeSlideIndex,
    slides.length,
    aspect,
    theme,
    language,
    pageHandle,
    backgroundImage,
    getAuthToken,
  ]);

  const handleSlideFieldChange = (
    field: keyof Pick<InstagramSlide, 'kicker' | 'headline' | 'body' | 'footerNote'>,
    value: string
  ) => {
    setSlides((prev) =>
      prev.map((slide, idx) => (idx === activeSlideIndex ? { ...slide, [field]: value } : slide))
    );
  };

  const handleGenerateWithAI = async () => {
    if (!activeArticle) return;
    setIsDraftingAI(true);
    setAiError(null);
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/instagram/draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          article: activeArticle,
          format,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate AI carousel draft.');
      }
      if (Array.isArray(data.slides) && data.slides.length > 0) {
        setSlides(data.slides);
        setActiveSlideIndex(0);
      }
      if (typeof data.caption === 'string' && data.caption.trim()) {
        setCaption(data.caption);
      }
      if (Array.isArray(data.hashtags) && data.hashtags.length > 0) {
        setHashtags(data.hashtags);
      }
      onMarkDrafted(activeArticle.id);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Unable to draft copy with AI.');
    } finally {
      setIsDraftingAI(false);
    }
  };

  const handleResetDefaults = () => {
    if (!activeArticle) return;
    const defaults = buildDefaultCarouselSlides(activeArticle, language, format);
    const meta = buildDefaultInstagramCaption(activeArticle, language);
    setSlides(defaults);
    setActiveSlideIndex(0);
    setCaption(meta.caption);
    setHashtags(meta.hashtags);
    setAiError(null);
  };

  const handleCustomPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setPhotoUrlError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBackgroundImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApplyPhotoUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setPhotoUrlError(null);
    const normalized = normalizeSourceUrl(photoUrlInput);
    if (!normalized || !isSafeHttpUrl(normalized)) {
      setPhotoUrlError('Enter a valid public https:// image URL.');
      return;
    }
    setBackgroundImage(normalized);
  };

  const handleDownloadCurrentSlide = () => {
    const canvas = canvasRef.current;
    if (!canvas || !activeArticle) return;
    const link = document.createElement('a');
    link.download = `mes-${activeArticle.id.slice(0, 18)}-slide-${activeSlideIndex + 1}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    onMarkDrafted(activeArticle.id);
  };

  const handleDownloadAllSlides = async () => {
    if (!activeArticle || slides.length === 0) return;
    setIsExportingAll(true);
    try {
      const offscreen = document.createElement('canvas');
      for (let i = 0; i < slides.length; i++) {
        await renderInstagramSlideToCanvas(offscreen, {
          slide: slides[i],
          slideIndex: i,
          totalSlides: slides.length,
          aspect,
          theme,
          language,
          pageHandle,
          backgroundImage: backgroundImage || undefined,
          getAuthToken,
        });
        const link = document.createElement('a');
        link.download = `mes-${activeArticle.id.slice(0, 18)}-slide-${i + 1}-of-${slides.length}.png`;
        link.href = offscreen.toDataURL('image/png');
        link.click();
        await new Promise((r) => setTimeout(r, 180));
      }
      onMarkDrafted(activeArticle.id);
    } finally {
      setIsExportingAll(false);
    }
  };

  const handleCopyCaption = async () => {
    const fullText = `${caption}\n\n${hashtags.join(' ')}`.trim();
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (!activeArticle) {
    return (
      <div className="bg-white border border-slate-200 rounded-md py-16 px-6 text-center">
        <h1 className="text-xl font-semibold text-slate-900">Instagram Post Studio</h1>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
          Select a story from your Publishing Queue or Scraped Feeds to build a single graphic or
          multi-slide Instagram carousel on demand.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="pb-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Instagram Post & Carousel Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            On-demand 1080px graphic export. Covers default to clean typography unless you attach a
            real article photo or upload your own.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <label className="flex flex-col text-xs text-slate-600">
            <span className="mb-1 font-medium">Active Story</span>
            <select
              value={activeArticle.id}
              dir={language === 'ar' ? 'rtl' : 'ltr'}
              onChange={(e) => onSelectArticleId(e.target.value)}
              aria-label="Choose story for Instagram post"
              className={`bg-white border border-slate-300 rounded-md px-3 py-2 text-xs sm:text-sm text-slate-900 max-w-xs sm:max-w-md truncate focus:outline-none focus:border-slate-900 ${
                language === 'ar' ? 'font-arabic' : ''
              }`}
            >
              {articles.map((art) => (
                <option key={art.id} value={art.id}>
                  [{normalizePriorityScore(art.priorityScore)}/10]{' '}
                  {language === 'ar' ? art.headlineAr : art.headlineEn}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() =>
              onUpdateStatus(
                activeArticle.id,
                activeArticle.workflowStatus === 'ready' ? 'posted' : 'ready'
              )
            }
            className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            {activeArticle.workflowStatus === 'ready' ? 'Mark as Posted' : 'Mark Ready to Post'}
          </button>
        </div>
      </div>

      {/* Main 2-Column Studio Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live 1080px Canvas Preview & Export Bar */}
        <div className="xl:col-span-5 xl:sticky xl:top-20">
          <div className="bg-white border border-slate-200 rounded-md p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
              <span className="font-mono tabular-nums">
                {aspect === 'portrait' ? '1080 × 1350 px (4:5)' : '1080 × 1080 px (1:1)'}
              </span>
              <span className="font-mono tabular-nums">
                Slide {activeSlideIndex + 1} of {slides.length}
              </span>
            </div>

            <div className="relative bg-slate-900 rounded-sm overflow-hidden flex items-center justify-center">
              <canvas
                ref={canvasRef}
                data-testid="instagram-canvas"
                aria-label="Live Instagram graphic preview"
                className="w-full h-auto block"
              />
            </div>

            {slides.length > 1 && (
              <div className="mt-3.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSlideIndex((i) => Math.max(0, i - 1))}
                  disabled={activeSlideIndex === 0}
                  aria-label="Previous slide"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 text-slate-800 hover:bg-slate-50 disabled:opacity-40 rounded-sm cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>

                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveSlideIndex(idx)}
                      aria-label={`Select slide ${idx + 1}`}
                      className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-sm transition-colors cursor-pointer ${
                        idx === activeSlideIndex
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      0{idx + 1}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
                  disabled={activeSlideIndex === slides.length - 1}
                  aria-label="Next slide"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 text-slate-800 hover:bg-slate-50 disabled:opacity-40 rounded-sm cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="mt-4 pt-3.5 border-t border-slate-200 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleDownloadCurrentSlide}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Slide PNG</span>
              </button>

              {slides.length > 1 && (
                <button
                  type="button"
                  onClick={handleDownloadAllSlides}
                  disabled={isExportingAll}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-medium bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  <span>{isExportingAll ? 'Exporting...' : `Export All (${slides.length})`}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Format, Visual Style, Real Photo Upload/URL, Slide Copy Editor & Caption */}
        <div className="xl:col-span-7 space-y-5">
          {/* 01. Format & Template */}
          <div className="bg-white border border-slate-200 rounded-md p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                01. Format, Palette & Cover Media
              </h2>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleGenerateWithAI}
                  disabled={isDraftingAI}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#BE123C] text-white hover:bg-[#9F1239] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isDraftingAI ? 'Drafting...' : 'Refine Copy with AI'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  aria-label="Reset slides to story defaults"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {aiError && (
              <p role="alert" className="text-xs text-[#BE123C]">
                {aiError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <span className="block text-xs font-medium text-slate-500 mb-1.5">Post Type</span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setFormat('carousel')}
                    aria-pressed={format === 'carousel'}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
                      format === 'carousel'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Carousel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('single')}
                    aria-pressed={format === 'single'}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
                      format === 'single'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Single</span>
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-500 mb-1.5">Dimensions</span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setAspect('portrait')}
                    aria-pressed={aspect === 'portrait'}
                    className={`py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
                      aspect === 'portrait'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    4:5 Feed
                  </button>
                  <button
                    type="button"
                    onClick={() => setAspect('square')}
                    aria-pressed={aspect === 'square'}
                    className={`py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
                      aspect === 'square'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    1:1 Square
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Graphic Language
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setLanguage('ar')}
                    aria-pressed={language === 'ar'}
                    className={`py-1.5 text-xs font-medium font-arabic rounded-sm cursor-pointer ${
                      language === 'ar'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    العربية
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    aria-pressed={language === 'en'}
                    className={`py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
                      language === 'en'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 pt-3 border-t border-slate-100">
              <div className="sm:col-span-8">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Color Theme
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTheme(t.id)}
                      aria-pressed={theme === t.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        theme === t.id
                          ? 'border-slate-900 bg-slate-100 text-slate-900'
                          : 'border-slate-200 text-slate-600 hover:border-slate-400'
                      }`}
                    >
                      <span aria-hidden="true" className={`w-3 h-3 rounded-xs ${t.swatch}`} />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-medium text-slate-500 mb-1.5">
                  Instagram Handle
                  <input
                    type="text"
                    value={pageHandle}
                    onChange={(e) => setPageHandle(e.target.value)}
                    placeholder="@yournews.page"
                    className="mt-1.5 w-full px-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-900 focus:bg-white"
                  />
                </label>
              </div>
            </div>

            {/* Production Cover Background Controls (NO fixed demo stock photos) */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">
                  Cover Background ·{' '}
                  <span className="text-slate-900 font-semibold">
                    {backgroundImage ? 'Custom / Scraped Photo Active' : 'Typographic Editorial Cover'}
                  </span>
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {backgroundImage && (
                    <button
                      type="button"
                      onClick={() => setBackgroundImage('')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-md cursor-pointer"
                    >
                      <ImageOff className="w-3.5 h-3.5" />
                      <span>Use Typographic Cover</span>
                    </button>
                  )}

                  {activeArticle.imageUrl &&
                    backgroundImage !== activeArticle.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setBackgroundImage(activeArticle.imageUrl || '')}
                        className="px-2.5 py-1 text-xs font-medium border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-md cursor-pointer"
                      >
                        Use Scraped Article Photo
                      </button>
                    )}

                  <label className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-md cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCustomPhotoUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <form onSubmit={handleApplyPhotoUrl} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <LinkIcon
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="url"
                    value={photoUrlInput}
                    onChange={(e) => setPhotoUrlInput(e.target.value)}
                    placeholder="Or paste a verified photo URL (https://...) to load onto cover"
                    aria-label="Paste real photo URL for cover"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:bg-white"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
                >
                  Load URL
                </button>
              </form>

              {photoUrlError && (
                <p role="alert" className="text-xs text-[#BE123C]">
                  {photoUrlError}
                </p>
              )}
            </div>
          </div>

          {/* 02. Active Slide Text Editor */}
          {currentSlide && (
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  02. Slide {activeSlideIndex + 1} Content
                </h2>
                <span className="text-xs font-mono text-slate-500">
                  {currentSlide.role} slide
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-medium text-slate-600">
                  Top Kicker
                  <input
                    type="text"
                    dir={language === 'ar' ? 'rtl' : 'ltr'}
                    value={currentSlide.kicker}
                    onChange={(e) => handleSlideFieldChange('kicker', e.target.value)}
                    className={`mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-900 focus:bg-white ${
                      language === 'ar' ? 'font-arabic' : ''
                    }`}
                  />
                </label>

                <label className="block text-xs font-medium text-slate-600">
                  Footer Attribution
                  <input
                    type="text"
                    dir={language === 'ar' ? 'rtl' : 'ltr'}
                    value={currentSlide.footerNote}
                    onChange={(e) => handleSlideFieldChange('footerNote', e.target.value)}
                    className={`mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-900 focus:bg-white ${
                      language === 'ar' ? 'font-arabic' : ''
                    }`}
                  />
                </label>
              </div>

              <label className="block text-xs font-medium text-slate-600">
                Headline
                <input
                  type="text"
                  dir={language === 'ar' ? 'rtl' : 'ltr'}
                  value={currentSlide.headline}
                  onChange={(e) => handleSlideFieldChange('headline', e.target.value)}
                  className={`mt-1 w-full px-3 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-900 focus:bg-white ${
                    language === 'ar' ? 'font-arabic' : ''
                  }`}
                />
              </label>

              <label className="block text-xs font-medium text-slate-600">
                Slide Body Copy
                <textarea
                  rows={4}
                  dir={language === 'ar' ? 'rtl' : 'ltr'}
                  value={currentSlide.body}
                  onChange={(e) => handleSlideFieldChange('body', e.target.value)}
                  className={`mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 leading-relaxed focus:outline-none focus:border-slate-900 focus:bg-white ${
                    language === 'ar' ? 'font-arabic' : ''
                  }`}
                />
              </label>
            </div>
          )}

          {/* 03. Post Caption & Hashtags */}
          <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                03. Instagram Caption & Reference Sources
              </h2>
              <button
                type="button"
                onClick={handleCopyCaption}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
              >
                {copiedCaption ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Caption</span>
                  </>
                )}
              </button>
            </div>

            <textarea
              rows={6}
              dir={language === 'ar' ? 'rtl' : 'ltr'}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              aria-label="Instagram post caption"
              className={`w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 leading-relaxed focus:outline-none focus:border-slate-900 focus:bg-white ${
                language === 'ar' ? 'font-arabic' : ''
              }`}
            />

            <p
              dir={language === 'ar' ? 'rtl' : 'ltr'}
              className="text-xs text-slate-500 font-medium"
            >
              {hashtags.join(' ')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
