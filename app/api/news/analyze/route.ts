import { NextRequest, NextResponse } from 'next/server';
import { formatGeminiErrorMessage, runStructuredInteraction } from '@/lib/gemini';
import { NEWS_ANALYSIS_SCHEMA, normalizeNewsAnalysis } from '@/lib/news-analysis';
import { authErrorResponse, verifyManagerRequest } from '@/lib/server-auth';
import type { LanguageMode, NewsArticle } from '@/lib/types';

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Analysis model returned an unreadable response.');
  }
  const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Analysis response was not a structured object.');
  }
  return parsed as Record<string, unknown>;
}

interface RelatedArticleInput {
  id: string;
  headlineEn: string;
  headlineAr: string;
  summaryEn: string;
  summaryAr: string;
  publishedAt: string;
  sourceName: string;
}

function sanitizeRelatedArticles(raw: unknown): RelatedArticleInput[] {
  if (!Array.isArray(raw)) return [];
  const out: RelatedArticleInput[] = [];
  for (const item of raw.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 128) : '';
    const headlineEn = typeof obj.headlineEn === 'string' ? obj.headlineEn.trim().slice(0, 240) : '';
    const headlineAr = typeof obj.headlineAr === 'string' ? obj.headlineAr.trim().slice(0, 240) : '';
    if (!id || (!headlineEn && !headlineAr)) continue;
    out.push({
      id,
      headlineEn,
      headlineAr,
      summaryEn: typeof obj.summaryEn === 'string' ? obj.summaryEn.trim().slice(0, 420) : '',
      summaryAr: typeof obj.summaryAr === 'string' ? obj.summaryAr.trim().slice(0, 420) : '',
      publishedAt: typeof obj.publishedAt === 'string' ? obj.publishedAt.trim().slice(0, 64) : '',
      sourceName: typeof obj.sourceName === 'string' ? obj.sourceName.trim().slice(0, 120) : '',
    });
  }
  return out;
}

