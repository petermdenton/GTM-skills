// LinkedIn Ad Library pull: run inside a linkedin.com/ad-library/search?... tab.
//
// Paste this whole file into the page (browser console, or a browser tool that runs
// JavaScript in the page). It defines window.LAL and does nothing until you call it:
//
//   LAL.collect()            // background: scrolls the results and records every card
//   LAL.details()            // background: opens each ad's detail page one at a time
//   LAL.details(5)           // the same, but only the next 5 ads (for a test)
//   LAL.status()             // progress, safe to call any time
//   LAL.rows(start, count)   // the parsed records, in slices small enough to read
//   LAL.csv()                // one CSV string of every record (for a direct save)
//   LAL.stop()               // stops a running collect() or details() after the current ad
//   LAL.reset()              // forgets everything saved for this search
//
// Progress is saved in localStorage under the search's query string, so after a reload
// or a rate-limit pause, paste the script again and call the same step: it resumes.
// Pacing: one request at a time, DELAY_MS apart. On HTTP 429 it waits COOLDOWN_MS
// (doubling each time, up to 4 tries) and then carries on from the same ad.

(() => {
  const DELAY_MS = 4000;
  const COOLDOWN_MS = 5 * 60 * 1000;
  const KEY = 'LAL:' + location.search;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || { cards: [], details: {}, log: [] }; }
    catch { return { cards: [], details: {}, log: [] }; }
  };
  let S = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { S.log.push('save failed: ' + e.message); } };
  let running = null;
  let stopFlag = false;

  // ---------- Step 1: cards ----------
  function readCards() {
    const seen = new Set(S.cards.map((c) => c.ad_id));
    const links = [...document.querySelectorAll('a[href*="/ad-library/detail/"]')];
    for (const a of links) {
      const id = (a.href.match(/detail\/(\d+)/) || [])[1];
      if (!id || seen.has(id)) continue;
      const card = a.closest('li.search-result-item') || a.closest('li') || a.parentElement;
      const text = card.innerText || '';
      const lines = text.split('\n').map(clean).filter(Boolean);
      const promoted = (text.match(/Promoted by ([^\n]+)/) || [])[1] || '';
      S.cards.push({
        list_position: S.cards.length + 1,
        ad_id: id,
        card_name: lines[0] || '',
        promoted_by: clean(promoted),
        preview: clean(lines.filter((l) => !/^(Promoted|View details)$/.test(l)).slice(1).join(' | ')),
      });
      seen.add(id);
    }
  }

  async function collect() {
    const total = (document.body.innerText.match(/([\d,]+) ads? match/) || [])[1];
    S.matched = total ? Number(total.replace(/,/g, '')) : null;
    let idle = 0;
    while (!stopFlag && idle < 4) {
      const before = S.cards.length;
      readCards();
      window.scrollTo(0, document.body.scrollHeight);
      const more = [...document.querySelectorAll('button')].find((b) => /^Show more$/.test(clean(b.innerText)));
      if (more) more.click();
      await sleep(2500);
      readCards();
      idle = S.cards.length === before ? idle + 1 : 0;
      save();
    }
    S.collect_done = !stopFlag;
    save();
  }

  // ---------- Step 2: details ----------
  function parseDetail(html, id) {
    const d = new DOMParser().parseFromString(html, 'text/html');
    const ps = [...d.querySelectorAll('p')].map((p) => clean(p.textContent));
    const after = (label) => { const i = ps.indexOf(label); return i >= 0 ? ps[i + 1] : ''; };
    const aboutH = [...d.querySelectorAll('h2')].find((h) => /About the ad/.test(h.textContent));
    const about = aboutH ? aboutH.parentElement.parentElement : d;
    const advLink = about.querySelector('a[href*="/company/"]');
    const preview = d.querySelector('[data-creative-type]');
    const ran = (ps.find((p) => /^Ran from /.test(p)) || '').match(/^Ran from (.+?) to (.+)$/) || [];
    const dest = preview ? [...preview.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).find((h) => h && !/linkedin\.com\/(company|in)\//.test(h)) : '';
    let utm = '';
    try { utm = dest ? new URL(dest, location.origin).searchParams.get('utm_source') || '' : ''; } catch {}

    const body = preview ? [...preview.querySelectorAll('p')].map((p) => clean(p.textContent)).filter((t) => t && !/^Promoted( by .*)?$/.test(t)) : [];
    const heads = preview ? [...preview.querySelectorAll('h2, h3')].map((h) => clean(h.textContent)).filter(Boolean) : [];
    const cta = clean(d.querySelector('[data-tracking-control-name="ad_library_ad_detail_cta"]')?.textContent);

    const countries = [...d.querySelectorAll('span[aria-label*=", impressions "]')].map((s) => {
      const m = s.getAttribute('aria-label').match(/^(.*), impressions (less than 1%|[\d.]+%)$/) || [];
      return { country: m[1] || '', share: m[2] === 'less than 1%' ? 0.5 : parseFloat(m[2]) };
    });

    const tH = [...d.querySelectorAll('h2')].find((h) => /Ad Targeting/.test(h.textContent));
    const tBox = tH ? tH.parentElement.parentElement : null;
    const targeting = {};
    if (tBox) {
      for (const h3 of tBox.querySelectorAll('h3')) targeting[clean(h3.textContent)] = clean(h3.parentElement.querySelector('p')?.textContent);
      for (const tr of tBox.querySelectorAll('tbody tr')) {
        const tds = tr.querySelectorAll('td');
        const icon = (td) => td?.querySelector('li-icon')?.getAttribute('type') === 'check';
        if (tds.length >= 3) targeting[clean(tds[0].textContent)] = (icon(tds[1]) ? 'targeted' : '') + (icon(tds[2]) ? (icon(tds[1]) ? '+excluded' : 'excluded') : '') || 'none';
      }
    }

    return {
      ad_id: id,
      creative_type: preview?.getAttribute('data-creative-type') || '',
      linkedin_format: clean(about.querySelector('p')?.textContent),
      advertiser: clean(advLink?.textContent) || clean((about.textContent.match(/Advertiser\s+(.+?)\s+Paid for by/) || [])[1]),
      advertiser_company_id: (advLink?.getAttribute('href') || '').match(/company\/(\d+)/)?.[1] || '',
      paid_for_by: (ps.find((p) => /^Paid for by /.test(p)) || '').replace(/^Paid for by /, ''),
      ran_from: ran[1] || '',
      ran_to: ran[2] || '',
      total_impressions: after('Total Impressions'),
      countries,
      copy: [...body, ...heads].join(' | '),
      cta,
      destination: dest ? dest.replace(/([?&])trk=[^&]*/, '$1').replace(/[?&]$/, '') : '',
      utm_source: utm,
      targeting,
    };
  }

  async function details(limit = Infinity) {
    let cooldown = COOLDOWN_MS;
    let done = 0;
    for (const c of S.cards) {
      if (stopFlag || done >= limit) break;
      if (S.details[c.ad_id]) continue;
      done += 1;
      let tries = 0;
      while (!stopFlag) {
        const r = await fetch('/ad-library/detail/' + c.ad_id, { credentials: 'include' }).catch((e) => ({ status: 0, e }));
        if (r.status === 200) {
          const html = await r.text();
          if (!html) { S.log.push(c.ad_id + ': empty body'); break; }
          S.details[c.ad_id] = parseDetail(html, c.ad_id);
          save();
          cooldown = COOLDOWN_MS;
          break;
        }
        if (r.status === 429 && tries < 4) {
          tries += 1;
          S.log.push(new Date().toISOString() + ' 429 at ' + c.ad_id + ', waiting ' + cooldown / 60000 + ' min');
          save();
          await sleep(cooldown);
          cooldown *= 2;
          continue;
        }
        S.log.push(c.ad_id + ': HTTP ' + r.status + ', skipped');
        save();
        break;
      }
      await sleep(DELAY_MS);
    }
    S.details_done = !stopFlag && S.cards.every((c) => S.details[c.ad_id]);
    save();
  }

  const start = (fn, ...args) => {
    if (running) return 'already running: ' + running;
    stopFlag = false;
    running = fn.name;
    fn(...args).catch((e) => { S.log.push(fn.name + ' error: ' + e.message); save(); }).finally(() => { running = null; });
    return fn.name + ' started';
  };

  const record = (c) => ({ ...c, ...(S.details[c.ad_id] || {}) });

  window.LAL = {
    collect: () => start(collect),
    details: (limit) => start(details, limit),
    stop: () => { stopFlag = true; return 'stopping after the current ad'; },
    status: () => ({
      running,
      matched: S.matched,
      cards: S.cards.length,
      collect_done: !!S.collect_done,
      details: Object.keys(S.details).length,
      details_done: !!S.details_done,
      eta_min: Math.round(((S.cards.length - Object.keys(S.details).length) * (DELAY_MS + 800)) / 60000),
      last_log: S.log.slice(-5),
    }),
    rows: (start = 0, count = 25) => S.cards.slice(start, start + count).map(record),
    csv: () => {
      const cols = ['list_position', 'ad_id', 'card_name', 'promoted_by', 'advertiser', 'advertiser_company_id', 'paid_for_by', 'linkedin_format', 'creative_type', 'ran_from', 'ran_to', 'total_impressions', 'countries', 'copy', 'cta', 'destination', 'utm_source', 'targeting'];
      const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      const fmt = (k, v) => (k === 'countries' ? (v || []).map((x) => x.country + ':' + x.share).join('; ') : k === 'targeting' ? JSON.stringify(v || {}) : v);
      return [cols.join(','), ...S.cards.map(record).map((r) => cols.map((k) => q(fmt(k, r[k]))).join(','))].join('\n');
    },
    reset: () => { localStorage.removeItem(KEY); S = load(); return 'cleared'; },
  };
  return 'LAL ready: ' + JSON.stringify(window.LAL.status());
})();
