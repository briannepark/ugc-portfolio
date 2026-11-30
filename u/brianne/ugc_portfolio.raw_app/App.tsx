import React, { useEffect, useRef, useState } from 'react';
import { HOME_HTML, GALLERY_HTML, CONTACT_HTML, PARTNERSHIPS_HTML, STRATEGY_HTML, TRAVEL_HTML, BRANDS_HTML, PITCHES_HTML, PITCH_NOMAD_HTML, PITCH_PENDRY_HTML, PITCH_EQUINOX_HTML, PITCH_STANDARD_HTML, PITCH_PARKHYATT_HTML, PITCH_BROOKLYN_HTML, PITCH_MAUI_HTML, PITCH_PROPER_HTML, PITCH_SHUTTERS_HTML } from './pages.generated';
import { backend } from './wmill';

const PAGES = {
  home: HOME_HTML,
  gallery: GALLERY_HTML,
  contact: CONTACT_HTML,
  partnerships: PARTNERSHIPS_HTML,
  strategy: STRATEGY_HTML,
  travel: TRAVEL_HTML,
  brands: BRANDS_HTML,
  // Private pitch center — reached only by typing "pitch" (see the easter-egg
  // script in site/index.html), never linked from the public nav.
  pitches: PITCHES_HTML,
  'pitch-nomad': PITCH_NOMAD_HTML,
  'pitch-pendry': PITCH_PENDRY_HTML,
  'pitch-equinox': PITCH_EQUINOX_HTML,
  'pitch-standard': PITCH_STANDARD_HTML,
  'pitch-parkhyatt': PITCH_PARKHYATT_HTML,
  'pitch-brooklyn': PITCH_BROOKLYN_HTML,
  'pitch-maui': PITCH_MAUI_HTML,
  'pitch-proper': PITCH_PROPER_HTML,
  'pitch-shutters': PITCH_SHUTTERS_HTML,
} as const;

type Page = keyof typeof PAGES;

// Friendly public addresses → internal page keys (and back, for the address bar).
const ALIASES: Record<string, Page> = { 'pitch-ritz-carlton-nomad-nyc': 'pitch-nomad', 'pitch-four-seasons-maui-wailea': 'pitch-maui' };
const PUBLIC_NAME: Partial<Record<Page, string>> = { 'pitch-nomad': 'pitch-ritz-carlton-nomad-nyc', 'pitch-maui': 'pitch-four-seasons-maui-wailea' };

function toPage(p: unknown): Page {
  if (typeof p === 'string' && Object.prototype.hasOwnProperty.call(ALIASES, p)) return ALIASES[p];
  return typeof p === 'string' && Object.prototype.hasOwnProperty.call(PAGES, p) ? (p as Page) : 'home';
}

function getInitialState(): { page: Page; hash: string } {
  if (typeof window === 'undefined') return { page: 'home', hash: '' };
  // Windmill's public runtime runs this bundle from a blob: document, whose own
  // location has no query string. Fall back to the embedding page's address.
  let search = window.location.search;
  let hashStr = window.location.hash || '';
  if (!search) {
    const cands: Array<() => Location | string> = [() => window.parent.location, () => window.top!.location, () => document.referrer];
    for (const c of cands) {
      try {
        const v = c();
        const u = new URL(typeof v === 'string' ? v : v.href);
        if (u.search) { search = u.search; if (!hashStr) hashStr = u.hash; break; }
      } catch (_e) { /* cross-origin or empty */ }
    }
  }
  const params = new URLSearchParams(search);
  const p = params.get('page');
  // "brands" is the private brand-outreach dashboard — reached directly via
  // ?page=brands, never linked from the public nav.
  // Direct links for sending a pitch to a brand:
  //   ?page=pitch-nomad  or  ?pitch=nomad   → opens that pitch straight to its binder
  //   ?binder=travel                          → opens the filing cabinet with that binder open
  const pitch = (params.get('pitch') || '').replace(/^ritz-carlton-nomad-nyc$/, 'nomad');
  const binder = params.get('binder');
  if (pitch && Object.prototype.hasOwnProperty.call(PAGES, 'pitch-' + pitch)) {
    return { page: ('pitch-' + pitch) as Page, hash: '' };
  }
  if (binder && /^[a-z]+$/.test(binder)) return { page: 'pitches', hash: '#' + binder };
  const page: Page = toPage(p);
  return { page, hash: hashStr };
}

