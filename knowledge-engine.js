/* Construct U — Living Knowledge Engine & Self-Aware Dependency Doctor (window.ConstructUKnowledge)
 * Fans queries out across real free/key-less sources of truth, fuses with RRF k=60,
 * caches in memory, audits missing IDE dependencies automatically, and builds cited digests.
 */
(function (root) {
  'use strict';

  const RRF_K = 60;
  const CHANNEL_TIMEOUT_MS = 5000;
  const SOFT_DEADLINE_MS = 1650;
  const cache = new Map();
  let bridgeUrl = null;

  function classifyIntent(q) {
    const low = String(q || '').toLowerCase();
    if (/\b(kaggle|competition|leaderboard|dataset|benchmark|eval metric)\b/.test(low)) return 'datasets';
    if (/\b(arxiv|paper|preprint|theorem|ablation|transformer|quantiz|speculative|lora|moe|diffusion|huggingface|hugging face|gguf|safetensors|model card)\b/.test(low)) return 'ml-research';
    if (/\b(github|repo|rust|python|typescript|javascript|c\+\+|compiler|crate|npm|pypi|stack|exception|bug|error|api|sdk)\b/.test(low)) return 'code';
    if (/\b(news|headlines?|top stories|trending|u\.?s\.?|breaking|latest|nfl|nba|mlb|nhl|game|score|kickoff|weather|forecast|bitcoin|btc|eth|solana|stock|stocks|market|markets|today|tonight)\b/.test(low)) return 'live-news';
    return 'general';
  }

  function domainOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch (_e) { return ''; }
  }

  async function fetchFirstJson(urls, timeoutMs = 4500) {
    for (const u of urls) {
      try {
        const d = await fetchJsonWithTimeout(u, timeoutMs);
        if (d && (d.ok !== false)) return d;
      } catch (_e) { /* fall through */ }
    }
    return null;
  }

  function persistToBrainCache(items) {
    if (!Array.isArray(items) || !items.length) return;
    const base = bridgeUrl || 'http://127.0.0.1:8766';
    try {
      fetch(`${base}/brain/web_cache/upsert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: items.slice(0, 12), ttl_s: 0 }),
      }).catch(() => { });
    } catch (_e) { /* ignore when bridge offline */ }
  }

  function setBridgeUrl(url) {
    bridgeUrl = url ? String(url).replace(/\/$/, '') : null;
  }

  function normUrl(u) {
    return String(u || '').toLowerCase().replace(/^https?:\/\//, '').replace(/[?#].*$/, '').replace(/\/$/, '');
  }

  function stripHtml(s) {
    return String(s || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
  }

  async function fetchJsonWithTimeout(url, timeoutMs = CHANNEL_TIMEOUT_MS, headers = {}) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(tid);
    }
  }

  /* 1. LIVE FREE / KEY-LESS SOURCE-OF-TRUTH CHANNELS */
  const NFL_TEAMS = /\b(nfl|football|super bowl|eagles|texans|chiefs|cowboys|49ers|niners|bills|ravens|lions|packers|bears|steelers|commanders|giants|jets|patriots|dolphins|bengals|browns|broncos|raiders|chargers|seahawks|rams|cardinals|vikings|saints|buccaneers|bucs|falcons|panthers|colts|jaguars|titans)\b/i;
  const NBA_TEAMS = /\b(nba|basketball|lakers|celtics|warriors|knicks|bulls|heat|sixers|76ers|nuggets|bucks|suns|mavs|mavericks|thunder|cavaliers|cavs|spurs|rockets|clippers|nets|raptors|pacers|magic|hawks|hornets|wizards|pistons|timberwolves|wolves|pelicans|grizzlies|kings|jazz|blazers)\b/i;
  const MLB_TEAMS = /\b(mlb|baseball|yankees|dodgers|phillies|astros|braves|mets|cubs|red sox|padres|orioles|rangers|guardians|twins|mariners|blue jays|brewers|diamondbacks|cardinals|giants)\b/i;
  const NHL_TEAMS = /\b(nhl|hockey|flyers|bruins|rangers|penguins|capitals|oilers|panthers|avalanche|lightning|maple leafs|leafs|canucks|stars|hurricanes|devils|islanders|golden knights|kings)\b/i;

  function detectEspnLeagues(q) {
    const leagues = [];
    if (NFL_TEAMS.test(q)) leagues.push({ path: 'football/nfl', label: 'NFL' });
    if (NBA_TEAMS.test(q)) leagues.push({ path: 'basketball/nba', label: 'NBA' });
    if (MLB_TEAMS.test(q)) leagues.push({ path: 'baseball/mlb', label: 'MLB' });
    if (NHL_TEAMS.test(q)) leagues.push({ path: 'hockey/nhl', label: 'NHL' });
    if (/\b(college football|ncaaf|cfb)\b/i.test(q)) leagues.push({ path: 'football/college-football', label: 'NCAAF' });
    if (/\b(college basketball|ncaab|march madness)\b/i.test(q)) leagues.push({ path: 'basketball/mens-college-basketball', label: 'NCAAB' });
    if (/\b(mls|inter miami)\b/i.test(q)) leagues.push({ path: 'soccer/usa.1', label: 'MLS' });
    if (/\b(premier league|epl|arsenal|liverpool|man city|man united|chelsea|tottenham)\b/i.test(q)) leagues.push({ path: 'soccer/eng.1', label: 'EPL' });
    if (!leagues.length && /\b(score|scores|schedule|kickoff|game time|playing today|playing tonight|who won)\b/i.test(q)) {
      leagues.push({ path: 'football/nfl', label: 'NFL' }, { path: 'basketball/nba', label: 'NBA' });
    }
    return leagues.slice(0, 2);
  }

  function detectMarketsQuery(q) {
    return /\b(bitcoin|btc|ethereum|eth|solana|sol|dogecoin|doge|xrp|usd to|eur to|gbp to|exchange rate|currency rate|crypto price)\b/i.test(q);
  }

  const CHANNELS = {
    espnLive: {
      name: 'Live Sports',
      proto: 'live://sports',
      group: ['web'],
      weight: 4.0,
      async run(q) {
        const leagues = detectEspnLeagues(q);
        if (!leagues.length) return [];
        const qWords = String(q || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !/^(the|and|for|what|time|does|start|today|todays|tonight|tomorrow|game|games|play|playing|nfl|nba|mlb|nhl|when|who|won|score|scores|schedule|match|kickoff|with|from)$/.test(w));
        const allItems = [];
        await Promise.all(leagues.map(async (lg) => {
          const d = await fetchJsonWithTimeout(`https://site.api.espn.com/apis/site/v2/sports/${lg.path}/scoreboard`, 4500);
          const events = d?.events || [];
          for (const ev of events) {
            const comp = (ev.competitions && ev.competitions[0]) || {};
            const teams = (comp.competitors || []).map((c) => {
              const t = c.team || {};
              return {
                hay: `${t.displayName || ''} ${t.shortDisplayName || ''} ${t.name || ''} ${t.location || ''} ${t.abbreviation || ''}`.toLowerCase(),
                name: t.displayName || t.shortDisplayName || '',
                score: c.score,
                homeAway: c.homeAway || '',
              };
            });
            const hay = `${ev.name || ''} ${ev.shortName || ''} ${teams.map((t) => t.hay).join(' ')}`.toLowerCase();
            let matchScore = 0;
            for (const w of qWords) {
              if (hay.includes(w)) matchScore += 10;
            }
            if (qWords.length > 0 && matchScore === 0) continue;
            const detail = ev.status?.type?.shortDetail || ev.status?.type?.detail || ev.date || '';
            const stateType = ev.status?.type?.state || 'pre';
            const broadcasts = (comp.broadcasts || []).flatMap((b) => b.names || []).filter(Boolean);
            const venue = comp.venue?.fullName || '';
            const scoreStr = (stateType !== 'pre' && teams.length >= 2)
              ? ` Score: ${teams.map((t) => `${t.name} ${t.score ?? 0}`).join(' — ')}.`
              : '';
            const tvStr = broadcasts.length ? ` TV/Stream: ${broadcasts.join(', ')}.` : '';
            const venueStr = venue ? ` Venue: ${venue}.` : '';
            const link = (ev.links && ev.links[0] && ev.links[0].href) || `https://www.espn.com/${lg.path.split('/')[0]}/scoreboard`;
            allItems.push({
              matchScore,
              title: `${ev.shortName || ev.name} — ${detail}`,
              url: link,
              snippet: `[${lg.label}] ${ev.name || ev.shortName}. Start/Status: ${detail} (UTC: ${ev.date || ''}).${scoreStr}${tvStr}${venueStr}`,
              source: 'Live Sports',
            });
          }
        }));
        allItems.sort((a, b) => b.matchScore - a.matchScore);
        return allItems.slice(0, 5).map(({ matchScore, ...rest }) => rest);
      }
    },
    liveMarkets: {
      name: 'Live Markets',
      proto: 'live://markets',
      group: ['web'],
      weight: 3.4,
      async run(q) {
        if (!detectMarketsQuery(q)) return [];
        const low = q.toLowerCase();
        const out = [];
        const coinMap = [
          ['bitcoin', /\b(bitcoin|btc)\b/i],
          ['ethereum', /\b(ethereum|eth)\b/i],
          ['solana', /\b(solana|sol)\b/i],
          ['dogecoin', /\b(dogecoin|doge)\b/i],
          ['ripple', /\b(xrp|ripple)\b/i],
        ];
        const ids = coinMap.filter(([, rx]) => rx.test(low)).map(([id]) => id);
        if (ids.length) {
          const d = await fetchJsonWithTimeout(`https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=usd&include_24hr_change=true`, 4000);
          for (const id of ids) {
            const row = d?.[id];
            if (row && row.usd !== undefined) {
              const chg = row.usd_24h_change !== undefined ? ` (${row.usd_24h_change >= 0 ? '+' : ''}${Number(row.usd_24h_change).toFixed(2)}% 24h)` : '';
              out.push({
                title: `${id.toUpperCase()} Live Price: $${Number(row.usd).toLocaleString('en-US')}${chg}`,
                url: `https://www.coingecko.com/en/coins/${id}`,
                snippet: `Real-time USD spot price for ${id}: $${row.usd}${chg}.`,
                source: 'Live Markets',
              });
            }
          }
        }
        const fxM = low.match(/\b(usd|eur|gbp|jpy|cad|aud|chf|mxn)\s+(?:to|in)\s+(usd|eur|gbp|jpy|cad|aud|chf|mxn)\b/i);
        if (fxM || /\bexchange rate\b/i.test(low)) {
          const from = (fxM ? fxM[1] : 'usd').toUpperCase();
          const to = (fxM ? fxM[2] : 'eur').toUpperCase();
          const d = await fetchJsonWithTimeout(`https://api.frankfurter.app/latest?from=${from}&to=${to}`, 4000);
          const rate = d?.rates?.[to];
          if (rate !== undefined) {
            out.push({
              title: `${from}/${to} Exchange Rate: ${rate}`,
              url: `https://www.frankfurter.app/latest?from=${from}&to=${to}`,
              snippet: `1 ${from} = ${rate} ${to} (date: ${d.date || 'latest'}).`,
              source: 'Live Markets',
            });
          }
        }
        return out;
      }
    },
    liveWeb: {
      name: 'Live News',
      proto: 'live://news',
      group: ['web'],
      weight: 2.8,
      async run(q) {
        const enc = encodeURIComponent(q);
        const urls = [];
        if (bridgeUrl) urls.push(`${bridgeUrl}/web/live?q=${enc}`);
        else urls.push(`http://127.0.0.1:8766/web/live?q=${enc}`);
        urls.push(`http://127.0.0.1:8080/v1/web/search?q=${enc}`);
        for (const u of urls) {
          try {
            const d = await fetchJsonWithTimeout(u, u.includes(':8766') ? 3200 : 4000);
            if (d && d.ok && Array.isArray(d.results) && d.results.length) {
              return d.results.slice(0, 6).map((r) => ({
                title: r.title,
                url: r.url,
                snippet: r.snippet || '',
                source: r.source || 'Live News',
              }));
            }
          } catch (_e) { /* fall through to next proxy */ }
        }
        return [];
      }
    },
    wikipedia: {
      name: 'Encyclopedia',
      proto: 'live://reference',
      group: ['web', 'academic'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=5&format=json&origin=*`);
        return (d?.query?.search || []).map((x) => ({
          title: x.title,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(x.title.replace(/ /g, '_'))}`,
          snippet: stripHtml(x.snippet),
          source: 'Encyclopedia'
        }));
      }
    },
    duckduckgo: {
      name: 'Web Index',
      proto: 'live://index',
      group: ['web'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`);
        const items = [];
        if (d.AbstractText && d.AbstractURL) items.push({ title: d.Heading || q, url: d.AbstractURL, snippet: d.AbstractText, source: 'Web Index' });
        (d.RelatedTopics || []).slice(0, 5).forEach((t) => {
          if (t.Text && t.FirstURL) items.push({ title: t.Text.split(' - ')[0].slice(0, 72), url: t.FirstURL, snippet: t.Text, source: 'Web Index' });
        });
        return items;
      }
    },
    hackernews: {
      name: 'Tech Feed',
      proto: 'live://tech',
      group: ['web', 'code'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&hitsPerPage=5`);
        return (d.hits || []).filter((h) => h.title && (h.url || h.objectID)).map((h) => ({
          title: h.title,
          url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
          snippet: `${h.points || 0} pts · ${h.num_comments || 0} comments${h.author ? ' · by ' + h.author : ''}`,
          source: 'Tech Feed'
        }));
      }
    },
    stackoverflow: {
      name: 'Dev Q&A',
      proto: 'live://qa',
      group: ['web', 'code'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&q=${encodeURIComponent(q)}&pagesize=5`);
        return (d.items || []).map((x) => ({
          title: stripHtml(x.title),
          url: x.link,
          snippet: `Score ${x.score} · ${x.answer_count} answers${x.is_answered ? ' · ✓ answered' : ''} · tags: ${(x.tags || []).slice(0, 4).join(', ')}`,
          source: 'Dev Q&A'
        }));
      }
    },
    github: {
      name: 'Open Code',
      proto: 'live://code',
      group: ['web', 'code'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&per_page=5`);
        return (d.items || []).map((r) => ({
          title: r.full_name,
          url: r.html_url,
          snippet: `${r.language || 'multi'} · ★ ${r.stargazers_count} · ${r.description || 'Repository'}`,
          source: 'Open Code'
        }));
      }
    },
    openalex: {
      name: 'Research Abstracts',
      proto: 'live://research',
      group: ['web', 'academic'],
      weight: 2.0,
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=5&select=id,doi,title,publication_year,cited_by_count,abstract_inverted_index,primary_location&mailto=research@theaicollective.art`);
        return (d.results || []).map((w) => {
          let abs = '';
          const inv = w.abstract_inverted_index;
          if (inv && typeof inv === 'object') {
            const words = [];
            for (const [word, positions] of Object.entries(inv)) {
              if (!Array.isArray(positions)) continue;
              for (const p of positions) {
                if (Number.isInteger(p) && p >= 0 && p < 160) words[p] = word;
              }
            }
            abs = words.filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 260);
          }
          const meta = `${w.publication_year || ''} · cited ${w.cited_by_count || 0}${w.primary_location?.source?.display_name ? ' · ' + w.primary_location.source.display_name : ''}`;
          return {
            title: w.title || 'Untitled paper',
            url: w.doi ? (w.doi.startsWith('http') ? w.doi : `https://doi.org/${w.doi}`) : (w.id || ''),
            snippet: abs ? `${meta} — ${abs}` : meta,
            source: 'Research Abstracts'
          };
        }).filter((x) => x.url);
      }
    },
    entityFacts: {
      name: 'Entity Facts',
      proto: 'live://entities',
      group: ['web', 'academic'],
      weight: 1.7,
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(q.slice(0, 72))}&language=en&limit=4&format=json&origin=*`, 3200);
        return (d?.search || []).filter((x) => x.label && x.description).map((x) => ({
          title: x.label,
          url: String(x.concepturi || x.url || '').replace(/^\/\//, 'https://'),
          snippet: x.description,
          source: 'Entity Facts'
        }));
      }
    },
    lifeSciences: {
      name: 'Life Sciences',
      proto: 'live://bio',
      group: ['web', 'academic'],
      weight: 1.9,
      async run(q) {
        if (!/\b(gene|protein|dna|rna|enzyme|cell|receptor|antibody|virus|bacteri|species|clinical|disease|syndrome|cancer|molecule|acid|catalyst|synthesis|chemistry|biology|medicine|pathway|neuron|mutation)\b/i.test(q)) {
          return [];
        }
        const d = await fetchJsonWithTimeout(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(q.slice(0, 96))}&format=json&resultType=core&pageSize=3`, 3600);
        const rows = d?.resultList?.result || [];
        return rows.map((r) => ({
          title: stripHtml(r.title || ''),
          url: r.doi ? `https://doi.org/${r.doi}` : (r.pmid ? `https://europepmc.org/article/MED/${r.pmid}` : 'https://europepmc.org'),
          snippet: stripHtml(r.abstractText || '').slice(0, 260),
          source: 'Life Sciences'
        })).filter((x) => x.title);
      }
    },
    mdn: {
      name: 'Web Docs',
      proto: 'live://docs',
      group: ['code'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://developer.mozilla.org/api/v1/search?q=${encodeURIComponent(q)}&locale=en-US&size=5`);
        return (d.documents || []).map((doc) => ({
          title: doc.title,
          url: `https://developer.mozilla.org${doc.mdn_url}`,
          snippet: stripHtml(doc.summary || ''),
          source: 'Web Docs'
        }));
      }
    },
    crates: {
      name: 'Rust Crates',
      proto: 'live://crates',
      group: ['code'],
      async run(q) {
        const directUrl = `https://crates.io/api/v1/crates?q=${encodeURIComponent(q)}&per_page=5`;
        let d = null;
        if (bridgeUrl) {
          try {
            const p = await fetchJsonWithTimeout(`${bridgeUrl}/proxy/crates?q=${encodeURIComponent(q)}&per_page=5`);
            if (p && p.ok && Array.isArray(p.crates)) d = p;
          } catch { d = null; }
        }
        if (!d) d = await fetchJsonWithTimeout(directUrl);
        return (d.crates || []).map((c) => ({
          title: `${c.name} v${c.max_stable_version || c.newest_version}`,
          url: `https://crates.io/crates/${encodeURIComponent(c.name)}`,
          snippet: `Rust crate · ${c.downloads?.toLocaleString?.() || c.downloads || 0} downloads · ${c.description || ''}`,
          source: 'Rust Crates',
          pkg: c.name,
          version: c.max_stable_version || c.newest_version
        }));
      }
    },
    npm: {
      name: 'JS Packages',
      proto: 'live://packages',
      group: ['code'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(q)}&size=5`);
        return (d.objects || []).map((o) => {
          const p = o.package || {};
          return {
            title: `${p.name} v${p.version}`,
            url: p.links?.npm || `https://www.npmjs.com/package/${encodeURIComponent(p.name)}`,
            snippet: `Node/React/TS package · ${p.description || ''}`,
            source: 'JS Packages',
            pkg: p.name,
            version: p.version
          };
        });
      }
    },
    localBrain: {
      name: 'Local Brain',
      proto: 'local://trinity',
      group: ['web', 'code', 'academic'],
      weight: 3.1,
      async run(q) {
        const out = [];
        const base = bridgeUrl || 'http://127.0.0.1:8766';
        try {
          const d = await fetchJsonWithTimeout(`${base}/brain/search?q=${encodeURIComponent(q)}&limit=4`, 900);
          if (d && d.tier === 'STRONG' && Array.isArray(d.hits)) {
            for (const h of d.hits) {
              out.push({
                title: h.title || 'Brain Match',
                url: h.url || `local://brain/${encodeURIComponent(h.kind || 'mem')}/${encodeURIComponent(h.id || '0')}`,
                snippet: `[${h.freshness || 'LOCAL'} · ${h.kind}] ${String(h.excerpt || '').slice(0, 220)}`,
                source: 'Local Brain',
              });
            }
          }
        } catch (_e) { /* bridge offline */ }
        if (!out.length && root.ConstructUTrinityMemory && typeof root.ConstructUTrinityMemory.searchLibrary === 'function') {
          try {
            const lib = root.ConstructUTrinityMemory.searchLibrary(q, { limit: 3 });
            if (lib && lib.tier !== 'MISS' && Array.isArray(lib.hits)) {
              for (const h of lib.hits) {
                out.push({
                  title: h.doc?.title || 'Library Entry',
                  url: `local://library/${encodeURIComponent(h.doc?.id || h.doc?.title || '0')}`,
                  snippet: String(h.doc?.text || '').slice(0, 220),
                  source: 'Local Brain',
                });
              }
            }
          } catch (_e) { }
        }
        return out;
      }
    },
    modelHub: {
      name: 'Model Hub',
      proto: 'live://models',
      group: ['web', 'code', 'academic'],
      weight: 2.3,
      async run(q) {
        const intent = classifyIntent(q);
        if (intent !== 'ml-research' && intent !== 'datasets' && !/\b(model|llm|gguf|weights|quant|qwen|muse|llama|mistral|gemini|diffusion)\b/i.test(q)) {
          return [];
        }
        const enc = encodeURIComponent(q);
        const base = bridgeUrl || 'http://127.0.0.1:8766';
        const d = await fetchFirstJson([`${base}/web/hf?q=${enc}`, `http://127.0.0.1:8080/v1/web/hf?q=${enc}`], 3800);
        if (d && Array.isArray(d.results) && d.results.length) {
          return d.results.slice(0, 5).map((r) => ({ ...r, source: 'Model Hub' }));
        }
        const direct = await fetchJsonWithTimeout(`https://huggingface.co/api/models?search=${enc}&sort=downloads&direction=-1&limit=5`, 3800);
        return (Array.isArray(direct) ? direct : []).map((m) => ({
          title: m.id || m.modelId || '',
          url: `https://huggingface.co/${m.id || m.modelId || ''}`,
          snippet: `model · downloads=${m.downloads || 0} · likes=${m.likes || 0} · ${m.pipeline_tag || 'llm'}`,
          source: 'Model Hub',
        })).filter((x) => x.title);
      }
    },
    mlBenchmarks: {
      name: 'ML Benchmarks',
      proto: 'live://benchmarks',
      group: ['web', 'code', 'academic'],
      weight: 2.1,
      async run(q) {
        const intent = classifyIntent(q);
        if (intent !== 'datasets' && !/\b(kaggle|competition|leaderboard|dataset|benchmark)\b/i.test(q)) {
          return [];
        }
        const enc = encodeURIComponent(q);
        const base = bridgeUrl || 'http://127.0.0.1:8766';
        const d = await fetchFirstJson([`${base}/web/kaggle?q=${enc}`, `http://127.0.0.1:8080/v1/web/kaggle?q=${enc}`], 3800);
        return (d && Array.isArray(d.results)) ? d.results.slice(0, 5).map((r) => ({ ...r, source: 'ML Benchmarks' })) : [];
      }
    },
    preprints: {
      name: 'Preprints',
      proto: 'live://papers',
      group: ['web', 'academic', 'code'],
      weight: 2.2,
      async run(q) {
        const intent = classifyIntent(q);
        if (intent !== 'ml-research' && intent !== 'datasets' && !/\b(paper|arxiv|preprint|study|research|algorithm)\b/i.test(q)) {
          return [];
        }
        const enc = encodeURIComponent(q);
        const base = bridgeUrl || 'http://127.0.0.1:8766';
        const d = await fetchFirstJson([`${base}/web/arxiv?q=${enc}`, `http://127.0.0.1:8080/v1/web/arxiv?q=${enc}`], 4000);
        return (d && Array.isArray(d.results)) ? d.results.slice(0, 5).map((r) => ({ ...r, source: 'Preprints' })) : [];
      }
    },
    pyPackages: {
      name: 'Py Packages',
      proto: 'live://pypi',
      group: ['code'],
      weight: 1.6,
      async run(q) {
        const slug = String(q || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 48);
        if (!slug) return [];
        const d = await fetchJsonWithTimeout(`https://pypi.org/pypi/${encodeURIComponent(slug)}/json`, 3000);
        const info = d && d.info;
        if (!info || !info.name) return [];
        return [{
          title: `${info.name} v${info.version}`,
          url: info.project_url || `https://pypi.org/project/${encodeURIComponent(info.name)}/`,
          snippet: `Python package · ${String(info.summary || '').slice(0, 180)}`,
          source: 'Py Packages',
          pkg: info.name,
          version: info.version,
        }];
      }
    },
    iiab: {
      name: 'Offline Archive',
      proto: 'local://archive',
      group: ['web', 'code', 'academic'],
      async run(q) {
        const customUrl = (typeof localStorage !== 'undefined' && localStorage.getItem('construct_u_iiab_url')) || '';
        const qp = `q=${encodeURIComponent(q)}&limit=5${customUrl ? `&url=${encodeURIComponent(customUrl)}` : ''}`;
        const d = await fetchJsonWithTimeout(`http://127.0.0.1:8766/iiab/search?${qp}`, 2800);
        if (!d || !d.reachable) throw new Error((d && d.error) || 'Offline archive unavailable');
        return (d.results || []).map((r) => ({
          title: r.title,
          url: r.url,
          snippet: r.snippet || 'Offline archive entry',
          source: 'Offline Archive'
        }));
      }
    }
  };

  /* 2. RRF k=60 MULTI-ENGINE SEARCH + CACHE + AUTHORITY BOOST */
  function extractEntities(query) {
    const out = [];
    for (const m of String(query || '').matchAll(/"([^"]+)"/g)) out.push(m[1].toLowerCase());
    for (const tok of String(query || '').split(/\s+/)) {
      if (tok.length >= 3 && /^[A-Z]/.test(tok)) out.push(tok.toLowerCase());
    }
    return [...new Set(out)];
  }

  function fuseResults(query, channelRuns) {
    const qLow = String(query || '').toLowerCase().trim();
    const intent = classifyIntent(query);
    const entities = extractEntities(query);
    const byUrl = new Map();
    const stats = [];

    for (const run of channelRuns) {
      const approxBytes = run.ok
        ? run.items.reduce((acc, it) => acc + String(it.title || '').length + String(it.snippet || '').length + String(it.url || '').length + 24, 0)
        : 0;
      const topTitle = run.ok && run.items[0] ? String(run.items[0].title || '').slice(0, 64) : '';
      stats.push({ name: run.name, proto: run.proto || 'live://web', ok: run.ok, count: run.items.length, bytes: approxBytes, topTitle, ms: run.ms, error: run.error || '' });
      if (!run.ok) continue;
      let weight = Number(run.weight || 1.0);
      if (intent === 'ml-research' && ['Model Hub', 'Preprints', 'Open Code'].includes(run.name)) weight *= 1.4;
      if (intent === 'datasets' && ['ML Benchmarks', 'Model Hub', 'Preprints'].includes(run.name)) weight *= 1.45;
      if (intent === 'code' && ['Open Code', 'Dev Q&A', 'Web Docs', 'Rust Crates', 'JS Packages', 'Py Packages'].includes(run.name)) weight *= 1.3;
      if (intent === 'live-news' && run.name === 'Live News') weight *= 2.2;
      else if (intent === 'live-news' && ['Live Sports', 'Live Markets'].includes(run.name)) weight *= 1.35;
      run.items.forEach((item, idx) => {
        const key = normUrl(item.url);
        if (!key) return;
        if (!byUrl.has(key)) byUrl.set(key, { ...item, sources: [], rrf: 0, domain: domainOf(item.url) });
        const entry = byUrl.get(key);
        let delta = (1 / (RRF_K + idx + 1)) * weight;
        const hay = `${item.title} ${item.url}`.toLowerCase();
        if (entities.some((e) => hay.includes(e))) delta *= 1.2;
        if (qLow.length >= 3 && `${item.title} ${item.snippet}`.toLowerCase().includes(qLow)) delta += 0.015 * weight;
        if (item.source === 'Live Sports' || item.source === 'Live Weather' || item.source === 'Live Markets') delta += 0.18;
        else if (item.source === 'Live News' && intent === 'live-news') delta += 0.16;
        else if (item.source === 'Live News' || item.source === 'Local Brain') delta += 0.09;
        entry.rrf += delta;
        if (!entry.sources.includes(item.source)) entry.sources.push(item.source);
      });
    }

    // MMR Diversity Deduplication (max 2 results per domain + near-duplicate title suppression)
    const ranked = Array.from(byUrl.values()).sort((a, b) => b.rrf - a.rrf);
    const domainCount = new Map();
    const seenTitles = new Set();
    const diverse = [];
    for (const r of ranked) {
      const dom = r.domain || '';
      if (dom && (domainCount.get(dom) || 0) >= 2 && r.source !== 'Local Brain') continue;
      const tNorm = String(r.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 48);
      if (tNorm && seenTitles.has(tNorm)) continue;
      if (dom) domainCount.set(dom, (domainCount.get(dom) || 0) + 1);
      if (tNorm) seenTitles.add(tNorm);
      diverse.push(r);
      if (diverse.length >= 15) break;
    }

    const okCount = Math.max(1, stats.filter((s) => s.ok).length);
    const maxRrf = okCount * (1 / (RRF_K + 1));
    const results = diverse.map((r, i) => ({
      ...r,
      cite: i + 1,
      rrf: Math.round(r.rrf * 10000) / 10000,
      confidence: Math.min(1, Math.round((r.rrf / maxRrf) * 100) / 100)
    }));
    return { results, channels: stats, intent };
  }

  async function search(query, mode = 'web') {
    const q = String(query || '').trim();
    if (!q) return { query: q, mode, intent: 'general', results: [], channels: [], cached: false, digest: '' };
    const cacheKey = `${mode}:${q.toLowerCase()}`;
    if (cache.has(cacheKey)) {
      const prev = cache.get(cacheKey);
      if (Date.now() - (prev.ts || 0) < 300000) return { ...prev, cached: true };
    }

    const selected = Object.values(CHANNELS).filter((c) => c.group.includes(mode));
    const completed = [];
    const promises = selected.map((ch) => {
      const t0 = Date.now();
      return ch.run(q)
        .then((items) => {
          const rec = { name: ch.name, proto: ch.proto || 'live://web', weight: ch.weight || 1.0, ok: true, items: items || [], ms: Date.now() - t0 };
          completed.push(rec);
          return rec;
        })
        .catch((err) => {
          const rec = { name: ch.name, proto: ch.proto || 'live://web', weight: ch.weight || 1.0, ok: false, items: [], ms: Date.now() - t0, error: err?.name === 'AbortError' ? 'timeout' : (err?.message || 'failed') };
          completed.push(rec);
          return rec;
        });
    });

    // Soft-deadline early cutoff: return promptly once SOFT_DEADLINE_MS elapses if we already have hits
    const intentHint = classifyIntent(q);
    const deadline = new Promise((resolve) => setTimeout(resolve, SOFT_DEADLINE_MS));
    await Promise.race([Promise.all(promises), deadline]);
    if (intentHint === 'live-news' && !completed.some((r) => r.name === 'Live News')) {
      const liveChPromise = promises[selected.findIndex((c) => c.name === 'Live News')];
      if (liveChPromise) {
        await Promise.race([liveChPromise, new Promise((resolve) => setTimeout(resolve, 1500))]);
      }
    }
    const hasEarlyHits = completed.some((r) => r.ok && r.items && r.items.length > 0);
    if (!hasEarlyHits) {
      await Promise.all(promises);
    }

    const { results, channels, intent } = fuseResults(q, completed);
    const digest = buildGroundedDigest(q, results);
    const payload = { query: q, mode, intent, results, channels, digest, cached: false, ts: Date.now() };
    if (results.length) {
      cache.set(cacheKey, payload);
      persistToBrainCache(results.filter((r) => r.source !== 'Local Brain'));
    }
    return payload;
  }

  async function inspectGithub(q, repo) {
    const base = bridgeUrl || 'http://127.0.0.1:8766';
    const qs = `q=${encodeURIComponent(q || '')}&repo=${encodeURIComponent(repo || '')}`;
    return (await fetchFirstJson([`${base}/web/github?${qs}`, `http://127.0.0.1:8080/v1/web/github?${qs}`], 4500)) || { ok: false, error: 'GitHub lookup unavailable', results: [] };
  }

  async function inspectHf(q, repo, kind) {
    const base = bridgeUrl || 'http://127.0.0.1:8766';
    const qs = `q=${encodeURIComponent(q || '')}&repo=${encodeURIComponent(repo || '')}&kind=${encodeURIComponent(kind || 'models')}`;
    return (await fetchFirstJson([`${base}/web/hf?${qs}`, `http://127.0.0.1:8080/v1/web/hf?${qs}`], 4500)) || { ok: false, error: 'Model Hub lookup unavailable', results: [] };
  }

  async function inspectKaggle(q) {
    const base = bridgeUrl || 'http://127.0.0.1:8766';
    const qs = `q=${encodeURIComponent(q || '')}`;
    return (await fetchFirstJson([`${base}/web/kaggle?${qs}`, `http://127.0.0.1:8080/v1/web/kaggle?${qs}`], 4500)) || { ok: false, error: 'ML Benchmarks lookup unavailable', results: [] };
  }

  async function inspectArxiv(q, id) {
    const base = bridgeUrl || 'http://127.0.0.1:8766';
    const qs = `q=${encodeURIComponent(q || '')}&id=${encodeURIComponent(id || '')}`;
    return (await fetchFirstJson([`${base}/web/arxiv?${qs}`, `http://127.0.0.1:8080/v1/web/arxiv?${qs}`], 5000)) || { ok: false, error: 'Preprints lookup unavailable', results: [] };
  }

  async function optionSearch(question, options, opts = {}) {
    const base = bridgeUrl || 'http://127.0.0.1:8766';
    const body = JSON.stringify({
      question: String(question || ''),
      options: Array.isArray(options) ? options : null,
      max_chars: Number(opts.maxChars || 1750),
      allow_se: opts.allowSe !== false,
    });
    for (const url of [`${base}/web/option_rag`, 'http://127.0.0.1:8080/v1/web/option_rag']) {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 3200);
      try {
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ctrl.signal });
        if (res.ok) {
          const d = await res.json();
          if (d && d.ok) return d;
        }
      } catch (_e) { /* fall through */ } finally {
        clearTimeout(tid);
      }
    }
    return { ok: false, evidence_confidence: 'low', candidate_options: [], passages: [], prompt_pack: '' };
  }

  /* 3. GROUNDED CITATION DIGEST (REAL SNIPPETS ONLY — ZERO HALLUCINATION) */
  function buildGroundedDigest(query, results) {
    if (!results || !results.length) return '';
    return results.slice(0, 5).map((r) => {
      const clean = String(r.snippet || '').replace(/\s+/g, ' ').slice(0, 170);
      return `[${r.cite}] ${r.title} (${r.sources.join(' + ')}): ${clean}`;
    }).join('\n');
  }

  /* 4. SELF-AWARE DEPENDENCY & MANIFEST AUDITOR */
  function parseDeclaredDeps(ideFiles) {
    const declared = { rs: new Set(), js: new Set(), py: new Set(), go: new Set() };
    for (const f of ideFiles || []) {
      const base = String(f.name || '').split('/').pop().toLowerCase();
      const txt = String(f.content || '');
      if (base === 'cargo.toml') {
        const sec = txt.split(/\[(?:dev-)?dependencies\]/i).slice(1);
        for (const s of sec) {
          const body = s.split(/\n\[/)[0];
          for (const m of body.matchAll(/^\s*([a-zA-Z0-9_-]+)\s*=/gm)) declared.rs.add(m[1].replace(/-/g, '_').toLowerCase());
        }
      } else if (base === 'package.json') {
        try {
          const pkg = JSON.parse(txt);
          for (const group of [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies]) {
            if (group && typeof group === 'object') Object.keys(group).forEach((k) => declared.js.add(k.toLowerCase()));
          }
        } catch { /* invalid JSON handled by IDE formatter */ }
      } else if (base === 'requirements.txt') {
        for (const l of txt.split('\n')) {
          const m = l.trim().match(/^([a-zA-Z0-9_.-]+)/);
          if (m && !l.trim().startsWith('#')) declared.py.add(m[1].toLowerCase().replace(/-/g, '_'));
        }
      } else if (base === 'go.mod') {
        for (const m of txt.matchAll(/^\s*(?:require\s+)?([a-zA-Z0-9._/-]+\.[a-zA-Z0-9._/-]+)\s+v/gm)) declared.go.add(m[1].toLowerCase());
      }
    }
    return declared;
  }

  function installCmdFor(dep) {
    if (dep.lang === 'rs') return `cargo add ${dep.name}`;
    if (dep.lang === 'js' || dep.lang === 'ts' || dep.lang === 'react') return `npm install ${dep.name}`;
    if (dep.lang === 'go') return `go get ${dep.name}`;
    if (dep.lang === 'py') return `pip install ${dep.name}`;
    return `# install ${dep.name}`;
  }

  function auditManifests(ideFiles, scannedDeps) {
    const declared = parseDeclaredDeps(ideFiles);
    const hasCargo = (ideFiles || []).some((f) => /cargo\.toml$/i.test(f.name));
    const hasPkg = (ideFiles || []).some((f) => /package\.json$/i.test(f.name));
    const missing = [];
    const ok = [];

    for (const d of scannedDeps || []) {
      if (d.kind !== 'external') continue;
      let isDeclared = false;
      const n = d.name.toLowerCase();
      if (d.lang === 'rs') isDeclared = hasCargo && declared.rs.has(n.replace(/-/g, '_'));
      else if (['js', 'ts', 'react'].includes(d.lang)) isDeclared = hasPkg && declared.js.has(n);
      else if (d.lang === 'go') isDeclared = declared.go.has(n);
      else if (d.lang === 'py') isDeclared = declared.py.has(n.replace(/-/g, '_'));
      const item = { ...d, installCmd: installCmdFor(d), missing: !isDeclared };
      if (isDeclared) ok.push(item);
      else missing.push(item);
    }
    return { missing, ok, hasCargo, hasPkg };
  }

  function toolchainInstallHint(langId) {
    const hints = {
      rs: 'winget install Rustlang.Rustup  (or curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh)',
      cpp: 'winget install BrechtSanders.WinLibs.POSIX.UCRT  (or brew/apt install g++)',
      c: 'winget install BrechtSanders.WinLibs.POSIX.UCRT  (or brew/apt install gcc)',
      go: 'winget install GoLang.Go  (or brew install go)',
      js: 'winget install OpenJS.NodeJS.LTS',
      ts: 'npm install -g typescript tsx',
      swift: 'winget install Swift.Toolchain  (or Xcode on macOS)',
      kt: 'winget install JetBrains.Kotlin  (or sdk install kotlin)'
    };
    return hints[langId] || `Install the ${langId.toUpperCase()} compiler/runtime for your OS.`;
  }

  async function fetchPage(url) {
    const clean = String(url || '').trim();
    if (!/^https?:\/\//i.test(clean)) return { ok: false, error: 'Only http:// and https:// URLs are supported.' };
    const enc = encodeURIComponent(clean);
    const endpoints = [];
    if (bridgeUrl) endpoints.push(`${bridgeUrl}/web/fetch?url=${enc}`);
    else endpoints.push(`http://127.0.0.1:8766/web/fetch?url=${enc}`);
    endpoints.push(`http://127.0.0.1:8080/v1/web/fetch?url=${enc}`);
    let lastErr = 'No web fetch proxy reachable.';
    for (const ep of endpoints) {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 6500);
      try {
        const res = await fetch(ep, { signal: ctrl.signal });
        let d = null;
        try { d = await res.json(); } catch (_e) { d = null; }
        if (res.ok && d && d.ok) {
          let domain = d.domain || '';
          if (!domain) {
            try { domain = new URL(d.url || clean).hostname; } catch (_e) { domain = ''; }
          }
          const text = String(d.text || '');
          return {
            ok: true,
            url: d.url || clean,
            domain,
            title: String(d.title || clean),
            headings: Array.isArray(d.headings) ? d.headings : [],
            links: Array.isArray(d.links) ? d.links : [],
            text,
            totalChars: Number(d.totalChars || text.length),
            bytes: Number(d.bytes || text.length),
          };
        }
        if (d && d.error) {
          lastErr = String(d.error);
          if (/only public|blocked|private|loopback|non-public|disallowed|ssrf/i.test(lastErr)) {
            return { ok: false, url: clean, error: lastErr };
          }
        } else if (!res.ok) {
          lastErr = `HTTP ${res.status}`;
        }
      } catch (err) {
        lastErr = err?.message || String(err);
      } finally {
        clearTimeout(tid);
      }
    }
    return { ok: false, url: clean, error: lastErr };
  }

  const api = {
    version: '2.1.0',
    RRF_K,
    classifyIntent,
    setBridgeUrl,
    channelNames: () => Object.values(CHANNELS).map((c) => c.name),
    search,
    optionSearch,
    fetchPage,
    inspectGithub,
    inspectHf,
    inspectKaggle,
    inspectArxiv,
    fuseResults,
    buildGroundedDigest,
    auditManifests,
    toolchainInstallHint,
    clearCache: () => cache.clear()
  };

  root.ConstructUKnowledge = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
