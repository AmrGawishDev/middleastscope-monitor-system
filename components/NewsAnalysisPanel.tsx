'use client';

import { useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  GitBranch,
  Globe2,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  EventNature,
  LanguageMode,
  MonitoringStatus,
  NewsAnalysis,
  NewsArticle,
  SourceDiversityRating,
} from '@/lib/types';
import { formatAnalysisAsBrief } from '@/lib/news-analysis';

interface NewsAnalysisPanelProps {
  article: NewsArticle;
  allArticles: NewsArticle[];
  language: LanguageMode;
  analysis: NewsAnalysis | null;
  isAnalyzing: boolean;
  error: string | null;
  onRunAnalysis: (forceRefresh?: boolean) => void;
  onSelectRelatedArticle: (articleId: string) => void;
}

function localizedEventNature(nature: EventNature, isAr: boolean): string {
  if (!isAr) return nature;
  const map: Record<EventNature, string> = {
    Political: 'سياسي',
    Military: 'عسكري',
    Economic: 'اقتصادي',
    Diplomatic: 'دبلوماسي',
    Security: 'أمني',
  };
  return map[nature] ?? nature;
}

function localizedDiversity(rating: SourceDiversityRating, isAr: boolean): string {
  if (!isAr) return rating;
  const map: Record<SourceDiversityRating, string> = {
    High: 'تنوع مرتفع',
    Moderate: 'تنوع متوسط',
    'Single-Source': 'مصدر واحد',
  };
  return map[rating] ?? rating;
}

function localizedMonitoringStatus(status: MonitoringStatus, isAr: boolean): string {
  if (!isAr) return status;
  const map: Record<MonitoringStatus, string> = {
    Emerging: 'ناشئ',
    Escalating: 'متصاعد',
    Ongoing: 'متواصل',
    Stabilizing: 'مستقر نسبياً',
  };
  return map[status] ?? status;
}

function diversityTone(rating: SourceDiversityRating): string {
  if (rating === 'High') return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (rating === 'Moderate') return 'text-amber-800 bg-amber-50 border-amber-200';
  return 'text-red-700 bg-red-50 border-red-200';
}

function monitoringTone(status: MonitoringStatus): string {
  if (status === 'Escalating') return 'text-red-700 bg-red-50 border-red-200';
  if (status === 'Emerging') return 'text-amber-800 bg-amber-50 border-amber-200';
  if (status === 'Stabilizing') return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  return 'text-slate-700 bg-slate-100 border-slate-200';
}

