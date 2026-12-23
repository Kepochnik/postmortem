// What the front page and the tools have in common: the foot of the page and the way to the site's code.
import type { SiteConfig } from '../../shared/types.ts';
import { makerHtml } from './maker.ts';

const MARK =
  'M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-1.95c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z';
export const githubMark = `<svg class="ghm" viewBox="0 0 24 24" aria-hidden="true"><path d="${MARK}"/></svg>`;

// Where the code can be read, '' when the site was set up without it.
export const repoOf = (cfg: SiteConfig) => (/^https:\/\/[\w./-]+$/.test(cfg.repo ?? '') ? cfg.repo! : '');
// A link to the code, or to a file in it.
export const codeLink = (cfg: SiteConfig, label: string, cls = 'tlink', file = '') =>
  repoOf(cfg) ? `<a class="${cls}" target="_blank" rel="noopener" href="${repoOf(cfg)}${file ? `/blob/main/${file}` : ''}">${label}</a>` : '';
export const codeButton = (cfg: SiteConfig) => codeLink(cfg, `${githubMark}<span>Code</span>`, 'tlink ghl');

export const footHtml = (cfg: SiteConfig) => `<footer class="foot">
  <a class="logo" href="/" data-nav>postmortem</a>
  <span>Your posts are read in your browser, and the site is not affiliated with X Corp</span>
  <a class="tlink" href="/tools" data-nav>Tools</a>
  <button class="tlink" data-privacy>Privacy</button>
  ${codeLink(cfg, `${githubMark}<span>Code on GitHub</span>`, 'tlink ghl')}
  ${makerHtml(cfg.promo)}
</footer>`;
