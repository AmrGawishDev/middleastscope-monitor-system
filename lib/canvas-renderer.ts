import type {
  InstagramAspect,
  InstagramSlide,
  InstagramTheme,
  LanguageMode,
} from './types';

export interface RenderSlideOptions {
  slide: InstagramSlide;
  slideIndex: number;
  totalSlides: number;
  aspect: InstagramAspect;
  theme: InstagramTheme;
  language: LanguageMode;
  pageHandle: string;
  backgroundImage?: string;
  getAuthToken?: () => Promise<string | null>;
}

interface ThemePalette {
  bg: string;
  bgSecondary: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  divider: string;
  subtleGrid: string;
  coverOverlayTop: string;
  coverOverlayBottom: string;
}

const THEME_PALETTES: Record<InstagramTheme, ThemePalette> = {
  'broadsheet-ink': {
    bg: '#0F172A',
    bgSecondary: '#162033',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    accent: '#E11D48',
    divider: 'rgba(248, 250, 252, 0.18)',
    subtleGrid: 'rgba(248, 250, 252, 0.04)',
    coverOverlayTop: 'rgba(15, 23, 42, 0.35)',
    coverOverlayBottom: 'rgba(15, 23, 42, 0.94)',
  },
  'alabaster-press': {
    bg: '#F8FAFC',
    bgSecondary: '#EEF2F6',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    accent: '#BE123C',
    divider: 'rgba(15, 23, 42, 0.14)',
    subtleGrid: 'rgba(15, 23, 42, 0.035)',
    coverOverlayTop: 'rgba(15, 23, 42, 0.30)',
    coverOverlayBottom: 'rgba(15, 23, 42, 0.92)',
  },
  'crimson-breaking': {
    bg: '#7F1D1D',
    bgSecondary: '#5C1111',
    textPrimary: '#FFFDF9',
    textSecondary: '#FECDD3',
    accent: '#F59E0B',
    divider: 'rgba(255, 253, 249, 0.22)',
    subtleGrid: 'rgba(255, 253, 249, 0.045)',
    coverOverlayTop: 'rgba(69, 10, 10, 0.42)',
    coverOverlayBottom: 'rgba(42, 6, 6, 0.95)',
  },
};

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (lines.length < maxLines) lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          if (lines.length >= maxLines) return lines;
        }
        current = word;
      }
    }
    if (current && lines.length < maxLines) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  return lines.slice(0, maxLines);
}

