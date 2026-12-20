import { NextRequest, NextResponse } from 'next/server';
import { formatGeminiErrorMessage, runStructuredInteraction } from '@/lib/gemini';
import { authErrorResponse, verifyManagerRequest } from '@/lib/server-auth';
import type { InstagramFormat, LanguageMode, NewsArticle } from '@/lib/types';

const INSTAGRAM_DRAFT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    slides: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string' },
          kicker: { type: 'string' },
          headline: { type: 'string' },
          body: { type: 'string' },
          footerNote: { type: 'string' },
        },
        required: ['role', 'kicker', 'headline', 'body', 'footerNote'],
      },
    },
    caption: { type: 'string' },
    hashtags: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['slides', 'caption', 'hashtags'],
};

export async function POST(req: NextRequest) {
  const authResult = await verifyManagerRequest(req);
  if (!authResult.ok) return authErrorResponse(authResult);

  try {
    const body = await req.json();
    const article = body?.article as NewsArticle | undefined;
    const format: InstagramFormat = body?.format === 'single' ? 'single' : 'carousel';
    const language: LanguageMode = body?.language === 'ar' ? 'ar' : 'en';

    if (!article || (!article.headlineEn && !article.headlineAr)) {
      return NextResponse.json({ error: 'A valid article is required.' }, { status: 400 });
    }

    const slideCount = format === 'single' ? 1 : 5;
    const langLabel =
      language === 'ar'
        ? 'Modern Standard Arabic (editorial news style)'
        : 'English (concise broadsheet newsroom style)';

    const sourceList = (article.references || [])
      .map((r) => `${r.sourceName} (${r.url})`)
      .join(', ');

    const prompt = `Create an on-demand Instagram ${
      format === 'single' ? 'Single Graphic Post (1 slide)' : '5-Slide Editorial Carousel'
    } in ${langLabel} strictly grounded in this verified story:

Headline (EN): ${article.headlineEn}
Headline (AR): ${article.headlineAr}
Summary (EN): ${article.summaryEn}
Summary (AR): ${article.summaryAr}
Key Points (EN): ${(article.keyPointsEn || []).join(' | ')}
Key Points (AR): ${(article.keyPointsAr || []).join(' | ')}
Region: ${article.regionTag}
Category: ${article.category}
Sources: ${sourceList}

Rules:
- Generate exactly ${slideCount} slides.
- Slide 1 role must be "cover" with a punchy, scroll-stopping headline (under 11 words) and short sub-deck.
${
  format === 'carousel'
    ? '- Slides 2 to 4 role must be "detail", each unpacking one crisp fact with short readable body copy (max 32 words per slide).\n- Slide 5 role must be "sources" citing the official reference outlets and inviting followers to save/follow.'
    : ''
}
- Write a complete Instagram post caption summarizing the news and citing the reference outlets clearly.
- Include 5 relevant regional hashtags.`;

    const { text } = await runStructuredInteraction({
      input: prompt,
      systemInstruction:
        'You are the social media editor for Middle East Scope | MES, an authoritative Middle East Instagram news publication.',
      schema: INSTAGRAM_DRAFT_SCHEMA,
    });

    const parsed = JSON.parse(text || '{}');
    const slides = Array.isArray(parsed.slides)
      ? parsed.slides.map((s: Record<string, string>, idx: number) => ({
          id: `ai-slide-${idx + 1}`,
          role:
            idx === 0
              ? 'cover'
              : idx === parsed.slides.length - 1 && format === 'carousel'
                ? 'sources'
                : 'detail',
          kicker: String(s.kicker || ''),
          headline: String(s.headline || ''),
          body: String(s.body || ''),
          footerNote: String(s.footerNote || ''),
        }))
      : [];

    return NextResponse.json({
      slides,
      caption: String(parsed.caption || ''),
      hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.map(String) : [],
    });
  } catch (err: unknown) {
    const message = formatGeminiErrorMessage(
      err,
      'Unable to generate Instagram editorial draft.'
    );
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
