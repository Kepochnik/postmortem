// The Postmortem collector. It runs as a bookmark on x.com, inside the visitor's own session.
// It opens the profile's Replies tab, keeps scrolling, and keeps a copy of the posts X sends to
// the page anyway. Nothing leaves the browser until the visitor presses the button at the end;
// then the posts go straight to the Postmortem tab (or into a file to drop there).
// It sends nothing anywhere else: the posts can leave this page only through send() and save() below.
// Kept deliberately dumb: all interpretation of the data happens on the site.
// X serves two kinds of page now. The classic one keeps a post's fields under `legacy`. The new one,
// rolled out account by account since late 2026, keeps them under `details` and `counts`, asks with
// fetch, and puts the first screen of data into the page itself. Both are read here.
(function () {
  var SITE = '__SITE__';
  var YEAR = +'__YEAR__';
  if (!/(^|\.)(x|twitter)\.com$/.test(location.hostname)) return alert('Open x.com first, then press this bookmark there');
  if (window.__pm) return;
  window.__pm = 1;

  var from = Date.UTC(YEAR, 0, 1) - 14 * 36e5;
  var seen = {};
  var tweets = [];
  var user = null;
  var userKeys = 0;
  var handle = '';
  var older = 0;
  var oldest = Date.now();
  var lastNew = Date.now();
  var done = false;
  var faces = {};
  var nFaces = 0;
  // X's limit on reading, from its answers to the requests for this profile's posts
  var limited = false; // it answered "too many requests"
  var limitedUntil = 0; // and said when it lets this account read again, if it said
  var pauseUntil = 0; // it said only a couple of requests are left until then
  var gap = 60000; // when it does not say, wait this long before trying again, longer each time
  // for "copy diagnostics": what came in and what the page shows, with nobody's posts or names
  var ops = {};
  var shapes = {};
  var nShapes = 0;
  var seenPosts = 0;
  var fromData = 0;
  var fromPage = 0;
  var ssr = 0;
  var retries = 0;
  var waited = 0;
  var inner = null;

  function addFace(sn, pic, page) {
    sn = String(sn || '').toLowerCase();
    pic = String(pic || '');
    if (!/^[a-z0-9_]{1,15}$/.test(sn) || faces[sn] || nFaces >= 5000 || !/^https:\/\/[a-z0-9.-]+\.twimg\.com\//i.test(pic)) return;
    faces[sn] = pic;
    nFaces++;
    if (page) fromPage++;
    else fromData++;
  }
  function num(v) {
    var n = parseInt(v, 10);
    return isFinite(n) ? n : -1;
  }
  function opName(url) {
    var m = /\/graphql\/[^/?]+\/(\w+)/.exec(url);
    return m ? m[1] : '';
  }
  function clock(t) {
    var d = new Date(t);
    var s = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return new Date(Date.now()).toDateString() === d.toDateString() ? s : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + s;
  }
  // Every answer to a GraphQL request: its status, and the reading limit X reports with it.
  function note(url, status, header, via) {
    var name = opName(url);
    if (!name) return;
    var op = ops[name] || (ops[name] = { n: 0, s: {}, via: via });
    op.n++;
    op.s[status] = (op.s[status] || 0) + 1;
    var left = num(header('x-rate-limit-remaining'));
    var reset = num(header('x-rate-limit-reset')) * 1000;
    if (left >= 0) op.left = left;
    if (reset > 0) op.reset = Math.round((reset - Date.now()) / 1000);
    // only the requests for this profile's posts decide whether to wait
    if (!/Tweets|Timeline/.test(name) || /Media|Photo|Video|Highlight|Home|Like|Bookmark|Search/.test(name)) return;
    if (status === 429) {
      limited = true;
      limitedUntil = reset > Date.now() ? reset : 0;
    } else if (status < 300) {
      limited = false;
      gap = 60000;
      pauseUntil = left >= 0 && left <= 2 && reset > Date.now() ? reset : 0;
    }
  }

  // ---- keep what the page receives ----
  function nameOf(u) {
    return String((u && ((u.core && u.core.screen_name) || (u.legacy && u.legacy.screen_name) || u.screen_name)) || '');
  }
  // the profile picture, wherever this kind of page keeps it
  function picOf(u, d) {
    d = d || 0;
    var p = !d && ((u.avatar && u.avatar.image_url) || (u.legacy && u.legacy.profile_image_url_https));
    if (p) return p;
    for (var k in u) {
      var v = u[k];
      if (typeof v === 'string' && /^https:\/\/pbs\.twimg\.com\/profile_images\//.test(v)) return v;
      if (v && typeof v === 'object' && !v.rest_id && d < 3) {
        var q = picOf(v, d + 1);
        if (q) return q;
      }
    }
    return '';
  }
  function isPost(o) {
    return (o.legacy && typeof o.legacy.full_text === 'string') || (o.details && typeof o.details.full_text === 'string');
  }
  function isUser(o) {
    return o.__typename === 'User' || (o.legacy && o.legacy.followers_count !== undefined) || !!(o.core && o.core.screen_name);
  }
  function found(o) {
    if (isPost(o)) {
      seenPosts++;
      take(o);
    } else if (isUser(o)) meet(o);
  }
  function walk(o, depth) {
    if (!o || typeof o !== 'object' || depth > 40) return;
    if (Array.isArray(o)) {
      for (var i = 0; i < o.length; i++) walk(o[i], depth + 1);
      return;
    }
    if (o.rest_id) found(o);
    for (var k in o) if (k !== 'legacy') walk(o[k], depth + 1);
  }
  // Someone X sent along: their picture goes to the circle. For the profile itself, keep the fullest copy.
  function meet(u) {
    var sn = nameOf(u).toLowerCase();
    if (!sn) return;
    if (sn === handle.toLowerCase()) {
      var n = 0;
      for (var k in u) n++;
      if (!user || n >= userKeys) {
        userKeys = n;
        var full = u.legacy && u.legacy.followers_count !== undefined;
        var v = u.verification || {};
        user = { id: u.rest_id, legacy: u.legacy || {}, core: u.core || null, avatar: u.avatar || null, pic: picOf(u), verified: !!(u.is_blue_verified || v.is_blue_verified || v.verified), raw: full ? null : slim(u, 0) };
        shapes.me = skel(u, 0, 1, '');
      }
    } else if (!shapes.user) shapes.user = skel(u, 0, 1, '');
    addFace(sn, picOf(u));
  }
  function take(o) {
    if (seen[o.rest_id]) return;
    var u = o.core && o.core.user_results && o.core.user_results.result;
    var sn = nameOf(u);
    if (sn && handle && sn.toLowerCase() !== handle.toLowerCase()) return;
    seen[o.rest_id] = 1;
    var L = o.legacy && typeof o.legacy.full_text === 'string' ? o.legacy : null;
    var d = o.details || {};
    var t = L ? Date.parse(L.created_at) : +d.created_at_ms || Date.parse(d.created_at);
    if (t < from) return void older++;
    if (t < oldest) oldest = t;
    if (!shapes.post) shapes.post = skel(o, 0, 1, '');
    if (L) {
      var long = o.note_tweet && o.note_tweet.note_tweet_results && o.note_tweet.note_tweet_results.result;
      var c = {};
      for (var k in L) if (k !== 'extended_entities' && k !== 'retweeted_status_result') c[k] = L[k];
      tweets.push({ id: o.rest_id, user: sn, legacy: c, views: o.views || null, note: long ? long.text : null, rt: !!L.retweeted_status_result });
    } else tweets.push({ id: o.rest_id, user: sn, relay: slim(o, 0), rt: !!(o.retweeted_tweet_results && o.retweeted_tweet_results.result) });
    lastNew = Date.now();
  }
  // A copy small enough to send: the posts and people inside a post shrink to their id and name.
  function slim(o, d) {
    if (!o || typeof o !== 'object') return o;
    if (d && o.rest_id) return { rest_id: o.rest_id, screen_name: nameOf(o) || undefined };
    if (d > 6) return null;
    var c = Array.isArray(o) ? [] : {};
    var n = 0;
    for (var k in o) {
      if (++n > 80) break;
      if (!/^(media_entities2|extended_entities|card|unified_card|edit_control|previous_counts)$/.test(k)) c[k] = slim(o[k], d + 1);
    }
    return c;
  }
  // The layout of an answer, for "copy diagnostics": field names and value types, never the values.
  function skel(o, d, root, key) {
    if (o === null || o === undefined) return 0;
    if (typeof o === 'string') return /^(__typename|type|kind)$/.test(key) && /^[A-Za-z][\w.]{0,40}$/.test(o) ? o : /^https:\/\/pbs\.twimg\.com\/profile_images\//.test(o) ? 'pic' : 's';
    if (typeof o !== 'object') return typeof o === 'number' ? 'n' : typeof o === 'boolean' ? 'b' : '?';
    if (o.rest_id && !root) return '<' + (/^\w{1,40}$/.test(o.__typename) ? o.__typename : 'item') + '>';
    if (d > 10) return '…';
    if (Array.isArray(o)) return o.length ? [skel(o[0], d + 1, 0, ''), o.length] : [];
    var r = {};
    var n = 0;
    for (var k in o) {
      if (++n > 60) {
        r['…'] = 1;
        break;
      }
      r[/^[a-z_$][\w$]{0,40}$/.test(k) ? k : '#'] = skel(o[k], d + 1, 0, k);
    }
    return r;
  }
  function feedObj(url, j) {
    if (done || !j || typeof j !== 'object') return;
    var name = opName(url) || url;
    if (!shapes['op:' + name] && nShapes < 8 && /User|Tweet|Timeline|Profile|ssr/i.test(name)) {
      nShapes++;
      shapes['op:' + name] = skel(j, 0, 0, '');
    }
    var before = seenPosts;
    walk(j, 0);
    var op = ops[name];
    if (op && seenPosts > before) op.posts = (op.posts || 0) + seenPosts - before;
  }
  function feed(url, text) {
    if (done) return;
    var j = null;
    try {
      j = JSON.parse(text);
    } catch (e) {}
    if (j) return feedObj(url, j);
    // an answer in parts: one JSON object per line, as in multipart answers and event streams
    var lines = String(text).split(/\r?\n/);
    var got = 0;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].replace(/^data:\s*/, '');
      if (l.charAt(0) !== '{') continue;
      try {
        feedObj(url, JSON.parse(l));
        got++;
      } catch (e) {}
    }
    var op = ops[opName(url)];
    if (op) op[got ? 'parts' : 'bad'] = (op[got ? 'parts' : 'bad'] || 0) + 1;
  }
  var open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, url) {
    var u = String(url || '');
    if (/\/graphql\//.test(u)) {
      this.addEventListener('load', function () {
        var x = this;
        try {
          note(u, x.status, function (h) {
            try {
              return x.getResponseHeader(h);
            } catch (e) {
              return null;
            }
          }, 'x');
          var t = x.responseType;
          if (t === '' || t === 'text') feed(u, x.responseText);
          else if (t === 'json') feedObj(u, x.response);
          else if (t === 'arraybuffer' && x.response) feed(u, new TextDecoder().decode(x.response));
          else if (t === 'blob' && x.response) x.response.text().then(function (s) { feed(u, s); }, function () {});
        } catch (e) {}
      });
    }
    return open.apply(this, arguments);
  };
  var f0 = window.fetch;
  window.fetch = function (a) {
    var url = String((a && a.url) || a || ''); // a string, a URL or a Request
    var p = f0.apply(window, arguments);
    if (!/\/graphql\//.test(url)) return p;
    return p.then(function (r) {
      try {
        note(url, r.status, function (h) {
          return r.headers ? r.headers.get(h) : null;
        }, 'f');
        r.clone().text().then(function (t) { feed(url, t); }, function () {});
      } catch (e) {}
      return r;
    });
  };
  // The new page carries the first screen of data inside itself ($R) instead of asking for it.
  function readPage() {
    var stack = [window.$R, window.$_TSR];
    var met = typeof WeakSet === 'function' ? new WeakSet() : null;
    for (var n = 0; stack.length && n < 40000; n++) {
      var o = stack.pop();
      if (!o || typeof o !== 'object' || o === window || (met && met.has(o)) || (typeof Node === 'function' && o instanceof Node)) continue;
      if (met) met.add(o);
      if (o.rest_id) found(o);
      var keys = [];
      try {
        keys = Object.keys(o);
      } catch (e) {}
      for (var i = 0; i < keys.length && i < 5000; i++) {
        var v = null;
        try {
          v = o[keys[i]];
        } catch (e) {}
        if (typeof v === 'string' && v.charAt(0) === '{' && v.indexOf('"rest_id"') > 0) {
          ssr++;
          feed('ssr', v);
        } else if (v && typeof v === 'object') stack.push(v);
      }
    }
  }

  // ---- the panel ----
  function el(tag, css, text) {
    var e = document.createElement(tag);
    e.style.cssText = css;
    if (text) e.textContent = text;
    return e;
  }
  var box = el('div', 'position:fixed;z-index:2147483647;right:18px;bottom:18px;width:330px;background:#0B0B0C;color:#fff;border-radius:24px;box-shadow:0 20px 60px rgba(0,0,0,.5),0 0 0 1px rgba(255,255,255,.14);padding:20px;font:500 14px/1.4 system-ui,-apple-system,Segoe UI,sans-serif');
  var title = el('div', 'font:800 15px/1 system-ui,sans-serif;letter-spacing:-.02em;opacity:.7', 'postmortem');
  var count = el('div', 'font:800 60px/1 system-ui,sans-serif;margin:14px 0 2px;letter-spacing:-.04em', '0');
  var sub = el('div', 'font-size:13px;font-weight:600;opacity:.6', 'posts collected');
  var line = el('div', 'margin:12px 0;min-height:38px', 'Opening the profile…');
  var btn = el('button', 'display:block;width:100%;border:0;border-radius:999px;background:rgba(255,255,255,.14);color:#fff;font:700 15px/1 system-ui,sans-serif;padding:15px 8px;cursor:pointer', 'Stop and build my report');
  var alt = el('button', 'display:none;width:100%;margin-top:8px;border:0;background:none;color:#fff;opacity:.6;text-decoration:underline;font:inherit;font-size:12px;cursor:pointer', 'or save it as a file');
  var diag = el('button', 'display:block;width:100%;margin-top:6px;border:0;background:none;color:#fff;opacity:.45;font:inherit;font-size:12px;cursor:pointer', 'copy diagnostics');
  box.append(title, count, sub, line, btn, alt, diag);
  document.body.appendChild(box);
  btn.onclick = function () {
    if (!done) return finish('Stopped');
    send();
  };
  alt.onclick = save;
  diag.onclick = function () {
    var text = JSON.stringify(details());
    var show = function () {
      window.prompt('Copy this and send it to the author of the site:', text);
    };
    try {
      navigator.clipboard.writeText(text).then(function () {
        diag.textContent = 'diagnostics copied';
      }, show);
    } catch (e) {
      show();
    }
  };

  // The pictures go along with the posts; the site keeps only the people your posts talk to.
  function payload() {
    return { pm: 'data', v: 3, year: YEAR, handle: handle, user: user, tweets: tweets, partial: older < 5, faces: faces };
  }
  // Whose avatar this is: X marks the box with the handle, and the picture links to the profile.
  function handleOf(e) {
    var box = e.closest && e.closest('[data-testid^="UserAvatar-Container-"]');
    if (box) return String(box.getAttribute('data-testid') || '').slice(21);
    var a = e.closest && e.closest('a[href]');
    var m = a && /^\/([A-Za-z0-9_]{1,15})\/?$/.exec(a.getAttribute('href') || '');
    return m && !RESERVED.test(m[1]) ? m[1] : '';
  }
  // The same pictures as X draws them on the page, in case its data changes shape.
  function scanFaces() {
    var imgs = document.querySelectorAll('img[src*="/profile_images/"]');
    for (var i = 0; i < imgs.length; i++) addFace(handleOf(imgs[i]), imgs[i].getAttribute('src'), true);
    var bg = document.querySelectorAll('[style*="profile_images"]');
    for (var j = 0; j < bg.length; j++) {
      var m = /url\(["']?([^"')]+)/.exec(bg[j].getAttribute('style') || '');
      if (m) addFace(handleOf(bg[j]), m[1], true);
    }
  }
  // X's own "Something went wrong" under the timeline comes with a Retry button.
  function xError() {
    var bs = document.querySelectorAll('[role="button"], button');
    for (var i = 0; i < bs.length; i++) if (/^\s*(retry|try again|повторить|попробовать ещё раз|reintentar|réessayer|erneut versuchen|riprova|tentar novamente)\s*$/i.test(bs[i].textContent || '')) return bs[i];
    return null;
  }
  function details() {
    var imgs = document.querySelectorAll('img[src*="/profile_images/"]');
    var linked = 0;
    for (var i = 0; i < imgs.length; i++) if (handleOf(imgs[i])) linked++;
    var now = Date.now();
    return {
      v: 4,
      sec: Math.round((now - started) / 1000),
      waited: Math.round(waited / 1000),
      step: step,
      page: location.pathname.replace(/^\/[^/]+/, '/*'),
      ops: ops,
      seen: seenPosts,
      kept: tweets.length,
      older: older,
      user: user ? (user.raw ? 'new' : 'classic') : false,
      faces: { data: fromData, page: fromPage },
      ssr: ssr,
      roots: [typeof window.$R, typeof window.$_TSR],
      imgs: imgs.length,
      linked: linked,
      articles: document.querySelectorAll('article').length,
      scroll: [Math.round(window.scrollY || 0), document.documentElement.scrollHeight, inner ? 1 : 0],
      xError: !!xError(),
      retries: retries,
      limit: limited ? (limitedUntil ? Math.round((limitedUntil - now) / 60000) + 'min' : '?') : pauseUntil > now ? 'pause' : 0,
      shapes: shapes,
    };
  }
  function people() {
    return 'posts collected · pictures of ' + nFaces.toLocaleString('en-US') + ' people';
  }
  function save() {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(payload())], { type: 'application/json' }));
    a.download = 'postmortem-' + (handle || 'x') + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    line.textContent = 'Saved, now drop that file on ' + SITE.replace(/^https?:\/\//, '') + ' to see the report';
  }
  // The report tab says "ready" when it has loaded; if it never does (blocked pop-up), fall back to a file.
  function send() {
    var w = window.open(SITE + '/?collect=1', '_blank');
    var ok = false;
    function onMsg(e) {
      if (e.origin !== SITE || !e.data || e.data.pm !== 'ready') return;
      ok = true;
      e.source.postMessage(payload(), SITE);
      line.textContent = 'Your report is open in the other tab';
      window.removeEventListener('message', onMsg);
    }
    window.addEventListener('message', onMsg);
    setTimeout(function () {
      if (ok) return;
      line.textContent = w ? 'The report tab did not answer, so we are saving a file instead' : 'The pop-up was blocked, so we are saving a file instead';
      save();
    }, 9000);
  }
  function finish(why, keep) {
    if (done) return;
    done = true;
    clearInterval(timer);
    scanFaces();
    count.textContent = tweets.length.toLocaleString('en-US');
    sub.textContent = people();
    line.textContent = tweets.length || keep ? why : 'Nothing was collected, so reload the page and press the bookmark again';
    btn.textContent = 'Open my report';
    btn.style.background = '#FF3B1F';
    btn.style.color = '#0B0B0C';
    alt.style.display = 'block';
    window.scrollTo(0, 0);
  }

  // ---- drive the page ----
  var RESERVED = /^(home|explore|notifications|messages|chat|calls|history|grok|lists|bookmarks|i|settings|search|compose|jobs|communities|premium|spaces|hashtag|login|signup|tos|privacy)$/i;
  function click(sel) {
    var a = document.querySelector(sel);
    if (a) a.click();
    return !!a;
  }
  function tab(path) {
    var h = '/' + handle + path;
    return click('a[role="tab"][href="' + h + '" i]') || click('[role="tablist"] a[href="' + h + '" i]') || click('a[href="' + h + '" i]');
  }
  // Load older posts: scroll to the end of the page, and of the box the timeline scrolls in, if it has one.
  function scrollDown() {
    window.scrollTo(0, document.documentElement.scrollHeight);
    var a = document.querySelectorAll('article');
    if (!a.length) return;
    if (!inner || !inner.isConnected) {
      inner = null;
      for (var e = a[a.length - 1].parentElement; e && e !== document.documentElement; e = e.parentElement) {
        var s = getComputedStyle(e).overflowY;
        if ((s === 'auto' || s === 'scroll') && e.scrollHeight > e.clientHeight + 40) {
          inner = e;
          break;
        }
      }
    }
    if (inner) inner.scrollTop = inner.scrollHeight;
  }
  var seg = location.pathname.split('/')[1] || '';
  if (seg && !RESERVED.test(seg)) handle = seg;
  else {
    var me = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]') || document.querySelector('a[aria-label="Profile" i]');
    if (me) {
      handle = (me.getAttribute('href') || '').replace(/^\//, '');
      me.click();
    }
  }
  if (!handle) {
    line.textContent = 'Open your profile page on X, then press the bookmark again';
    window.__pm = 0;
    btn.style.display = 'none';
    return;
  }
  title.textContent = 'POSTMORTEM · @' + handle.toUpperCase();
  try {
    readPage();
  } catch (e) {}
  var step = 0;
  var started = Date.now();
  var lastTick = started;
  var heldAt = 0;
  var nextTry = 0;
  var timer = setInterval(function () {
    step++;
    var now = Date.now();
    var dt = now - lastTick;
    lastTick = now;
    scanFaces();
    // leave the tab and come back to it, so the first page of posts is requested again while we listen
    if (step === 3) tab('/media') || tab('');
    if (step === 6) tab('/with_replies');
    if (step < 8) return;
    count.textContent = tweets.length.toLocaleString('en-US');
    sub.textContent = people();
    if (older >= 8) return finish('Reached the start of ' + YEAR);
    var err = xError();
    if (limited || err || pauseUntil > now) {
      // X asked us to wait. Do as it says; the wait does not count toward the 45 minutes.
      waited += dt;
      heldAt = now;
      var until = limited ? (limitedUntil > now ? limitedUntil : 0) : err ? 0 : pauseUntil;
      if (until - now > 75 * 60000) return finish('X has paused loading posts for your account until ' + clock(until) + ', so come back after that, reload X and press the bookmark again to add to what you have', 1);
      if (now - lastNew > 3 * 3600000) return finish('X has not let us load posts for three hours, so try again tomorrow by reloading X and pressing the bookmark again', 1);
      if (!nextTry) nextTry = until ? until + 5000 : now + gap;
      if (now >= nextTry) {
        // after a known time, the next answer says how long; otherwise wait twice as long as before
        if (!until) gap = Math.min(gap * 2, 300000);
        nextTry = until ? 0 : now + gap;
        retries++;
        limited = false;
        pauseUntil = 0;
        if (err) err.click();
        else scrollDown();
        return;
      }
      if (!until) line.textContent = 'X stopped loading posts for now, usually because of its reading limit · trying again in ' + Math.max(1, Math.round((nextTry - now) / 1000)) + 's · keep this tab open';
      else if (limited) line.textContent = 'X has paused loading posts for your account until ' + clock(until) + ' and we carry on by ourselves then · keep this tab open';
      else line.textContent = 'X allows only a couple more requests until ' + clock(until) + ', so we are pausing till then to keep you from being locked out · keep this tab open';
      return;
    }
    nextTry = 0;
    scrollDown();
    var idle = (now - Math.max(lastNew, heldAt)) / 1000;
    var back = new Date(oldest).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    if (idle > 240) return finish(tweets.length ? 'X stopped sending posts, so this is what we got' : 'X sent nothing');
    if (now - started - waited > 45 * 60000) return finish('Stopping after 45 minutes');
    line.textContent = idle > 25 ? 'X is making us wait (' + Math.round(idle) + 's) · keep this tab in front' : tweets.length ? 'Back to ' + back + ' · keep this tab open and in front' : 'Waiting for the first posts…';
  }, 700);
})();
