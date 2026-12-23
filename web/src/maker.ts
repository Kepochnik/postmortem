// Who made the site: picture, handle and a Follow button, in the landing header and footer and beside
// the report on wide screens. The picture is the one the server keeps for that handle's report (the
// showcase); without it the first letter shows.
export function makerHtml(promo: string, extra = ''): string {
  const who = promo.replace(/[^A-Za-z0-9_]/g, '');
  return `<div class="maker${extra ? ' ' + extra : ''}">
    <a class="mk-who" target="_blank" rel="noopener" aria-label="Made by @${who}" href="https://x.com/${who}">
      <span class="mk-av">${who.charAt(0).toUpperCase()}<img src="/api/avatar/${who.toLowerCase()}" alt="" onerror="this.remove()" /></span>
      <span class="mk-t"><small>Made by</small><b>@${who}</b></span>
    </a>
    <a class="mk-f" target="_blank" rel="noopener" href="https://x.com/intent/follow?screen_name=${who}">Follow</a>
  </div>`;
}
