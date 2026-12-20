import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateNewsRelevance,
  filterRelevantScrapedItems,
  isSynthesizedArticleRelevant,
} from './news-filter';
import {
  buildFeedCandidatesForSource,
  discoverRssLinksFromHtml,
  fetchLiveItemsFromSources,
  parseHtmlHeadlines,
  parseTelegramChannelHtml,
} from './live-fetcher';
import type { NewsArticle, NewsSource, ScrapedFeedItem } from './types';

test('evaluateNewsRelevance includes direct Middle East political, economic, energy, and security news (EN & AR)', () => {
  const directCases = [
    {
      title: 'البرلمان الإيراني يوافق على تعيين حميد بوفارد وزيرا للنفط',
      description: 'وافق البرلمان الإيراني على تعيين وزير جديد للنفط.',
    },
    {
      title: 'التحالف بقيادة السعودية: اعتداء للحوثيين بطائرة مسيرة على شركة غاز في جدة',
      description: 'أعلن التحالف تعرض منشأة غاز لهجوم بطائرة مسيرة.',
    },
    {
      title: 'رئيس اقتصادية قناة السويس يستقبل رئيس المجلس الصيني لتعزيز التجارة الدولية',
      description: 'بحث سبل تعزيز التعاون الاستثماري والصناعي في المنطقة الاقتصادية.',
    },
    {
      title: 'خمسة عقود من اليونيفيل: ما الذي يتغير في جنوب لبنان بعد رحيلها؟',
      description: '',
    },
    {
      title: 'Seven missing after fire breaks out on Saudi-linked tanker off Djibouti coast',
      description: 'Maritime incident near Bab el-Mandeb shipping lane.',
    },
    {
      title: 'Two years after Assad, optimism gives way to realism in Syria',
      description: 'Political transition challenges continue in Damascus.',
    },
    {
      title: 'Egypt Central Bank holds interest rates steady amid IMF program review',
      description: 'Cairo monetary policy committee cited inflation targets and foreign reserves.',
    },
  ];

  for (const sample of directCases) {
    const res = evaluateNewsRelevance(sample);
    assert.equal(res.relevant, true, `Expected direct MENA item to be included: ${sample.title}`);
    assert.equal(
      res.scope,
      'direct_middle_east',
      `Expected direct_middle_east scope for: ${sample.title}`
    );
  }
});

test('evaluateNewsRelevance includes international developments with indirect political/economic/strategic consequences for the Middle East', () => {
  const indirectCases = [
    {
      title: 'US Federal Reserve signals slower interest rate cuts as global inflation persists',
      description: 'Higher US Treasury yields pressure emerging markets sovereign debt and dollar pegs.',
    },
    {
      title: 'OPEC+ weighs crude oil output extension as Brent crude prices climb',
      description: 'Global energy markets brace for tighter supply quotas next quarter.',
    },
    {
      title: 'IMF warns of rising sovereign debt risks across emerging markets',
      description: 'The International Monetary Fund urged fiscal reforms and currency flexibility.',
    },
    {
      title: 'US-China tariffs escalate trade war, disrupting global shipping and container freight',
      description: 'Major maritime supply chains face rerouting and higher insurance costs.',
    },
    {
      title: 'UN Security Council convenes emergency vote on global sanctions enforcement',
      description: 'Superpower diplomats debate international law and arms embargo compliance.',
    },
    {
      title: 'الفيدرالي الأمريكي يثبت أسعار الفائدة وسط مخاوف التضخم العالمي وأسواق الأسواق الناشئة',
      description: 'قرار الاحتياطي الفيدرالي يؤثر على عوائد السندات والدولار الأمريكي عالمياً.',
    },
    {
      title: 'البنك الدولي يحذر من ارتفاع أسعار القمح العالمية وتأثيرها على سلاسل الإمداد',
      description: 'تقرير اقتصادي حول ممر الحبوب والأمن الغذائي العالمي.',
    },
  ];

  for (const sample of indirectCases) {
    const res = evaluateNewsRelevance(sample);
    assert.equal(
      res.relevant,
      true,
      `Expected indirect global impact item to be included: ${sample.title}`
    );
    assert.equal(
      res.scope,
      'indirect_global_impact',
      `Expected indirect_global_impact scope for: ${sample.title}`
    );
  }
});