export default function App() {
  const [page, setPage] = useState<Page>(() => getInitialState().page);
  const pendingHash = useRef<string>(getInitialState().hash);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  // Keep the URL shareable/bookmarkable as the visitor navigates inside the app.
  // Windmill's public (guest) runtime executes this bundle from a `blob:` document,
  // where history.replaceState can't rewrite the address to a different origin/URL
  // shape — that throws a SecurityError there, even though it works fine in the
  // authenticated editor preview (served normally, not from a blob). Harmless to
  // skip: page switching itself is handled by React state + postMessage below,
  // this effect is purely a "nice to have" for bookmarking/sharing a direct link.
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('page', PUBLIC_NAME[page] ?? page);
      // Keep the history entry's state (the current page) when only the URL is rewritten.
      window.history.replaceState(window.history.state, '', url.toString());
    } catch {
      // Not bookmarkable in this runtime context — navigation still works.
    }
  }, [page]);

  // Browser back/forward: every in-app navigation pushes a history entry that
  // carries the page name (pushState with no URL argument, which is allowed even
  // from the blob: document Windmill's public runtime uses), and popstate restores it.
  useEffect(() => {
    try {
      window.history.replaceState({ ugcPage: page }, '');
    } catch {
      // History API unavailable here — back/forward just won't be tracked.
    }
    function onPop(e: PopStateEvent) {
      const next = toPage(e.state && (e.state as any).ugcPage);
      pendingHash.current = '';
      setPage(next);
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen for navigation requests posted by the embedded page (see the bridge
  // script appended to /site/index.html, /site/gallery.html and /site/contact.html),
  // and for contact-form submissions from /site/contact.html.
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const data = e.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'ugc-nav') {
        const nextPage: Page = toPage(data.page);
        pendingHash.current = data.hash || '';
        if (nextPage === page) {
          // Same page, just scroll (e.g. in-page nav links).
          iframeRef.current?.contentWindow?.postMessage(
            { type: 'ugc-scroll', hash: pendingHash.current },
            '*'
          );
        } else {
          try {
            window.history.pushState({ ugcPage: nextPage }, '');
          } catch {
            // Back/forward won't track this move; navigation itself still works.
          }
          setPage(nextPage);
        }
      } else if (data.type === 'ugc-contact-submit') {
        (async () => {
          try {
            const res: any = await backend.submit_contact({
              name: data.name,
              email: data.email,
              message: data.message,
              website: data.website || '',
              attachments: Array.isArray(data.attachments) ? data.attachments : [],
            });
            iframeRef.current?.contentWindow?.postMessage(
              res?.ok
                ? { type: 'ugc-contact-result', ok: true }
                : { type: 'ugc-contact-result', ok: false, error: res?.error, detail: res?.detail },
              '*'
            );
          } catch (err: any) {
            iframeRef.current?.contentWindow?.postMessage(
              { type: 'ugc-contact-result', ok: false, error: 'Something went wrong sending that. Please try again.', detail: err?.message },
              '*'
            );
          }
        })();
      } else if (data.type === 'ugc-brands-call') {
        // Generic action dispatcher for the private /brands dashboard — see
        // site/brands.html. Each call carries a requestId so the dashboard can
        // correlate multiple concurrent async actions (unlike the single-in-flight
        // contact form above).
        (async () => {
          const requestId = data.requestId;
          try {
            let res: any;
            const payload = data.payload || {};
            switch (data.action) {
              case 'list':
                res = await backend.brands_list({ password: payload.password });
                break;
              case 'save':
                res = await backend.brands_save({ password: payload.password, brand: payload.brand });
                break;
              case 'delete':
                res = await backend.brands_delete({ password: payload.password, id: payload.id });
                break;
              case 'send_outreach':
                res = await backend.brands_send_outreach({
                  password: payload.password,
                  id: payload.id,
                  subject: payload.subject,
                  message: payload.message,
                });
                break;
              case 'enrich':
                res = await backend.brands_enrich({
                  password: payload.password,
                  name: payload.name,
                  website: payload.website,
                });
                break;
              default:
                res = { ok: false, error: 'Unknown action.' };
            }
            iframeRef.current?.contentWindow?.postMessage(
              { type: 'ugc-brands-result', requestId, ...res },
              '*'
            );
          } catch (err: any) {
            iframeRef.current?.contentWindow?.postMessage(
              {
                type: 'ugc-brands-result',
                requestId,
                ok: false,
                error: 'Something went wrong. Please try again.',
                detail: err?.message,
              },
              '*'
            );
          }
        })();
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [page]);

  // After the iframe (re)loads a new page, tell it to scroll to any pending hash.
  function handleIframeLoad() {
    if (pendingHash.current) {
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'ugc-scroll', hash: pendingHash.current },
        '*'
      );
      pendingHash.current = '';
    }
  }

  return (
    <div style={{ width: '100%', height: '100vh', margin: 0, padding: 0 }}>
      <iframe
        key={page}
        ref={iframeRef}
        title="Brianne — portfolio"
        srcDoc={PAGES[page]}
        onLoad={handleIframeLoad}
        sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-top-navigation-by-user-activation"
        style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
      />
    </div>
  );
}
