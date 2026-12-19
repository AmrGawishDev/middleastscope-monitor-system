import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Mashreq Desk — Middle East Newsroom & Instagram Studio',
  description:
    'Middle East newsroom desk that monitors official government pages and regional news outlets, prioritizes breaking developments with source citations, sends Telegram briefings, and designs on-demand Instagram single and carousel posts.',
  openGraph: {
    title: 'Mashreq Desk — Middle East Newsroom & Instagram Studio',
    description:
      'Prioritized Middle East & Egypt newsroom desk with verified source citations, Telegram bot briefings, scheduled sweeps, and on-demand Instagram carousel generation.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Mashreq Desk — Middle East Newsroom & Instagram Studio',
    description:
      'Prioritized Middle East & Egypt newsroom desk with verified source citations, Telegram bot briefings, scheduled sweeps, and on-demand Instagram carousel generation.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,500;0,600;0,700;1,400&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        suppressHydrationWarning
        className="bg-[#FAF8F4] text-[#181614] antialiased selection:bg-[#9F1239]/15 selection:text-[#181614]"
      >
        {children}
      </body>
    </html>
  );
}