test('evaluateNewsRelevance strictly excludes sports, consumer tech, entertainment, culture trivia, and unrelated foreign domestic news', () => {
  const excludedCases = [
    {
      title: 'هوكس يواصل هيمنته على ماجيك بفوز جديد - Reuters',
      description: 'فوز جديد في دوري كرة السلة الأمريكي للمحترفين.',
    },
    {
      title: 'مباشر مباراة الأهلي والرجاء في الكونفيدرالية الأفريقية 2026-2027 (لحظة بلحظة)',
      description: 'تغطية حية لأحداث المباراة وتشكيل الفريقين.',
    },
    {
      title: 'ماذا قال ماتيراتزي لزيدان؟ الذكاء الاصطناعي يعيد فتح ملف النطحة الشهيرة',
      description: 'قصة رياضية قديمة من نهائي كأس العالم.',
    },
    {
      title: 'حذفت ملفاتك بالخطأ؟ إليك أفضل 5 تطبيقات مجانية لاسترجاعها',
      description: 'دليل تقني لاسترجاع الصور والملفات المحذوفة.',
    },
    {
      title: 'في اليوم العالمي للغة العربية.. ماذا يعرف الفرنسيون من كلماتها؟',
      description: 'تقرير ثقافي خفيف حول الكلمات العربية في الفرنسية.',
    },
    {
      title: 'تلاوة القرآن على ظهور الخيل وسط الثلوج.. ما سر "1001 ختمة"؟',
      description: 'تقرير تراثي ثقافي من آسيا الوسطى.',
    },
    {
      title: 'الموسيقى الليبية.. قمعها القذافي 42 عاما ثم عادت صوتا للثورة',
      description: 'ملف فني وموسيقي تاريخي.',
    },
    {
      title: 'غواصون من الجيش يشاركون في جهود الانقاذ في كارثة انفجار منجم بالهند',
      description: 'حادث منجم محلي في شرق الهند.',
    },
    {
      title: 'وزارة الشؤون الداخلية الأسترالية تتعرض لواقعة أمن سيبراني',
      description: 'حادث إلكتروني محلي في أستراليا.',
    },
    {
      title: 'Real Madrid defeat Barcelona in La Liga thriller as striker scores hat-trick',
      description: 'Football highlights and post-match coach interview.',
    },
    {
      title: 'Best free apps to recover deleted photos on your smartphone',
      description: 'Consumer tech tips and iPhone review.',
    },
    {
      title: 'Hollywood Oscars red carpet fashion highlights and box office winners',
      description: 'Celebrity interviews and movie awards.',
    },
    {
      title: 'Facebook - مديرية التربية و التعليم بالبحيرة',
      description: 'Facebook',
    },
  ];

  for (const sample of excludedCases) {
    const res = evaluateNewsRelevance(sample);
    assert.equal(
      res.relevant,
      false,
      `Expected unrelated item to be EXCLUDED: ${sample.title} (got ${res.scope}: ${res.reason})`
    );
    assert.equal(res.scope, 'excluded');
  }
});

