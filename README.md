# Postmortem

[![The live site is this code](https://github.com/Kepochnik/postmortem/actions/workflows/check.yml/badge.svg)](https://github.com/Kepochnik/postmortem/actions/workflows/check.yml)

Postmortem turns a year of your posts on X into about twenty animated cards, with pictures and a video to share at the end, and lets you put your year against a friend's. It is free, there is no sign-in, and your posts stay in your browser.

Open it at **https://xpostmortem.vercel.app**, or look at [a real report](https://xpostmortem.vercel.app/kepochnik) first.

This repository is the whole site, the bookmark and the server included, so you can see what it does with your posts before you give it any.

## What leaves your browser

Your posts are read on your device and kept in the storage of your own browser, and a button in the site's Privacy sheet removes them. These are all the requests that say anything about you:

| When | What is sent | Where to |
|---|---|---|
| You make a report | The address of your profile picture, so it can be drawn into the images | Our server, `/api/img` |
| You make a report from X Analytics files | Your handle and the numbers of up to three of your posts, to find your name | Our server, `/api/name`, which asks X's public oEmbed service |
| You paste a link into Post to picture | The number of that post | Our server, `/api/post`, which asks the same service |
| You paste a battle link that X has shortened | That short link | Our server, `/api/link`, which asks X where it leads |
| You set a reminder in Apple Calendar | The time it should ring | Our server, `/api/remind.ics` |
| A picture needs someone's face | The handles of the people you talk to most, of the author of a post you make a picture of, or your own when the report comes from X Analytics files | [unavatar.io](https://unavatar.io), asked by your browser |
| You open a page | Its address, without cookies | Vercel Web Analytics |

The faces themselves load from `pbs.twimg.com`, where X keeps them. A challenge link is the one thing that carries your numbers: your handle, name, picture and headline numbers are written in the link itself, and whoever opens it can see them. The challenge links you open are kept in your own browser, for the table on your battle page.

## How to check it

**The site is made from this code.** After every change here and once a day, GitHub builds the site and compares it byte for byte with what the address serves: every page, the script, the style, the fonts and the bookmark. The badge above shows how the last comparison went, and [each run](https://github.com/Kepochnik/postmortem/actions/workflows/check.yml) lists the files with their hashes. With Node 24 you can do the same at home:

```
npm ci
npm run verify
```

**Your browser holds the pages to it.** Each comes with a Content-Security-Policy, which you can read in the headers of the answer: only the site's own script may run, it may talk to this site and unavatar.io, profile pictures may load from X's image hosts, and the browser refuses the rest. The comparison above covers that rule too.

**The bookmark** is [one file](web/src/collector.js), and the site shows the same text at [/bookmark.js](https://xpostmortem.vercel.app/bookmark.js). It scrolls your Replies tab and keeps the posts X sends to the page. It does not post, like or follow, it never sees your password, and it hands the posts only to the report tab it opens or to a file it saves for you.

**The server** cannot be compared from outside, but you can watch what is sent to it: open the developer tools of your browser, pick the Network panel and make a report. What happens to each of those requests is in [server/app.ts](server/app.ts).

**Your own copy** works the same from your computer, bookmark and all, so you do not have to trust ours:

```
npm install
npm run build
npm start
```

Then open http://localhost:8790.

## Three ways to bring your posts

| | How long it takes | What is in it |
|---|---|---|
| X archive | About a day until X sends the zip | Every post since your first one, without view counts |
| Bookmark | Two minutes on a computer | The posts of this year with their views, unless X's reading limit stops the page on the way |
| X Analytics | A minute, with Premium | Views for every day of the year and the posts of the last few weeks |

## Battles

Your [challenge link](https://xpostmortem.vercel.app/battle) puts your year against the year of whoever opens it. They go seven rounds: views, posts, likes, likes per 1,000 views, likes on the best post, the longest streak and the days with a post. Followers do not count, so a small account can take a big one.

Everyone who answers with a link of their own joins one table on your battle page, and three of you make a cup with a picture to post. The server keeps no list of battles, because the links carry the numbers and the table is in your browser.

## Tools

The [tools](https://xpostmortem.vercel.app/tools) work on the same posts for the rest of the year:

- **Post to picture** makes a clean picture out of a link to any post
- **Search** finds what you have posted by a word, a name or a phrase, and saves the list as a table
- **Best time** shows the hours of the week your posts do best at, and what the good ones have in common
- **Clean-up** sorts old posts you may not want up any more into groups
- **Write like me** makes a prompt that teaches an AI to write the way you do
- **Past years** opens the same report for every year in your archive

## Where things are

- `shared/` works everything out from the posts, with tests next to the code: the numbers (`stats.ts`), the jokes (`fun.ts`), the battles and their links (`battle.ts`, `challenge.ts`), the readers of the archive, the bookmark's data and the X Analytics files (`archive.ts`, `xpage.ts`, `analytics.ts`), what the tools find (`search.ts`, `insight.ts`, `cleanup.ts`, `voice.ts`) and the MP4 files the clips are saved in (`mp4.ts`)
- `web/src/` draws it: the pages (`main.ts`, `battles.ts`, `tools.ts`), the cards (`cards.ts`, on the drawing kit in `kit.ts`), the player, the share pictures (`finale.ts`, and `duel.ts` for battles), the clips (`film.ts`), the music, which is played by code (`music.ts`), and the snow (`snow.ts`)
- `art/` has the Blender scripts behind the balloons, ornaments and snow of the cards. The finished pictures are in `web/src/art`, and those for the link previews in `server/art`
- `server/` answers the requests from the table above and draws the link previews (`og.ts`)
- `scripts/` builds the site for Vercel and checks the live one

What reaches the server is also told to visitors in the Privacy sheet (`privacySheet` in `web/src/main.ts`), so keep the two in step with `server/app.ts`.

`npm run check` checks the types and `npm test` runs the tests. A few addresses help while drawing:

- `/?sheet=name&demo=1` lays out every card of a made-up account; add `&only=3,4&h=800` for some of them bigger, `&fin=1` for the share pictures, or `&duel=1` for those of battles
- `/?guide=now` (or `archive`, `analytics`) shows a film from the front page frame by frame
- with `DEMO=1` the server makes up a year for any handle

## Settings

Copy `.env.example` to `.env`. All of it is optional.

| Variable | What it does |
|---|---|
| `PUBLIC_URL` | The site's address; its host is printed on every picture and it goes into the bookmark |
| `PROMO_HANDLE` | The X account on the pictures and on the Follow button |
| `PROMO_CHALLENGE` | That account's challenge link; with it `/battle` offers a battle against the account |
| `REPO_URL` | Where the code can be read, linked from the pages (`none` for no link) |
| `WALLET_EVM`, `WALLET_SOL`, `WALLET_BTC`, `WALLET_TON` | Support wallets; with none set there is no Support button |
| `YEAR` | The year of the reports, by default this one (in January still the last) |
| `SHOWCASE_TZ` | The time zone of the reports kept on the server, in minutes east of UTC (120 by default) |
| `TRUST_PROXY` | `1` behind a proxy that sets X-Forwarded-For, so the hourly limits count visitors |
| `ANTHROPIC_API_KEY` | An AI nickname and roast for the accounts `DEMO=1` makes up; without a key the jokes come from templates |
| `X_CLIENT_ID`, `X_CLIENT_SECRET` | "Sign in with X", which only finds out the visitor's handle; the live site does not use it |

## Putting it online

On Vercel, from Windows:

```
powershell -ExecutionPolicy Bypass -File deploy\vercel.ps1
```

The first run brings Vercel's program into `deploy/`, signs in through your browser and creates the project. Every run tests the code, builds it with `scripts/build-vercel.ts` and uploads the result; for another address add `-Site https://… -Project …`. Pages, scripts and the example report are plain files on Vercel's CDN, and one function (`server/vercel.ts`) answers the rest.

Anywhere else that runs Docker:

```
docker build -t postmortem .
docker run -p 8790:8790 -v postmortem-data:/data postmortem
```

`/data` keeps the reports shown as examples. They hold real posts, so they are not in this repository.

---

Made by [@kepochnik](https://x.com/kepochnik). Postmortem is not affiliated with X Corp.
