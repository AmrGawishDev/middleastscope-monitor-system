import type {
  NewsArticle,
  RelevanceAssessment,
  ScrapedFeedItem,
  SourceKind,
} from './types';

export interface RelevanceInput {
  title: string;
  description?: string;
  sourceName?: string;
  sourceKind?: SourceKind;
  regionTag?: string;
  category?: string;
}

interface SignalRule {
  label: string;
  pattern: RegExp;
}

// Strict exclusion patterns for sports, entertainment, lifestyle, consumer tech, and non-news stubs
const HARD_EXCLUDE_PATTERNS: SignalRule[] = [
  {
    label: 'Sports',
    pattern:
      /(?:^|[\s\W])(nba|nfl|mlb|nhl|fifa|uefa|premier league|champions league|la liga|serie a|bundesliga|world cup|olympics|wimbledon|formula 1|grand prix|playoffs|quarterfinal|semifinal|goalkeeper|striker|hat-trick|transfer window|boxing|ufc|cricket|tennis|basketball|football match|soccer match)(?:$|[\s\W])|(مباشر مباراة|الكونفيدرالية|دوري أبطال|الدوري الممتاز|الدوري الإنجليزي|الدوري الإسباني|الدوري السعودي للمحترفين|كأس العالم للأندية|كأس الأمم|الأهلي والرجاء|الأهلي والزمالك|ريال مدريد|برشلونة|ليفربول|نادي الزمالك|نادي الأهلي|ماتيراتزي|زيدان|النطحة الشهيرة|هوكس يواصل|ماجيك بفوز|مباراة اليوم|تشكيل الفريق|كرة القدم|كرة السلة|التنس|البطولة الأفريقية)/i,
  },
  {
    label: 'Entertainment & Lifestyle',
    pattern:
      /(?:^|[\s\W])(box office|oscars|grammy|emmy|netflix series|celebrity gossip|red carpet|fashion week|horoscope|zodiac|cooking recipe|weight loss|movie review|film festival|pop star|music album|concert tour|reality tv)(?:$|[\s\W])|(حظك اليوم|توقعات الأبراج|مهرجان سينمائي|مسلسل رمضان|أغنية جديدة|حفل غنائي|الموسيقى الليبية|تلاوة القرآن على ظهور الخيل|اليوم العالمي للغة العربية|ماذا يعرف الفرنسيون|وصفة طبخ|أزياء وموضة|شباك التذاكر)/i,
  },
  {
    label: 'Consumer Tech & Apps',
    pattern:
      /(?:^|[\s\W])(best free apps|recover deleted files|iphone review|android tips|playstation|xbox|nintendo|video game release|gaming console|smartphone camera|how to fix your phone|tiktok trend)(?:$|[\s\W])|(حذفت ملفاتك|أفضل \d+ تطبيقات|تطبيقات مجانية|استرجاع الملفات|هاتف آيفون|ألعاب فيديو|بلايستيشن|تحديث واتساب)/i,
  },
  {
    label: 'Unrelated Foreign Domestic Disaster / Crime',
    pattern:
      /(كارثة انفجار منجم بالهند|المشغلة للمناجم في الهند|الأسترالية تتعرض لواقعة أمن سيبراني|الهند وباكستان تستدعيان دبلوماسيين|wildfire in california|texas tornado|florida hurricane|australian home affairs cyber|india mine blast|mine disaster in india|local subway strike)/i,
  },
];