test('filterRelevantScrapedItems and isSynthesizedArticleRelevant partition relevant vs unrelated items cleanly', () => {
  const mixed: ScrapedFeedItem[] = [
    {
      id: 'i-1',
      title: 'Suez Canal Authority reports higher liquefied natural gas tanker transits',
      description: 'Maritime trade revenues improved amid Red Sea coordination.',
      url: 'https://www.reuters.com/ar/suez',
      publishedAt: '2026-12-20T10:00:00.000Z',
      sourceId: 's1',
      sourceName: 'Reuters Arabic',
      publisherName: 'Reuters',
      sourceKind: 'wire_agency',
    },
    {
      id: 'i-2',
      title: 'NBA playoffs: Hawks defeat Magic in overtime basketball clash',
      description: 'Sports recap from last night.',
      url: 'https://www.reuters.com/sports/nba',
      publishedAt: '2026-12-20T09:00:00.000Z',
      sourceId: 's1',
      sourceName: 'Reuters Arabic',
      publisherName: 'Reuters',
      sourceKind: 'wire_agency',
    },
  ];

  const { relevant, excluded } = filterRelevantScrapedItems(mixed);
  assert.equal(relevant.length, 1);
  assert.equal(excluded.length, 1);
  assert.equal(relevant[0].id, 'i-1');
  assert.equal(excluded[0].id, 'i-2');

  const unrelatedArticle: NewsArticle = {
    id: 'art-bad',
    headlineEn: 'Premier League transfer window rumors and goalkeeper deals',
    headlineAr: 'انتقالات الدوري الإنجليزي لكرة القدم',
    summaryEn: 'Football clubs negotiate striker contracts.',
    summaryAr: 'مفاوضات انتقالات لاعبين.',
    keyPointsEn: [],
    keyPointsAr: [],
    category: 'Diplomacy',
    regionTag: 'Europe',
    publishedAt: '2026-12-20T10:00:00.000Z',
    collectedAt: '2026-12-20T10:00:00.000Z',
    priorityScore: 5,
    priorityTier: 'high',
    priorityReason: 'Filler',
    references: [],
  };
  assert.equal(isSynthesizedArticleRelevant(unrelatedArticle).relevant, false);
});

