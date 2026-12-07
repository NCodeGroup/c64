# 1004. The site is GitHub Pages behind Cloudflare, which adds the isolation headers

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

The site is static files at `https://c64.ncode.io/`. The shared-memory path of
[ADR-1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md) needs the page to be
cross-origin isolated, which a browser grants when the page's response carries
`Cross-Origin-Opener-Policy: same-origin` and a `Cross-Origin-Embedder-Policy`. An isolated host page that frames
`/embed/` also needs the framed site's responses to carry `Cross-Origin-Resource-Policy: cross-origin`. GitHub Pages serves a repository's
site with GitHub's own workflow actions and no deploy secret, but it cannot set a response header. `ncode.io`'s DNS is
on Cloudflare, whose proxy can add headers with a Response Header Transform Rule on its free plan (the brief,
"One-time setup", step 5).

## Decision

1. **Hosting:** GitHub Pages, deployed by a workflow built only from GitHub's own Pages actions: the template's Pages
   workflow where the template renders one for the project, otherwise a workflow of the project's own. No other deploy
   tool and no deploy secret.
2. **The headers:** Cloudflare's proxy in front of Pages adds `Cross-Origin-Opener-Policy: same-origin`,
   `Cross-Origin-Embedder-Policy: require-corp` and `Cross-Origin-Resource-Policy: cross-origin` to every response
   for `c64.ncode.io`, through one Response Header Transform Rule set once in Cloudflare's dashboard. `require-corp`,
   not `credentialless`, which Safari does not support, and Safari on iOS is a target. The third header lets an
   isolated host page frame `/embed/` and load the site's files, since an isolated page blocks a cross-origin
   resource that does not carry it.
3. **Same origin only:** every file the page loads at run time comes from `c64.ncode.io`. A resource from elsewhere,
   such as a library program or the Open ROMs, is copied into the site at build time
   ([ADR-1013](1013-library-programs-are-fetched-at-build-time-from-a-locked-manifest.md)).
4. **When the headers are missing** the page is not isolated and runs on the transfer path. No service worker injects
   them.
5. **Locally,** the Vite dev and preview servers send the same three headers; a second preview configuration sends
   none, to test the transfer path.
6. **No pull request previews:** a pull request's site is checked with the local preview server.
7. **The check:** E3's deploy story fails unless `curl -sI https://c64.ncode.io/` shows all three headers and
   `crossOriginIsolated` is true on the live page.
8. **Framing by an isolated host:** E8's embedding story tests the embed inside a cross-origin isolated host page,
   which the third header lets frame `/embed/`.

## Options considered

- **Cloudflare Pages, Netlify or another host that sets headers itself.** Rejected: a second deploy tool and a deploy
  secret, where the template already gives every project GitHub Pages.
- **A `coi-serviceworker`.** Rejected: it reloads every first visit and would clash with E8's offline service worker.
- **`credentialless`.** Rejected: no Safari support.
- **No isolation, the transfer path everywhere.** Rejected: it gives up the lowest-latency audio path on the site's
  own pages.
- **GitHub Pages behind Cloudflare's proxy (chosen).**

## Consequences

- The isolation depends on a rule outside the repository. When it is missing nothing breaks, and the performance panel
  and the deploy check show it.
- Cloudflare's SSL mode for the host is Full, so a lapse in GitHub's certificate renewal behind the proxy does not
  take the site down.
- The move of `c64.ncode.io` from C64 Tank Wars' site to this one is a manual step of Marcin's, in the order the
  brief's One-time setup gives, when E3's deploy story asks for it.
- An embed is isolated only on an isolated host; the site's headers cannot change that.

## References

- [The original brief](../designs/emulator-prompt.md), decision 5 and "One-time setup", step 5.
- [The design](../designs/emulator-design.md), section 10.