export default function NewsAnalysisPanel({
  article,
  allArticles,
  language,
  analysis,
  isAnalyzing,
  error,
  onRunAnalysis,
  onSelectRelatedArticle,
}: NewsAnalysisPanelProps) {
  const isAr = language === 'ar';
  const [expanded, setExpanded] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true,
    5: true,
    6: true,
    7: true,
  });
  const [copied, setCopied] = useState(false);

  const toggleSection = (num: number) => {
    setExpanded((prev) => ({ ...prev, [num]: !prev[num] }));
  };

  const allExpanded = [1, 2, 3, 4, 5, 6, 7].every((n) => expanded[n]);
  const toggleAll = () => {
    const next = !allExpanded;
    setExpanded({ 1: next, 2: next, 3: next, 4: next, 5: next, 6: next, 7: next });
  };

  const handleCopyAnalysis = async () => {
    if (!analysis) return;
    try {
      await navigator.clipboard.writeText(formatAnalysisAsBrief(article, analysis));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (isAnalyzing) {
    return (
      <div
        aria-live="polite"
        className="space-y-4 py-4"
        dir={isAr ? 'rtl' : 'ltr'}
      >
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900">
          <RefreshCw className="w-4 h-4 animate-spin text-[#BE123C]" />
          <span>
            {isAr
              ? 'جاري إعداد التحليل الاستراتيجي الشامل (7 محاور)...'
              : 'Generating 7-point strategic intelligence analysis...'}
          </span>
        </div>
        <p className="text-xs text-slate-500">
          {isAr
            ? 'تصنيف الحدث، الأهمية الاستراتيجية، التحقق من المصادر، تحليل الروايات، السياق التاريخي، تقييم التداعيات، وبناء الخط الزمني.'
            : 'Classifying actors & event nature, verifying source chain, comparing narratives, mapping context, assessing impacts, and linking timeline.'}
        </p>
        <div className="space-y-2.5 animate-pulse pt-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-14 bg-slate-100 rounded-sm" />
          ))}
        </div>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div
        className="border border-slate-200 bg-slate-50/70 rounded-md p-5 space-y-4"
        dir={isAr ? 'rtl' : 'ltr'}
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Compass className="w-4 h-4 text-[#BE123C]" />
            <span>
              {isAr
                ? 'منظومة التحليل الإخباري (7 آليات تحريرية)'
                : '7-Mechanism News Intelligence Analysis'}
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isAr
              ? 'احصل على تحليل تحريري محايد يغطي تصنيف الخبر، الأهمية السياسية والاستراتيجية، التحقق من المصادر، تحليل الروايات، السياق التاريخي، تقييم التداعيات، والخط الزمني للمتابعة المستمرة.'
              : 'Generate a neutral editorial dossier covering classification, political & strategic significance, source verification, narrative comparison, historical context, multi-level impact assessment, and continuous event timeline.'}
          </p>
        </div>

        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600">
          <li>1. {isAr ? 'تصنيف الخبر والأطراف' : 'News Classification'}</li>
          <li>2. {isAr ? 'الأهمية السياسية والاستراتيجية' : 'Political & Strategic Significance'}</li>
          <li>3. {isAr ? 'التحقق من المصادر وتنوعها' : 'Source Verification'}</li>
          <li>4. {isAr ? 'تحليل الروايات بحياد' : 'Narrative Analysis'}</li>
          <li>5. {isAr ? 'السياق التاريخي والسياسي' : 'Historical & Political Context'}</li>
          <li>6. {isAr ? 'تقييم التداعيات (محلي/إقليمي/دولي)' : 'Impact Assessment'}</li>
          <li className="sm:col-span-2">
            7. {isAr ? 'المتابعة المستمرة وربط الخط الزمني' : 'Continuous Event Monitoring & Timeline'}
          </li>
        </ol>

        {error && (
          <p role="alert" className="text-xs font-medium text-[#BE123C]">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => onRunAnalysis(false)}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          <span>{isAr ? 'تشغيل التحليل الشامل (7 محاور)' : 'Run 7-Point Strategic Analysis'}</span>
        </button>
      </div>
    );
  }

  const linkedArticles = analysis.eventMonitoring.linkedArticleIds
    .map((id) => allArticles.find((a) => a.id === id))
    .filter((a): a is NewsArticle => Boolean(a));

  const sections: Array<{
    num: number;
    title: string;
    icon: typeof Compass;
    content: React.ReactNode;
  }> = [
    {
      num: 1,
      title: isAr ? 'تصنيف الخبر' : 'News Classification',
      icon: Globe2,
      content: (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
            <dt className="text-[11px] font-medium text-slate-500">
              {isAr ? 'الدول المعنية' : 'Countries'}
            </dt>
            <dd className="mt-1 font-medium text-slate-900">
              {analysis.classification.countries.join(' · ') || '—'}
            </dd>
          </div>
          <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
            <dt className="text-[11px] font-medium text-slate-500">
              {isAr ? 'طبيعة الحدث' : 'Nature of Event'}
            </dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {localizedEventNature(analysis.classification.eventNature, isAr)}
            </dd>
          </div>
          <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5 sm:col-span-2">
            <dt className="text-[11px] font-medium text-slate-500">
              {isAr ? 'الموضوع الرئيسي' : 'Topic'}
            </dt>
            <dd className="mt-1 font-medium text-slate-900">{analysis.classification.topic}</dd>
          </div>
          <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5 sm:col-span-2">
            <dt className="text-[11px] font-medium text-slate-500">
              {isAr ? 'الأطراف والجهات المعنية' : 'Parties Involved'}
            </dt>
            <dd className="mt-1 text-slate-800 leading-relaxed">
              {analysis.classification.partiesInvolved.join(' · ') || '—'}
            </dd>
          </div>
        </dl>
      ),
    },
    {
      num: 2,
      title: isAr ? 'الأهمية السياسية والاستراتيجية' : 'Political & Strategic Significance',
      icon: Compass,
      content: (
        <div className="space-y-3 text-xs leading-relaxed text-slate-700">
          <p className="text-slate-900 font-medium">
            {analysis.strategicSignificance.importanceSummary}
          </p>
          <div className="pt-2.5 border-t border-slate-100 space-y-2">
            <div>
              <span className="font-semibold text-slate-800">
                {isAr ? 'أثره على ميزان القوى: ' : 'Balance of Power: '}
              </span>
              <span>{analysis.strategicSignificance.balanceOfPowerImpact}</span>
            </div>
            <div>
              <span className="font-semibold text-slate-800">
                {isAr ? 'العلاقات الإقليمية والدولية: ' : 'Regional & International Relations: '}
              </span>
              <span>{analysis.strategicSignificance.internationalRelationsImpact}</span>
            </div>
          </div>
        </div>
      ),
    },
    {
      num: 3,
      title: isAr ? 'التحقق من المصادر' : 'Source Verification',
      icon: ShieldCheck,
      content: (
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-medium">
              {isAr ? 'مؤشر تنوع المصادر' : 'Source Diversity'}
            </span>
            <span
              className={`px-2 py-0.5 rounded-sm border font-semibold text-[11px] ${diversityTone(
                analysis.sourceVerification.diversityRating
              )}`}
            >
              {localizedDiversity(analysis.sourceVerification.diversityRating, isAr)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
              <p className="text-[11px] font-semibold text-slate-700">
                {isAr ? 'المصادر الأصلية' : 'Original / Primary Sources'}
              </p>
              <ul className="mt-1.5 space-y-1 text-slate-700">
                {analysis.sourceVerification.originalSources.length > 0 ? (
                  analysis.sourceVerification.originalSources.map((src, i) => (
                    <li key={i}>• {src}</li>
                  ))
                ) : (
                  <li className="text-slate-400">—</li>
                )}
              </ul>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
              <p className="text-[11px] font-semibold text-slate-700">
                {isAr ? 'الوسائل الناقلة فقط' : 'Relayed / Secondary Outlets'}
              </p>
              <ul className="mt-1.5 space-y-1 text-slate-700">
                {analysis.sourceVerification.relayedOutlets.length > 0 ? (
                  analysis.sourceVerification.relayedOutlets.map((src, i) => (
                    <li key={i}>• {src}</li>
                  ))
                ) : (
                  <li className="text-slate-400">
                    {isAr ? 'لا توجد منصات ناقلة إضافية مسجلة' : 'None identified'}
                  </li>
                )}
              </ul>
            </div>
          </div>

          <p className="text-slate-700 leading-relaxed pt-1">
            {analysis.sourceVerification.verificationNotes}
          </p>
        </div>
      ),
    },
    {
      num: 4,
      title: isAr ? 'تحليل الروايات (بحياد)' : 'Narrative Analysis',
      icon: Scale,
      content: (
        <div className="space-y-3 text-xs">
          {analysis.narrativeAnalysis.perspectives.length > 0 && (
            <div className="space-y-2">
              {analysis.narrativeAnalysis.perspectives.map((item, idx) => (
                <div
                  key={idx}
                  className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5 space-y-1"
                >
                  <p className="font-semibold text-slate-900">{item.actor}</p>
                  <p className="text-slate-700 leading-relaxed">{item.framing}</p>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="border border-emerald-200/70 bg-emerald-50/40 rounded-sm p-2.5">
              <p className="text-[11px] font-semibold text-emerald-800">
                {isAr ? 'نقاط الاتفاق' : 'Areas of Agreement'}
              </p>
              <ul className="mt-1.5 space-y-1 text-slate-700">
                {analysis.narrativeAnalysis.areasOfAgreement.length > 0 ? (
                  analysis.narrativeAnalysis.areasOfAgreement.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))
                ) : (
                  <li className="text-slate-400">—</li>
                )}
              </ul>
            </div>

            <div className="border border-amber-200/80 bg-amber-50/40 rounded-sm p-2.5">
              <p className="text-[11px] font-semibold text-amber-900">
                {isAr ? 'نقاط الاختلاف' : 'Areas of Disagreement'}
              </p>
              <ul className="mt-1.5 space-y-1 text-slate-700">
                {analysis.narrativeAnalysis.areasOfDisagreement.length > 0 ? (
                  analysis.narrativeAnalysis.areasOfDisagreement.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))
                ) : (
                  <li className="text-slate-400">—</li>
                )}
              </ul>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 italic border-t border-slate-100 pt-2">
            {analysis.narrativeAnalysis.neutralityNote}
          </p>
        </div>
      ),
    },
    {
      num: 5,
      title: isAr ? 'السياق التاريخي والسياسي' : 'Historical & Political Context',
      icon: BookOpen,
      content: (
        <div className="space-y-3 text-xs leading-relaxed text-slate-700">
          <p>{analysis.historicalContext.background}</p>
          {analysis.historicalContext.linkedPrecedents.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="text-[11px] font-semibold text-slate-600">
                {isAr ? 'أحداث وقرارات واتفاقيات مرتبطة' : 'Connected Precedents & Agreements'}
              </p>
              {analysis.historicalContext.linkedPrecedents.map((prec, idx) => (
                <div key={idx} className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#BE123C]">
                      {prec.period}
                    </span>
                    <span className="font-semibold text-slate-900">{prec.event}</span>
                  </div>
                  <p className="mt-1 text-slate-600">{prec.connection}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      num: 6,
      title: isAr ? 'تقييم التداعيات' : 'Impact Assessment',
      icon: Activity,
      content: (
        <div className="space-y-3 text-xs">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
              {isAr ? 'حسب النطاق الجغرافي' : 'By Geographic Level'}
            </p>
            <div className="space-y-2">
              <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
                <span className="font-semibold text-slate-900">
                  {isAr ? 'محلياً: ' : 'Local: '}
                </span>
                <span className="text-slate-700">{analysis.impactAssessment.local}</span>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
                <span className="font-semibold text-slate-900">
                  {isAr ? 'إقليمياً: ' : 'Regional: '}
                </span>
                <span className="text-slate-700">{analysis.impactAssessment.regional}</span>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
                <span className="font-semibold text-slate-900">
                  {isAr ? 'دولياً: ' : 'International: '}
                </span>
                <span className="text-slate-700">{analysis.impactAssessment.international}</span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
              {isAr ? 'حسب الأبعاد الاستراتيجية' : 'By Strategic Dimension'}
            </p>
            <div className="space-y-2">
              <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
                <span className="font-semibold text-slate-900">
                  {isAr ? 'البعد السياسي: ' : 'Political: '}
                </span>
                <span className="text-slate-700">{analysis.impactAssessment.political}</span>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
                <span className="font-semibold text-slate-900">
                  {isAr ? 'البعد الاقتصادي: ' : 'Economic: '}
                </span>
                <span className="text-slate-700">{analysis.impactAssessment.economic}</span>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-sm p-2.5">
                <span className="font-semibold text-slate-900">
                  {isAr ? 'البعد الأمني: ' : 'Security: '}
                </span>
                <span className="text-slate-700">{analysis.impactAssessment.security}</span>
              </div>
            </div>
          </div>
        </div>
      ),
    },
    {
      num: 7,
      title: isAr ? 'المتابعة المستمرة والخط الزمني' : 'Continuous Event Monitoring',
      icon: GitBranch,
      content: (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">
              {analysis.eventMonitoring.eventThreadTitle}
            </p>
            <span
              className={`px-2 py-0.5 rounded-sm border font-semibold text-[11px] ${monitoringTone(
                analysis.eventMonitoring.monitoringStatus
              )}`}
            >
              {localizedMonitoringStatus(analysis.eventMonitoring.monitoringStatus, isAr)}
            </span>
          </div>

          {/* Chronological Timeline */}
          {analysis.eventMonitoring.timeline.length > 0 && (
            <ol className="space-y-2.5 border-l-2 border-slate-200 pl-3.5 rtl:border-l-0 rtl:border-r-2 rtl:pl-0 rtl:pr-3.5">
              {analysis.eventMonitoring.timeline.map((step, idx) => (
                <li key={idx} className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-800">
                      {step.date}
                    </span>
                    {step.source && (
                      <span className="text-[11px] text-slate-400">· {step.source}</span>
                    )}
                  </div>
                  <p className="text-slate-700 leading-relaxed">{step.development}</p>
                  {step.linkedArticleId && (
                    <button
                      type="button"
                      onClick={() => onSelectRelatedArticle(step.linkedArticleId!)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#BE123C] hover:underline cursor-pointer"
                    >
                      <span>{isAr ? 'فتح التقرير المرتبط في القائمة' : 'Open linked queue report'}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                </li>
              ))}
            </ol>
          )}

          {/* Linked Queue Reports */}
          {linkedArticles.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-600">
                {isAr ? 'تقارير سابقة مرتبطة في القائمة' : 'Linked Earlier Reports in Queue'} (
                {linkedArticles.length})
              </p>
              {linkedArticles.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => onSelectRelatedArticle(rel.id)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left rtl:text-right bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-sm text-slate-800 transition-colors cursor-pointer"
                >
                  <span className="truncate font-medium">
                    {isAr ? rel.headlineAr : rel.headlineEn}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                </button>
              ))}
            </div>
          )}

          {/* Watchpoints for next hourly sweeps */}
          {analysis.eventMonitoring.watchpoints.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <p className="text-[11px] font-semibold text-slate-600 mb-1">
                {isAr ? 'مؤشرات للمتابعة في التحديثات القادمة' : 'Next-Hour Watchpoints'}
              </p>
              <ul className="space-y-1 text-slate-700">
                {analysis.eventMonitoring.watchpoints.map((wp, idx) => (
                  <li key={idx}>• {wp}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
        <span className="text-xs font-semibold text-slate-800">
          {isAr ? 'التحليل التحريري (7 محاور)' : '7-Point Strategic Dossier'}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleAll}
            className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-sm cursor-pointer"
          >
            {allExpanded
              ? isAr
                ? 'طي الكل'
                : 'Collapse'
              : isAr
                ? 'توسيع الكل'
                : 'Expand All'}
          </button>

          <button
            type="button"
            onClick={handleCopyAnalysis}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 border border-slate-200 rounded-sm cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-700" />
                <span>{isAr ? 'تم النسخ' : 'Copied'}</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>{isAr ? 'نسخ' : 'Copy'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onRunAnalysis(true)}
            aria-label={isAr ? 'إعادة توليد التحليل' : 'Regenerate 7-point analysis'}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 border border-slate-200 rounded-sm cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-[#BE123C]">
          {error}
        </p>
      )}

      {/* 7 Numbered Collapsible Editorial Sections */}
      <div className="space-y-2">
        {sections.map((sec) => {
          const Icon = sec.icon;
          const isOpen = Boolean(expanded[sec.num]);
          return (
            <section
              key={sec.num}
              className="border border-slate-200 rounded-sm bg-white overflow-hidden"
            >
              <button
                type="button"
                onClick={() => toggleSection(sec.num)}
                aria-expanded={isOpen}
                className="w-full px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between gap-2 text-left rtl:text-right transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-400">
                    0{sec.num}
                  </span>
                  <Icon className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {sec.title}
                  </span>
                </span>
                {isOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                )}
              </button>
              {isOpen && (
                <div className={`p-3.5 border-t border-slate-100 ${isAr ? 'font-arabic' : ''}`}>
                  {sec.content}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