test('fetchLiveItemsFromSources scrapes ALL added sources beyond 12 without silent skips and reports exact errors', async () => {
  const sources: NewsSource[] = [];
  for (let i = 1; i <= 15; i++) {
    sources.push({
      id: `src-rss-${i}`,
      name: `Middle East Feed ${i}`,
      nameAr: `مصدر ${i}`,
      url: `https://news${i}.example.com/rss.xml`,
      domain: `news${i}.example.com`,
      kind: 'regional_press',
      country: 'Middle East',
      authorityWeight: 25,
      enabled: true,
      addedAt: '2026-12-20T00:00:00.000Z',
    });
  }

  // Add 1 paused source, 1 failing HTTP 503 source, and 1 invalid/unsafe URL source
  sources.push(
    {
      id: 'src-paused',
      name: 'Paused Source',
      nameAr: 'مصدر متوقف',
      url: 'https://paused.example.com/rss.xml',
      domain: 'paused.example.com',
      kind: 'regional_press',
      country: 'Egypt',
      authorityWeight: 22,
      enabled: false,
      addedAt: '2026-12-20T00:00:00.000Z',
    },
    {
      id: 'src-broken',
      name: 'Broken 503 Feed',
      nameAr: 'مصدر معطل',
      url: 'https://broken.example.com/rss.xml',
      domain: 'broken.example.com',
      kind: 'regional_press',
      country: 'Gulf',
      authorityWeight: 22,
      enabled: true,
      addedAt: '2026-12-20T00:00:00.000Z',
    },
    {
      id: 'src-unsafe',
      name: 'Unsafe Localhost Source',
      nameAr: 'مصدر غير آمن',
      url: 'http://127.0.0.1/internal-feed',
      domain: '127.0.0.1',
      kind: 'regional_press',
      country: 'Middle East',
      authorityWeight: 22,
      enabled: true,
      addedAt: '2026-12-20T00:00:00.000Z',
    }
  );

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('broken.example.com')) {
      return new Response('Service Unavailable', { status: 503, statusText: 'Service Unavailable' });
    }
    const match = url.match(/news(\d+)\.example\.com\/rss\.xml/);
    if (match) {
      const n = match[1];
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>Egypt and Gulf ministers sign energy trade corridor deal #${n}</title>
          <link>https://news${n}.example.com/article-energy-${n}</link>
          <pubDate>Sun, 20 Dec 2026 10:00:00 GMT</pubDate>
          <description>Regional economic and diplomatic agreement expands energy grid exports.</description>
        </item>
        <item>
          <title>Premier League football match highlights #${n}</title>
          <link>https://news${n}.example.com/article-sports-${n}</link>
          <pubDate>Sun, 20 Dec 2026 09:00:00 GMT</pubDate>
          <description>Striker scores hat-trick in stadium thriller.</description>
        </item>
      </channel></rss>`;
      return new Response(xml, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }
    return new Response('Not Found', { status: 404, statusText: 'Not Found' });
  };

  const result = await fetchLiveItemsFromSources(sources, mockFetch);

  // Every single one of the 18 sources MUST have a report (zero silent skips!)
  assert.equal(result.reports.length, 18);
  assert.equal(result.sourcesSucceeded, 15);
  assert.equal(result.sourcesFailed, 2); // broken 503 + unsafe localhost
  assert.equal(result.sourcesSkipped, 1); // paused source
  assert.equal(result.sourcesAttempted, 17);

  // Verify the 15th source (past the old 12-source cap!) was actually scraped and included
  const report15 = result.reports.find((r) => r.sourceId === 'src-rss-15');
  assert.ok(report15);
  assert.equal(report15.itemsFetched, 2);
  assert.equal(report15.relevantCount, 1);
  assert.equal(report15.excludedCount, 1);
  assert.ok(result.items.some((i) => i.sourceId === 'src-rss-15'));

  // Verify ALL 15 sports items were strictly excluded from the synthesis pool
  assert.equal(result.totalRawFetched, 30);
  assert.equal(result.totalRelevant, 15);
  assert.equal(result.totalExcluded, 15);
  assert.equal(result.items.length, 15);
  assert.ok(result.items.every((i) => i.relevance?.relevant === true));

  // Verify failed sources carry explicit diagnostic error text
  const brokenReport = result.reports.find((r) => r.sourceId === 'src-broken');
  assert.equal(brokenReport?.method, 'failed');
  assert.ok(brokenReport?.error?.includes('HTTP 503'));
  assert.ok((brokenReport?.attempts?.length ?? 0) >= 1);

  const unsafeReport = result.reports.find((r) => r.sourceId === 'src-unsafe');
  assert.equal(unsafeReport?.method, 'failed');
  assert.ok(unsafeReport?.error?.toLowerCase().includes('invalid or unsafe'));

  const pausedReport = result.reports.find((r) => r.sourceId === 'src-paused');
  assert.equal(pausedReport?.method, 'skipped');
});

test('discoverRssLinksFromHtml and parseHtmlHeadlines support custom non-indexed news websites', () => {
  const html = `<!doctype html><html><head>
    <link rel="alternate" type="application/rss+xml" href="/feeds/politics.xml" />
  </head><body>
    <a href="/news/suez-trade-2026">Egypt and Saudi Arabia expand Red Sea maritime trade corridor agreement</a>
    <a href="/login">Sign In</a>
  </body></html>`;

  const rssLinks = discoverRssLinksFromHtml(html, 'https://customnews.example.com/');
  assert.deepEqual(rssLinks, ['https://customnews.example.com/feeds/politics.xml']);

  const dummySource: NewsSource = {
    id: 'src-custom',
    name: 'Custom MENA Press',
    nameAr: 'صحيفة',
    url: 'https://customnews.example.com/',
    domain: 'customnews.example.com',
    kind: 'regional_press',
    country: 'Egypt',
    authorityWeight: 24,
    enabled: true,
    addedAt: '2026-12-20T00:00:00.000Z',
  };
  const headlines = parseHtmlHeadlines(html, dummySource, 'https://customnews.example.com/');
  assert.equal(headlines.length, 1);
  assert.equal(
    headlines[0].url,
    'https://customnews.example.com/news/suez-trade-2026'
  );
});

test('buildFeedCandidatesForSource routes Telegram, X/social, and section subpaths properly', () => {
  const baseSource: Omit<NewsSource, 'id' | 'name' | 'url' | 'domain'> = {
    nameAr: 'مصدر',
    kind: 'regional_press',
    country: 'Middle East',
    authorityWeight: 25,
    enabled: true,
    addedAt: '2026-12-20T00:00:00.000Z',
  };

  const tgCandidates = buildFeedCandidatesForSource({
    ...baseSource,
    id: 'tg-1',
    name: 'MENA Breaking Channel',
    url: 'https://t.me/menabreaking',
    domain: 't.me',
  });
  assert.equal(tgCandidates[0].url, 'https://t.me/s/menabreaking');
  assert.equal(tgCandidates[0].method, 'html_extracted');
  assert.equal(tgCandidates[1].method, 'official_search_index');

  const xCandidates = buildFeedCandidatesForSource({
    ...baseSource,
    id: 'x-1',
    name: 'Egypt Foreign Ministry',
    url: 'https://x.com/MfaEgypt',
    domain: 'x.com',
  });
  assert.equal(xCandidates.length, 3);
  assert.ok(xCandidates.every((c) => c.method === 'official_search_index'));

  const subpathCandidates = buildFeedCandidatesForSource({
    ...baseSource,
    id: 'sub-1',
    name: 'BBC Arabic',
    url: 'https://www.bbc.com/arabic/',
    domain: 'bbc.com',
  });
  assert.ok(subpathCandidates[0].url.includes(encodeURIComponent('site:bbc.com/arabic')));
  assert.ok(subpathCandidates[1].url.includes(encodeURIComponent('site:bbc.com/arabic')));
});

test('parseTelegramChannelHtml extracts posts from public t.me/s/ markup', () => {
  const tgHtml = `
    <div class="tgme_widget_message_wrap js-widget_message_wrap">
      <div class="tgme_widget_message_text js-message_text">عاجل: اجتماع وزاري عربي في القاهرة لبحث أمن البحر الأحمر وإمدادات الطاقة</div>
      <a class="tgme_widget_message_date" href="https://t.me/menabreaking/401">
        <time datetime="2026-12-20T08:00:00+00:00">08:00</time>
      </a>
    </div>
    <div class="tgme_widget_message_wrap js-widget_message_wrap">
      <div class="tgme_widget_message_text js-message_text">short</div>
    </div>
  `;
  const source: NewsSource = {
    id: 'tg-src',
    name: 'MENA Breaking',
    nameAr: 'عاجل الشرق الأوسط',
    url: 'https://t.me/menabreaking',
    domain: 't.me',
    kind: 'regional_press',
    country: 'Middle East',
    authorityWeight: 22,
    enabled: true,
    addedAt: '2026-12-20T00:00:00.000Z',
  };

  const items = parseTelegramChannelHtml(tgHtml, source, source.url);
  assert.equal(items.length, 1);
  assert.equal(items[0].url, 'https://t.me/menabreaking/401');
  assert.equal(items[0].publishedAt, '2026-12-20T08:00:00.000Z');
  assert.ok(items[0].title.includes('اجتماع وزاري عربي'));
});

test('fetchLiveItemsFromSources compares candidates and selects richer feed when first candidate is sparse (< 8 items)', async () => {
  const englishOutlet: NewsSource = {
    id: 'src-mee',
    name: 'Middle East Eye',
    nameAr: 'ميدل إيست آي',
    url: 'https://www.middleeasteye.net',
    domain: 'middleeasteye.net',
    kind: 'regional_press',
    country: 'Middle East',
    authorityWeight: 26,
    enabled: true,
    addedAt: '2026-12-20T00:00:00.000Z',
  };

  const makeRss = (count: number, prefix: string) => {
    const items = Array.from({ length: count }, (_, idx) => `
      <item>
        <title>${prefix} Middle East diplomacy and Gaza ceasefire talks update #${idx + 1}</title>
        <link>https://www.middleeasteye.net/news/${prefix.toLowerCase()}-${idx + 1}</link>
        <pubDate>Sun, 20 Dec 2026 10:0${idx % 9}:00 GMT</pubDate>
        <description>Regional diplomatic and economic developments across Cairo, Riyadh, and Doha.</description>
      </item>
    `).join('');
    return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>${items}</channel></rss>`;
  };

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('hl=ar')) {
      return new Response(makeRss(3, 'AR'), { status: 200 });
    }
    if (url.includes('hl=en')) {
      return new Response(makeRss(12, 'EN'), { status: 200 });
    }
    return new Response('Not Found', { status: 404 });
  };

  const res = await fetchLiveItemsFromSources([englishOutlet], mockFetch);
  assert.equal(res.sourcesSucceeded, 1);
  assert.equal(res.reports[0].itemsFetched, 12);
  assert.ok(res.reports[0].note.includes('Live Site Index EN'));
});