// Direct Middle East & North Africa countries, cities, waterways, institutions, and key political actors
const DIRECT_MENA_PATTERNS: SignalRule[] = [
  {
    label: 'Middle East / Arab Region',
    pattern:
      /\b(middle east|mena|levant|mashreq|maghreb|arab world|arab league|oic|unescwa|escwa|gcc|gulf cooperation|east med|eastern mediterranean|red sea|persian gulf|arabian gulf|strait of hormuz|bab el-mandeb|bab al-mandab|suez canal|suez)\b|(الشرق الأوسط|العالم العربي|الجامعة العربية|جامعة الدول العربية|منظمة التعاون الإسلامي|الإسكوا|مجلس التعاون الخليجي|مجلس التعاون لدول الخليج|الخليج العربي|البحر الأحمر|قناة السويس|باب المندب|مضيق هرمز|شرق المتوسط|المشرق|المغرب العربي|خاورمیانه|خلیج فارس|تنگه هرمز|المזרח התיכון|המזרח התיכון)/i,
  },
  {
    label: 'Egypt',
    pattern:
      /\b(egypt|egyptian|cairo|alexandria|sinai|sczone|new administrative capital|sisi|madbouly|rafah)\b|(مصر|المصري|المصرية|القاهرة|الإسكندرية|سيناء|مدبولي|السيسي|العلمين|رفح|مجلس الوزراء المصري|العاصمة الإدارية|المنوفية|البحيرة|شبين الكوم|מצרים|קהיר)/i,
  },
  {
    label: 'Palestine & Israel',
    pattern:
      /\b(gaza|palestine|palestinian|west bank|jerusalem|israel|israeli|tel aviv|netanyahu|hamas|idf|unrwa|knesset|eisenkot)\b|(فلسطين|فلسطيني|فلسطينية|غزة|الضفة الغربية|القدس|إسرائيل|إسرائيلي|تل أبيب|نتنياهو|آيزينكوت|حماس|الأونروا|الكنيست|الاحتلال|ישראל|עזה|ירושלים|נתניהו|חמאס|צה"ל|כנסת|פלסטין|غزه|اسرائیل|رژیم صهیونیستی)/i,
  },
  {
    label: 'Levant (Lebanon, Syria, Jordan, Iraq)',
    pattern:
      /\b(lebanon|lebanese|beirut|hezbollah|unifil|syria|syrian|damascus|jordan|jordanian|amman|royal hashemite court|king abdullah|iraq|iraqi|baghdad|erbil|kurdistan)\b|(لبنان|لبناني|اللبنانية|بيروت|حزب الله|اليونيفيل|سوريا|سوري|السورية|دمشق|الأردن|الأردني|الهاشمي|الديوان الملكي|الملك عبد الله|عمان|العراق|العراقي|بغداد|أربيل|كردستان|לבנון|סוריה|ירדן|עיראק|חיזבאללה|سوریه|عراق|بغداد)/i,
  },
  {
    label: 'Gulf (Saudi, UAE, Qatar, Kuwait, Bahrain, Oman, Yemen)',
    pattern:
      /\b(saudi|riyadh|jeddah|aramco|uae|emirates|abu dhabi|dubai|qatar|doha|kuwait|bahrain|manama|oman|muscat|yemen|yemeni|sanaa|aden|houthi|houthis|mohamed bin zayed|mohammed bin rashid|king salman|faisal bin farhan)\b|(السعودية|السعودي|الرياض|جدة|أرامكو|الملك سلمان|فيصل بن فرحان|الإمارات|الإماراتي|أبوظبي|دبي|محمد بن زايد|محمد بن راشد|قطر|الدوحة|الكويت|البحرين|المنامة|سلطنة عمان|العمانية|مسقط|اليمن|اليمني|صنعاء|عدن|الحوثي|الحوثيين|التحالف بقيادة السعودية|סעודיה|תימן|החות'ים|عربستان|یمن|امارات)/i,
  },
  {
    label: 'Iran & Turkey',
    pattern:
      /\b(iran|iranian|tehran|irgc|turkey|turkish|ankara|istanbul|erdogan)\b|(إيران|إيراني|الإيراني|الإيرانية|طهران|الحرس الثوري|تركيا|تركي|أنقرة|إسطنبول|أردوغان|ایران|ایرانی|تهران|سپاه|ترکیه|איראן|טהראן|טורקיה)/i,
  },
  {
    label: 'North Africa & Red Sea Corridor (Libya, Sudan, Tunisia, Algeria, Morocco)',
    pattern:
      /\b(libya|libyan|tripoli|benghazi|sirte|sudan|sudanese|khartoum|port sudan|tunisia|algeria|morocco|somalia|djibouti|ethiopia|gerd|nile)\b|(ليبيا|ليبي|الليبية|طرابلس|بنغازي|سرت|السودان|الخرطوم|تونس|الجزائر|المغرب|الصومال|جيبوتي|إثيوبيا|سد النهضة|النيل)/i,
  },
];

// Political, diplomatic, security, and governance signals
const POLITICAL_STRATEGIC_TOPICS: SignalRule[] = [
  {
    label: 'Politics & Governance',
    pattern:
      /\b(government|cabinet|ministry|minister|president|presidency|prime minister|crown prince|king|royal court|parliament|congress|senate|election|elections|vote|legislation|policy|decree|coalition|opposition|protest|protests|referendum|constitution|regime|authority|governor|state|assad|transition|reconstruction|geopolitical)\b|(حكومة|مجلس الوزراء|رئيس الوزراء|رئيس الدولة|رئيس الجمهورية|رئاسة الجمهورية|ولي العهد|الديوان الملكي|وزير|وزارة|برلمان|مجلس النواب|مجلس الشيوخ|انتخابات|تصويت|قرار|قرارات|سياسة|سياسي|سياسية|ائتلاف|معارضة|احتجاجات|إسقاط حكومة|دستور|سيادة|مرسوم|الدولة المصرية|توجيهات رئاسية|قوانين|الأسد|انتقالي|إعادة الإعمار|مמשלה|ממשלה|שר החוץ|ראש הממשלה|כנסת|בחירות|מדיניות|دولت|رئیس‌جمهور|مجلس|وزیر|سیاسی|وزارت)/i,
  },
  {
    label: 'Diplomacy & International Relations',
    pattern:
      /\b(diplomacy|diplomatic|diplomat|embassy|ambassador|foreign minister|foreign ministry|foreign policy|summit|treaty|accord|agreement|bilateral|multilateral|mediation|negotiations|talks|ceasefire|truce|peace|peacekeeping|unifil|sanctions|envoy|un|united nations|security council|icj|icc|nato|brics|g7|g20|eu|european union|alliance|strategic partnership|arab league|oic|unescwa)\b|(دبلوماس|سفير|سفارة|الخارجية|قمة|اتفاق|معاهدة|علاقات ثنائية|وساطة|مفاوضات|محادثات|هدنة|وقف إطلاق النار|سلام|حفظ السلام|اليونيفيل|عقوبات|مبعوث|الأمم المتحدة|مجلس الأمن|العدل الدولية|الجنائية الدولية|الناتو|بريكس|الاتحاد الأوروبي|تحالف|تعاون مشترك|لجنة مشتركة|اعتراف دبلوماسي|قرارات داعمة|جامعة الدول العربية|منظمة التعاون الإسلامي|دیپلماسی|تحریم|مذاکرات|سفیر|وزارت خارجه|הסכם|הפסקת אש|דיפלומטיה|משא ומתן|או"ם)/i,
  },
  {
    label: 'Security & Military',
    pattern:
      /\b(military|army|armed forces|defense|defence|missile|missiles|drone|drones|airstrike|airstrikes|strike|attack|explosion|blast|bombing|war|conflict|clashes|border|intelligence|espionage|nuclear|iaea|uranium|arms|weapons|naval|navy|fleet|deployment|hostage|hostages|prisoner|ceasefire|security|terrorism|militia|insurgent|blockade|siege|humanitarian crisis|police force)\b|(عسكري|جيش|القوات المسلحة|دفاع|وزارة الدفاع|صاروخ|صواريخ|مسيرة|طائرة مسيرة|غارة|قصف|هجوم|اعتداء|انفجار|تفجير|حرب|صراع|اشتباكات|حدود|مخابرات|استخبارات|نووي|يورانيوم|تسليح|أسلحة|بحرية|أسطول|رهائن|أسرى|أمني|أمن إقليمي|ميليشيا|حصار|قتيل|قتلى|جرحى|انتهاك|تهديد بالسلاح|موشک|پهپاد|نظامی|ارتش|دفاعی|هسته‌ای|امنیت|טילים|תקיפה|מלחמה|ביטחון|צבא|חטופים|כטב"ם)/i,
  },
];

// Economic, trade, energy, finance, and maritime signals
const ECONOMIC_ENERGY_TOPICS: SignalRule[] = [
  {
    label: 'Macroeconomy & Finance',
    pattern:
      /\b(economy|economic|macroeconomic|central bank|federal reserve|fed rate|interest rate|rate cut|rate hike|ecb|imf|world bank|inflation|recession|gdp|growth|sovereign debt|debt|bond|bonds|treasury|currency|dollar|euro|pound|exchange rate|devaluation|fiscal|budget|deficit|tax|subsidy|subsidies|privatization|investment|investor|fdi|sovereign wealth|stock market|equity|banking|credit rating|moody|fitch|s&p|gold price)\b|(اقتصاد|اقتصادي|اقتصادية|البنك المركزي|الفيدرالي|سعر الفائدة|الفائدة|التضخم|ركود|الناتج المحلي|صندوق النقد|البنك الدولي|ديون|دين خارجي|سندات|عملة|دولار|جنيه|سعر الصرف|موازنة|عجز|ضرائب|دعم|خصخصة|استثمار|استثماري|صندوق سيادي|بورصة|بنوك|تصنيف ائتماني|ذهب|أسواق المال|الأسواق الناشئة|اقتصادی|تورم|ارز|بودجه|بانک مرکزی|כלכלה|תקציב|אינפלציה|ריבית|בנק ישראל)/i,
  },
  {
    label: 'Energy & Commodities',
    pattern:
      /\b(oil|crude|brent|wti|opec|opec\+|gas|natural gas|lng|petroleum|energy|refinery|pipeline|oilfield|well|solar|renewable|electricity|power grid|fuel|diesel|petrochemical|wheat|grain|fertilizer|commodity|commodities|food security)\b|(نفط|نفطية|بئر نفطية|بترول|خام برنت|أوبك|غاز|شركة غاز|طاقة|كفاءة الطاقة|مصفاة|خط أنابيب|كهرباء|ربط كهربائي|وقود|قمح|حبوب|أسمدة|أمن غذائي|سلع استراتيجية|معادن|نفت|گاز|انرژی|پتروشیمی|נפט|גז|אנרגיה)/i,
  },
  {
    label: 'Trade, Industry & Maritime',
    pattern:
      /\b(trade|tariff|tariffs|customs|export|exports|import|imports|shipping|maritime|tanker|vessel|container|freight|port|ports|canal|logistics|supply chain|corridor|industrial|manufacturing|factory|infrastructure|airport|aviation|railway|telecom)\b|(تجارة|التجارة الدولية|تعرفة|جمارك|صادرات|واردات|شحن|ملاحة|ناقلة|سفينة|حاويات|ميناء|موانئ|قناة|لوجستي|سلاسل الإمداد|صناعي|التصنيع المحلي|مصنع|بنية تحتية|مطار|سكة حديد|منطقة اقتصادية|تجارت|صادرات|بندر|کشتیرانی|סחר|נמל|יצוא|תשתיות)/i,
  },
];

// Global developments outside MENA that have clear indirect political, economic, or strategic impact on MENA
const INDIRECT_GLOBAL_STRATEGIC_DRIVERS: SignalRule[] = [
  {
    label: 'Global Oil / Energy Markets',
    pattern:
      /\b(opec|opec\+|brent crude|crude oil|oil price|oil prices|oil market|oil output|global gas|lng market|energy prices|energy crisis|energy security|european gas)\b|(أوبك|أسعار النفط|خام برنت|سوق النفط|إنتاج النفط|الغاز المسال|أسعار الطاقة|أزمة الطاقة|أمن الطاقة)/i,
  },
  {
    label: 'Global Monetary Policy & Multilateral Finance',
    pattern:
      /\b(federal reserve|fed rate|fed chair|jerome powell|u\.s\. interest rate|us interest rate|european central bank|ecb rate|imf|international monetary fund|world bank|emerging markets|sovereign debt|us treasury yields|dollar index|global inflation|global recession|u\.s\. tariffs|us tariffs|trade war|brics|g7|g20|wto)\b|(الفيدرالي الأمريكي|الاحتياطي الفيدرالي|البنك المركزي الأوروبي|صندوق النقد الدولي|البنك الدولي|الأسواق الناشئة|الديون السيادية|الدولار الأمريكي|التضخم العالمي|الركود العالمي|الرسوم الجمركية الأمريكية|الحرب التجارية|مجموعة بريكس|مجموعة السبع|مجموعة العشرين|منظمة التجارة العالمية)/i,
  },
  {
    label: 'Global Food, Grain & Maritime Chokepoints',
    pattern:
      /\b(global shipping|container freight|maritime insurance|supply chain disruption|global wheat|grain corridor|black sea grain|global food prices|fao food)\b|(الشحن العالمي|التجارة العالمية|سلاسل الإمداد العالمية|أسعار القمح العالمية|ممر الحبوب|أسعار الغذاء العالمية)/i,
  },
  {
    label: 'Superpower Foreign Policy, Sanctions & International Law',
    pattern:
      /\b(un security council|united nations|icj|international court of justice|icc|international criminal court|nato|pentagon|u\.s\. state department|us foreign policy|white house foreign|u\.s\. sanctions|us sanctions|eu sanctions|russian sanctions|china-us|us-china|arms export|weapons embargo|nuclear treaty|iaea|global security)\b|(مجلس الأمن الدولي|الأمم المتحدة|محكمة العدل الدولية|المحكمة الجنائية الدولية|حلف الناتو|البنتاغون|الخارجية الأمريكية|العقوبات الأمريكية|العقوبات الأوروبية|حظر الأسلحة|الطاقة الذرية|توازن القوى|السياسة الخارجية الأمريكية|الصين وأمريكا|روسيا والغرب)/i,
  },
];

// Domestic non-strategic ceremonial or low-signal municipal items
const LOW_SIGNAL_CEREMONIAL_PATTERN =
  /(المدرسة المصرية اليابانية|احتفالية جامعة|اليوبيل الذهبي|توسعات معهد الأورام|مشروع رؤية.*السكني|مشروع «رؤية.*السكني|انطلقت الدراسة بالجامعة|مديرية التربية و التعليم)/i;

function matchRules(text: string, rules: SignalRule[]): string[] {
  const matched: string[] = [];
  for (const rule of rules) {
    if (rule.pattern.test(text)) {
      matched.push(rule.label);
    }
  }
  return matched;
}

/**
 * Evaluates whether a news item is political, economic, diplomatic, security, energy,
 * or strategic news that is directly OR indirectly related to the Middle East.
 */
export function evaluateNewsRelevance(input: RelevanceInput): RelevanceAssessment {
  const title = (input.title || '').trim();
  const description = (input.description || '').trim();
  const regionTag = (input.regionTag || '').trim();
  const combined = `${title} ${description} ${regionTag}`.trim();

  if (title.length < 8) {
    return {
      relevant: false,
      scope: 'excluded',
      reason: 'Title too short or boilerplate stub',
      matchedTopics: [],
      matchedRegions: [],
    };
  }

  // Reject bare social media page stubs without an actual news headline
  const titleWithoutFb = title
    .replace(/^facebook\s*[-–—]\s*/i, '')
    .replace(/\s*[-–—]\s*facebook$/i, '')
    .trim();
  if (
    (/(^facebook\s*[-–—]|[-–—]\s*facebook$)/i.test(title) &&
      titleWithoutFb.split(/\s+/).length <= 6 &&
      description.length < 120)
  ) {
    return {
      relevant: false,
      scope: 'excluded',
      reason: 'Social media page stub without substantive news report',
      matchedTopics: [],
      matchedRegions: [],
    };
  }

  // 1. Hard exclusion gate (sports, entertainment, consumer tech, unrelated foreign domestic incidents)
  const hardExclusions = matchRules(combined, HARD_EXCLUDE_PATTERNS);
  if (hardExclusions.length > 0) {
    return {
      relevant: false,
      scope: 'excluded',
      reason: `Excluded non-political/non-economic or unrelated category (${hardExclusions.join(', ')})`,
      matchedTopics: [],
      matchedRegions: [],
    };
  }

  // 2. Check substantive political / economic / energy / strategic topics
  const politicalHits = matchRules(combined, POLITICAL_STRATEGIC_TOPICS);
  const economicHits = matchRules(combined, ECONOMIC_ENERGY_TOPICS);
  const matchedTopics = [...politicalHits, ...economicHits];

  // 3. Check direct Middle East & MENA link
  const directRegions = matchRules(combined, DIRECT_MENA_PATTERNS);

  // Official MENA government & regional-body feeds get direct region attribution unless purely ceremonial local visit
  const isOfficialRegionalFeed =
    (input.sourceKind === 'government' || input.sourceKind === 'facebook_official') &&
    /egypt|cairo|cabinet|saudi|uae|emirates|jordan|lebanon|syria|iraq|oman|kuwait|yemen|iran|israel|gulf|arab league|gcc|oic|escwa|مصر|الوزراء|السعودية|الإمارات|الأردن|لبنان|سوريا|العراق|عمان|الكويت|اليمن|إيران|إسرائيل|الجامعة العربية|الخليج|التعاون الإسلامي|الإسكوا/i.test(
      `${input.sourceName || ''} ${combined}`
    );

  if (LOW_SIGNAL_CEREMONIAL_PATTERN.test(title)) {
    return {
      relevant: false,
      scope: 'excluded',
      reason: 'Local ceremonial/civic visit without broader political or economic policy impact',
      matchedTopics,
      matchedRegions: directRegions,
    };
  }

  if ((directRegions.length > 0 || isOfficialRegionalFeed) && matchedTopics.length > 0) {
    return {
      relevant: true,
      scope: 'direct_middle_east',
      reason: `Direct Middle East ${matchedTopics.join(' & ')} coverage`,
      matchedTopics,
      matchedRegions:
        directRegions.length > 0 ? directRegions : ['Middle East Official Portal'],
    };
  }

  // 4. Check indirect global developments with political, economic, or strategic consequences for MENA
  const indirectGlobalDrivers = matchRules(combined, INDIRECT_GLOBAL_STRATEGIC_DRIVERS);
  if (indirectGlobalDrivers.length > 0 && matchedTopics.length > 0) {
    return {
      relevant: true,
      scope: 'indirect_global_impact',
      reason: `International development with indirect MENA impact (${indirectGlobalDrivers.join(', ')})`,
      matchedTopics,
      matchedRegions: indirectGlobalDrivers,
    };
  }

  // 5. Exclude everything else (either non-political/economic OR unrelated foreign domestic news)
  if (directRegions.length > 0 && matchedTopics.length === 0) {
    return {
      relevant: false,
      scope: 'excluded',
      reason: 'Mentions region but lacks political, economic, security, or strategic substance',
      matchedTopics: [],
      matchedRegions: directRegions,
    };
  }

  return {
    relevant: false,
    scope: 'excluded',
    reason:
      matchedTopics.length > 0
        ? 'Foreign domestic item with no direct or indirect strategic/economic consequence for the Middle East'
        : 'Unrelated topic outside Middle East political and economic scope',
    matchedTopics,
    matchedRegions: [],
  };
}

export function filterRelevantScrapedItems(items: ScrapedFeedItem[]): {
  relevant: ScrapedFeedItem[];
  excluded: ScrapedFeedItem[];
} {
  const relevant: ScrapedFeedItem[] = [];
  const excluded: ScrapedFeedItem[] = [];

  for (const item of items) {
    const assessment =
      item.relevance ??
      evaluateNewsRelevance({
        title: item.title,
        description: item.description,
        sourceName: item.sourceName,
        sourceKind: item.sourceKind,
      });
    const annotated: ScrapedFeedItem = {
      ...item,
      relevance: assessment,
    };
    if (assessment.relevant) {
      relevant.push(annotated);
    } else {
      excluded.push(annotated);
    }
  }

  return { relevant, excluded };
}

export function isSynthesizedArticleRelevant(article: NewsArticle): RelevanceAssessment {
  const primaryKind = article.references[0]?.kind;
  const primarySource = article.references[0]?.sourceName;
  return evaluateNewsRelevance({
    title: `${article.headlineEn} ${article.headlineAr}`,
    description: `${article.summaryEn} ${article.summaryAr} ${article.priorityReason}`,
    regionTag: article.regionTag,
    category: article.category,
    sourceName: primarySource,
    sourceKind: primaryKind,
  });
}