export async function POST(req: NextRequest) {
  const authResult = await verifyManagerRequest(req);
  if (!authResult.ok) return authErrorResponse(authResult);

  try {
    const body = await req.json().catch(() => null);
    const article = body?.article as NewsArticle | undefined;
    const language: LanguageMode = body?.language === 'ar' ? 'ar' : 'en';

    if (
      !article ||
      typeof article !== 'object' ||
      typeof article.id !== 'string' ||
      (!article.headlineEn && !article.headlineAr)
    ) {
      return NextResponse.json(
        { error: 'A valid news article is required to run strategic analysis.' },
        { status: 400 }
      );
    }

    const relatedArticles = sanitizeRelatedArticles(body?.relatedArticles);
    const allowedRelatedIds = relatedArticles.map((r) => r.id);

    const refsBlock = Array.isArray(article.references)
      ? article.references
          .slice(0, 8)
          .map(
            (r, idx) =>
              `[Ref ${idx + 1}] ${String(r.sourceName || 'Source').slice(0, 120)} (${String(
                r.kind || 'regional_press'
              )}) — ${String(r.url || '').slice(0, 260)}`
          )
          .join('\n')
      : 'None listed';

    const relatedBlock =
      relatedArticles.length > 0
        ? relatedArticles
            .map(
              (r) =>
                `- ID: ${r.id} | Published: ${r.publishedAt} | Source: ${r.sourceName || 'Queue'}\n  Headline (EN): ${r.headlineEn}\n  Headline (AR): ${r.headlineAr}\n  Summary: ${language === 'ar' ? r.summaryAr || r.summaryEn : r.summaryEn || r.summaryAr}`
            )
            .join('\n')
        : 'No prior related articles currently stored in the queue.';

    const langDirective =
      language === 'ar'
        ? 'Write ALL text fields in authoritative, strictly neutral Modern Standard Arabic (العربية الفصحى). Keep ONLY the enum values for eventNature ("Political"|"Military"|"Economic"|"Diplomatic"|"Security"), diversityRating ("High"|"Moderate"|"Single-Source"), and monitoringStatus ("Emerging"|"Escalating"|"Ongoing"|"Stabilizing") in exact English enum strings as required by the JSON schema.'
        : 'Write ALL text fields in concise, authoritative, strictly neutral English broadsheet analysis style.';

    const systemInstruction =
      'You are the Senior Strategic Intelligence & Editorial Desk Analyst for Middle East Scope | MES. Produce objective, non-partisan, evidence-grounded geopolitical news analysis covering all 7 required analytical mechanisms. Never invent facts, quotes, or sources; distinguish clearly between primary/original official sources and secondary outlets relaying reports; never endorse any political narrative.';

    const prompt = `${langDirective}

TARGET NEWS ITEM:
- Article ID: ${article.id.slice(0, 128)}
- Published At: ${String(article.publishedAt || '').slice(0, 64)}
- Category: ${String(article.category || 'Diplomacy').slice(0, 60)}
- Region: ${String(article.regionTag || 'Middle East').slice(0, 80)}
- Priority Score: ${Number(article.priorityScore || 5)}/10
- Headline (EN): ${String(article.headlineEn || '').slice(0, 260)}
- Headline (AR): ${String(article.headlineAr || '').slice(0, 260)}
- Summary (EN): ${String(article.summaryEn || '').slice(0, 1200)}
- Summary (AR): ${String(article.summaryAr || '').slice(0, 1200)}
- Key Points (EN): ${(Array.isArray(article.keyPointsEn) ? article.keyPointsEn : []).slice(0, 6).join(' | ').slice(0, 900)}
- Key Points (AR): ${(Array.isArray(article.keyPointsAr) ? article.keyPointsAr : []).slice(0, 6).join(' | ').slice(0, 900)}

CITED REFERENCES:
${refsBlock}

RELATED PREVIOUSLY COLLECTED STORIES IN NEWSROOM QUEUE (for Mechanism #7 Continuous Event Monitoring):
${relatedBlock}

Produce a structured JSON analysis covering ALL 7 REQUIRED MECHANISMS:
1. classification: Identify countries, specific topic, partiesInvolved (governments, ministries, blocs, institutions), and eventNature ("Political", "Military", "Economic", "Diplomatic", or "Security").
2. strategicSignificance: Analyze political and strategic importance (importanceSummary), potential effect on regional/global balance of power (balanceOfPowerImpact), and implications for regional and international relations (internationalRelationsImpact).
3. sourceVerification: Distinguish original/primary sources (originalSources) vs secondary relaying outlets (relayedOutlets) based on the cited references and reporting chain; rate diversityRating ("High", "Moderate", or "Single-Source"); note corroboration, source independence, and any conflicting information or single-source caveats (verificationNotes).
4. narrativeAnalysis: Present 2–3 key parties' distinct narratives neutrally (perspectives: [{ actor, framing }]), list factual areasOfAgreement and areasOfDisagreement, and include a clear neutralityNote avoiding endorsement of any political stance.
5. historicalContext: Connect this development to broader historical/political background (background) and 2–3 relevant prior events, decisions, or agreements (linkedPrecedents: [{ period, event, connection }]).
6. impactAssessment: Provide crisp assessments across all 3 levels (local, regional, international) and all 3 dimensions (political, economic, security).
7. eventMonitoring: Name the ongoing event track (eventThreadTitle), set monitoringStatus ("Emerging", "Escalating", "Ongoing", or "Stabilizing"), include any genuinely related IDs from the queue in linkedArticleIds (ONLY from the provided related article IDs above, or [] if none match), construct a 3–5 step chronological timeline leading up to and including today's development (attaching linkedArticleId when referencing a queue item), and list 2–3 concrete watchpoints for upcoming hourly sweeps.`;

    const { text, modelUsed } = await runStructuredInteraction({
      input: prompt,
      systemInstruction,
      schema: NEWS_ANALYSIS_SCHEMA,
    });

    const parsed = extractJsonObject(text);
    const analysis = normalizeNewsAnalysis(parsed, {
      articleId: article.id.slice(0, 128),
      language,
      allowedRelatedIds,
      modelUsed,
    });

    return NextResponse.json({ analysis });
  } catch (err: unknown) {
    const message = formatGeminiErrorMessage(
      err,
      'Unable to complete 7-point strategic news analysis right now.'
    );
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