test('evaluateNewsRelevance includes Hebrew and Persian Middle East political/economic items', () => {
  const hebrew = evaluateNewsRelevance({
    title: 'ישראל: ממשלה דנה בהסכם הפסקת אש בעזה ובתקציב הביטחון',
    description: 'דיון מדיני וכלכלי בכנסת סביב המשא ומתן.',
  });
  assert.equal(hebrew.relevant, true);
  assert.equal(hebrew.scope, 'direct_middle_east');

  const persian = evaluateNewsRelevance({
    title: 'تهران: وزارت خارجه ایران درباره مذاکرات هسته‌ای و صادرات نفت بیانیه داد',
    description: 'تحولات سیاسی و اقتصادی خاورمیانه.',
  });
  assert.equal(persian.relevant, true);
  assert.equal(persian.scope, 'direct_middle_east');
});

test('buildFeedCandidatesForSource generates official rescue queries for blocked ministries, deep gov.il paths, and long Arabic X names', () => {
  const base: Omit<NewsSource, 'id' | 'name' | 'nameAr' | 'url' | 'domain' | 'kind' | 'country'> = {
    authorityWeight: 34,
    enabled: true,
    addedAt: '2026-12-20T00:00:00.000Z',
  };

  const govIl = buildFeedCandidatesForSource({
    ...base,
    id: 'gov-il-mfa',
    name: 'Ministry of Foreign Affairs Israel',
    nameAr: 'Ministry of Foreign Affairs Israel',
    url: 'https://www.gov.il/en/departments/ministry_of_foreign_affairs',
    domain: 'gov.il',
    kind: 'government',
    country: 'Israel',
  });
  assert.ok(
    govIl[0].url.includes(encodeURIComponent('site:gov.il/en/departments/ministry_of_foreign_affairs'))
  );
  assert.equal(
    govIl.some((c) => c.url.includes(encodeURIComponent('site:gov.il when:7d'))),
    false
  );
  assert.ok(govIl.some((c) => c.method === 'official_search_index'));

  const arabicX = buildFeedCandidatesForSource({
    ...base,
    id: 'x-hhshkmohd',
    name: 'الشيخ محمد بن راشد نائب رئيس دولة الإمارات',
    nameAr: 'الشيخ محمد بن راشد نائب رئيس دولة الإمارات',
    url: 'https://x.com/HHShkMohd',
    domain: 'x.com',
    kind: 'regional_press',
    country: 'UAE',
  });
  assert.equal(arabicX.length, 3);
  assert.equal(decodeURIComponent(arabicX[0].url).includes('UAE'), false);
  assert.ok(decodeURIComponent(arabicX[0].url).includes('الشيخ محمد بن راشد'));

  const arabLeague = buildFeedCandidatesForSource({
    ...base,
    id: 'arab-league',
    name: 'جامعة الدول العربية',
    nameAr: 'جامعة الدول العربية',
    url: 'https://arabsleague.org',
    domain: 'arabsleague.org',
    kind: 'government',
    country: 'Middle East',
  });
  assert.ok(arabLeague.some((c) => c.method === 'official_search_index'));
});