function resolveCanvasImageSrc(src?: string): string {
  if (!src) return '';
  const trimmed = src.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/') || trimmed.startsWith('/api/image-proxy')) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

async function loadImage(
  src?: string,
  getAuthToken?: () => Promise<string | null>
): Promise<{ img: HTMLImageElement; objectUrl?: string } | null> {
  const resolved = resolveCanvasImageSrc(src);
  if (!resolved) return null;

  let loadSrc = resolved;
  let objectUrl: string | undefined;

  if (resolved.startsWith('/api/image-proxy')) {
    try {
      const token = getAuthToken ? await getAuthToken() : null;
      const res = await fetch(resolved, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      objectUrl = URL.createObjectURL(blob);
      loadSrc = objectUrl;
    } catch {
      return null;
    }
  }

  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = loadSrc;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number
) {
  const imgRatio = img.width / img.height;
  const canvasRatio = w / h;
  let drawW = w;
  let drawH = h;
  let offsetX = 0;
  let offsetY = 0;

  if (imgRatio > canvasRatio) {
    drawH = h;
    drawW = h * imgRatio;
    offsetX = (w - drawW) / 2;
  } else {
    drawW = w;
    drawH = w / imgRatio;
    offsetY = (h - drawH) / 2;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

export async function renderInstagramSlideToCanvas(
  canvas: HTMLCanvasElement,
  options: RenderSlideOptions
): Promise<void> {
  const width = 1080;
  const height = options.aspect === 'portrait' ? 1350 : 1080;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const palette = THEME_PALETTES[options.theme];
  const isAr = options.language === 'ar';
  const isCover = options.slide.role === 'cover';
  const padX = 84;
  const contentWidth = width - padX * 2;
  const alignX = isAr ? width - padX : padX;

  ctx.save();
  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.textBaseline = 'top';

  // Background fill
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  let hasPhotoBackdrop = false;

  if (isCover) {
    const loaded = await loadImage(options.backgroundImage, options.getAuthToken);
    if (loaded) {
      hasPhotoBackdrop = true;
      drawCoverImage(ctx, loaded.img, width, height);
      if (loaded.objectUrl) {
        URL.revokeObjectURL(loaded.objectUrl);
      }
      const scrim = ctx.createLinearGradient(0, 0, 0, height);
      scrim.addColorStop(0, palette.coverOverlayTop);
      scrim.addColorStop(0.42, 'rgba(15, 23, 42, 0.58)');
      scrim.addColorStop(1, palette.coverOverlayBottom);
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
    } else {
      // Production typographic editorial cover (clean grid & tonal masthead, zero stock/demo photos)
      ctx.fillStyle = palette.bgSecondary;
      ctx.fillRect(0, 0, width, 152);

      // Subtle architectural vertical hairline grid
      ctx.strokeStyle = palette.subtleGrid;
      ctx.lineWidth = 1.5;
      for (let x = padX; x <= width - padX; x += contentWidth / 4) {
        ctx.beginPath();
        ctx.moveTo(x, 152);
        ctx.lineTo(x, height - 118);
        ctx.stroke();
      }
      // Subtle top accent rule
      ctx.fillStyle = palette.accent;
      ctx.fillRect(0, 0, width, 10);
    }
  } else {
    ctx.fillStyle = palette.bgSecondary;
    ctx.fillRect(0, 0, width, 152);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, 0, width, 6);
  }

  const fgPrimary = hasPhotoBackdrop ? '#F8FAFC' : palette.textPrimary;
  const fgSecondary = hasPhotoBackdrop ? '#E2E8F0' : palette.textSecondary;
  const ruleColor = hasPhotoBackdrop ? 'rgba(248, 250, 252, 0.25)' : palette.divider;
  const displayFont = isAr
    ? '"IBM Plex Sans Arabic", "Cairo", system-ui, sans-serif'
    : '"Playfair Display", Georgia, serif';
  const bodyFont = isAr
    ? '"IBM Plex Sans Arabic", "Cairo", system-ui, sans-serif'
    : '"Plus Jakarta Sans", system-ui, sans-serif';
  const monoFont = '"IBM Plex Mono", monospace';

  // Top editorial header bar
  ctx.fillStyle = fgPrimary;
  ctx.font = `600 28px ${bodyFont}`;
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.fillText(options.pageHandle || '@mashreq.desk', alignX, 62);

  // Slide counter on opposite corner
  ctx.font = `500 26px ${monoFont}`;
  ctx.fillStyle = fgSecondary;
  ctx.textAlign = isAr ? 'left' : 'right';
  const counterLabel =
    options.totalSlides > 1
      ? `${String(options.slideIndex + 1).padStart(2, '0')} / ${String(options.totalSlides).padStart(2, '0')}`
      : 'NEWS BRIEF';
  ctx.fillText(counterLabel, isAr ? padX : width - padX, 64);

  // Top hairline divider
  ctx.strokeStyle = ruleColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, 130);
  ctx.lineTo(width - padX, 130);
  ctx.stroke();

  // Reset alignment for body
  ctx.textAlign = isAr ? 'right' : 'left';

  if (isCover && hasPhotoBackdrop) {
    // Photo-backed cover: anchor typography in lower half over gradient scrim
    const startY = options.aspect === 'portrait' ? 590 : 410;

    ctx.fillStyle = palette.accent;
    ctx.fillRect(isAr ? width - padX - 96 : padX, startY - 36, 96, 6);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = `600 28px ${bodyFont}`;
    ctx.fillText(options.slide.kicker, alignX, startY);

    ctx.fillStyle = fgPrimary;
    const headlineSize = isAr ? 62 : 66;
    const headlineLeading = isAr ? 84 : 80;
    ctx.font = `700 ${headlineSize}px ${displayFont}`;
    const headlineLines = wrapTextLines(ctx, options.slide.headline, contentWidth, 4);
    let cursorY = startY + 56;
    for (const line of headlineLines) {
      ctx.fillText(line, alignX, cursorY);
      cursorY += headlineLeading;
    }

    cursorY += 24;
    ctx.fillStyle = fgSecondary;
    ctx.font = `400 32px ${bodyFont}`;
    const bodyLines = wrapTextLines(ctx, options.slide.body, contentWidth, 3);
    for (const line of bodyLines) {
      ctx.fillText(line, alignX, cursorY);
      cursorY += 46;
    }
  } else if (isCover) {
    // Typographic editorial cover (centered-vertical authority layout when no photo is attached)
    const startY = options.aspect === 'portrait' ? 270 : 210;

    ctx.fillStyle = palette.accent;
    ctx.fillRect(isAr ? width - padX - 110 : padX, startY, 110, 7);

    ctx.fillStyle = palette.accent;
    ctx.font = `600 30px ${bodyFont}`;
    ctx.fillText(options.slide.kicker, alignX, startY + 34);

    ctx.fillStyle = fgPrimary;
    const headlineSize = isAr ? 68 : 74;
    const headlineLeading = isAr ? 94 : 88;
    ctx.font = `700 ${headlineSize}px ${displayFont}`;
    const headlineLines = wrapTextLines(ctx, options.slide.headline, contentWidth, 5);
    let cursorY = startY + 98;
    for (const line of headlineLines) {
      ctx.fillText(line, alignX, cursorY);
      cursorY += headlineLeading;
    }

    cursorY += 28;
    ctx.strokeStyle = ruleColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, cursorY);
    ctx.lineTo(width - padX, cursorY);
    ctx.stroke();

    cursorY += 40;
    ctx.fillStyle = fgSecondary;
    ctx.font = `400 36px ${bodyFont}`;
    const bodyLines = wrapTextLines(ctx, options.slide.body, contentWidth, 4);
    for (const line of bodyLines) {
      ctx.fillText(line, alignX, cursorY);
      cursorY += 54;
    }
  } else {
    // Inner / Sources slide
    const startY = 230;

    ctx.fillStyle = palette.accent;
    ctx.font = `600 28px ${bodyFont}`;
    ctx.fillText(options.slide.kicker, alignX, startY);

    ctx.fillStyle = fgPrimary;
    const headingSize = isAr ? 56 : 60;
    const headingLeading = isAr ? 76 : 74;
    ctx.font = `700 ${headingSize}px ${displayFont}`;
    const titleLines = wrapTextLines(ctx, options.slide.headline, contentWidth, 3);
    let cursorY = startY + 62;
    for (const line of titleLines) {
      ctx.fillText(line, alignX, cursorY);
      cursorY += headingLeading;
    }

    cursorY += 20;
    ctx.strokeStyle = ruleColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, cursorY);
    ctx.lineTo(width - padX, cursorY);
    ctx.stroke();

    cursorY += 48;
    ctx.fillStyle = fgSecondary;
    const bodySize = options.slide.role === 'sources' ? 32 : 38;
    const bodyLeading = options.slide.role === 'sources' ? 54 : 60;
    ctx.font = `400 ${bodySize}px ${bodyFont}`;
    const bodyLines = wrapTextLines(ctx, options.slide.body, contentWidth, 10);
    for (const line of bodyLines) {
      ctx.fillText(line, alignX, cursorY);
      cursorY += bodyLeading;
    }
  }

  // Footer hairline & attribution
  const footerY = height - 118;
  ctx.strokeStyle = ruleColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, footerY);
  ctx.lineTo(width - padX, footerY);
  ctx.stroke();

  ctx.fillStyle = fgSecondary;
  ctx.font = `500 26px ${bodyFont}`;
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.fillText(options.slide.footerNote, alignX, footerY + 34);

  if (options.totalSlides > 1) {
    const segW = 28;
    const segGap = 10;
    const totalW = options.totalSlides * segW + (options.totalSlides - 1) * segGap;
    const startSegX = isAr ? padX : width - padX - totalW;
    for (let i = 0; i < options.totalSlides; i++) {
      ctx.fillStyle =
        i === options.slideIndex
          ? palette.accent
          : hasPhotoBackdrop
            ? 'rgba(248,250,252,0.32)'
            : ruleColor;
      ctx.fillRect(startSegX + i * (segW + segGap), footerY + 44, segW, 6);
    }
  }

  ctx.restore();
}
