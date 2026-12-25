// PlayPulse 数据采集器（Node 20+）
// 用法：node collector/collect.mjs full | live
// 有 SUPABASE_SECRET_KEY 时写入 Supabase；总是写出 src/data/seed.json（内置数据）。
import fs from "node:fs";
import jpeg from "jpeg-js";

const MODE = process.argv[2] === "live" ? "live" : "full";
const SB_URL = process.env.SUPABASE_URL || "https://uvtjqjupolxopneaeftd.supabase.co";
const SB_KEY = process.env.SUPABASE_SECRET_KEY || "";
const SEED = "src/data/seed.json";
const MAX_GAMES = Number(process.env.MAX_GAMES || 420);
const API = "https://api.steampowered.com";
const STORE = "https://store.steampowered.com";
const CDN = "https://shared.akamai.steamstatic.com/store_item_assets/";
const REGIONS = ["US", "JP", "RU", "BR", "IN", "UA", "KZ", "HK"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Math.floor(Date.now() / 1000);
const failures = {};

async function get(url, { json = true, tries = 3, label = "req" } = {}) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (res.status === 429) {
        await sleep(30000 * (i + 1));
        continue;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      return json ? await res.json() : Buffer.from(await res.arrayBuffer());
    } catch {
      await sleep(1200 * (i + 1));
    }
  }
  failures[label] = (failures[label] || 0) + 1;
  return null;
}

async function pool(items, size, gap, fn) {
  let i = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (i < items.length) {
        const k = i++;
        await fn(items[k], k);
        if (gap) await sleep(gap);
      }
    }),
  );
}

async function getItems(ids, country, language, data_request) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 40) {
    const input = {
      ids: ids.slice(i, i + 40).map((appid) => ({ appid })),
      context: { language, country_code: country },
      data_request,
    };
    const d = await get(`${API}/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`, { label: "items" });
    for (const it of d?.response?.store_items || []) if (it.success === 1) out.set(it.appid ?? it.id, it);
    await sleep(250);
  }
  return out;
}

function priceOf(it) {
  const o = it?.best_purchase_option;
  if (!o) return null;
  const final = Number(o.final_price_in_cents);
  const initial = Number(o.original_price_in_cents || o.final_price_in_cents);
  const end = o.active_discounts?.[0]?.discount_end_date || 0;
  return [final, initial, o.discount_pct || 0, end];
}

async function searchIds(query, pages) {
  const ids = [];
  for (let p = 0; p < pages; p++) {
    const d = await get(`${STORE}/search/results/?${query}&json=1&count=50&start=${p * 50}&cc=cn&category1=998`, { label: "search" });
    for (const it of d?.items || []) {
      const m = it.logo?.match(/\/apps\/(\d+)\//);
      if (m) ids.push(Number(m[1]));
    }
    await sleep(700);
  }
  return ids;
}

async function sb(path, opts = {}) {
  const headers = { apikey: SB_KEY, "Content-Type": "application/json", ...(opts.headers || {}) };
  if (SB_KEY.startsWith("ey")) headers.Authorization = `Bearer ${SB_KEY}`;
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, { ...opts, headers });
  if (!res.ok) throw new Error(`Supabase ${path.split("?")[0]} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}
async function upsert(table, rows, conflict) {
  for (let i = 0; i < rows.length; i += 500) {
    await sb(`${table}?on_conflict=${conflict}`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(rows.slice(i, i + 500)),
    });
  }
}

async function loadPrevious() {
  if (SB_KEY) {
    const rows = await sb("snapshots?select=id,data");
    const cat = rows.find((r) => r.id === "catalog")?.data;
    const live = rows.find((r) => r.id === "live")?.data;
    if (cat) {
      if (live) applyLive(cat, live);
      return cat;
    }
  }
  return fs.existsSync(SEED) ? JSON.parse(fs.readFileSync(SEED, "utf8")) : null;
}

function applyLive(cat, live) {
  for (const g of cat.games) {
    const l = live.g?.[g.id];
    if (l) Object.assign(g, l);
  }
  cat.site = live.site || cat.site;
  cat.at = live.at || cat.at;
}

const prevHistory = (old, ts, ccu) => {
  const h = (old?.h || []).filter((p) => p[0] > ts - 72 * 3600 && ts - p[0] > 600);
  if (ccu != null) h.push([ts, ccu]);
  return h;
};
const prevPrices = (old, ts, pr) => {
  const ph = [...(old?.ph || [])];
  const last = ph[ph.length - 1];
  if (pr && (!last || last[1] !== pr[0] || last[2] !== pr[2])) ph.push([ts, pr[0], pr[2]]);
  return ph.slice(-60);
};

async function charts() {
  const a = await get(`${API}/ISteamChartsService/GetGamesByConcurrentPlayers/v1/`, { label: "charts" });
  const b = await get(`${API}/ISteamChartsService/GetMostPlayedGames/v1/`, { label: "charts" });
  const conc = new Map((a?.response?.ranks || []).map((r) => [r.appid, r]));
  const most = new Map((b?.response?.ranks || []).map((r) => [r.appid, r]));
  return { conc, most };
}

async function currentPlayers(ids) {
  const out = new Map();
  await pool(ids, 4, 60, async (id) => {
    const d = await get(`${API}/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${id}`, { tries: 2, label: "players" });
    if (d?.response?.result === 1) out.set(id, d.response.player_count);
  });
  return out;
}

async function siteSeries(old) {
  const d = await get(`${STORE}/stats/userdata.json`, { label: "site" });
  const map = new Map((old || []).map((p) => [p[0], p[1]]));
  // 按 30 分钟分桶取最后一个值
  for (const [ms, v] of d?.[0]?.data || []) map.set(Math.floor(ms / 1800000) * 1800, v);
  return [...map].sort((x, y) => x[0] - y[0]).filter((p) => p[0] > now() - 14 * 86400);
}

function accent(buf) {
  try {
    const { data, width, height } = jpeg.decode(buf, { useTArray: true });
    let r = 0, g = 0, b = 0, w = 0;
    for (let i = 0; i < width * height; i += 7) {
      const R = data[i * 4], G = data[i * 4 + 1], B = data[i * 4 + 2];
      const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      const k = ((mx - mn) / 255) ** 2 + 0.01;
      r += R * k; g += G * k; b += B * k; w += k;
    }
    return "#" + [r, g, b].map((v) => Math.round(v / w).toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined;
  }
}

async function full(prev) {
  console.log("1/6 榜单与候选名单");
  const { conc, most } = await charts();
  const featured = await get(`${STORE}/api/featuredcategories?cc=cn&l=schinese`, { label: "featured" });
  const feat = (k) => (featured?.[k]?.items || []).filter((x) => x.type === 0).map((x) => x.id);
  const top = await searchIds("filter=topsellers", 3);
  const specials = await searchIds("specials=1&filter=topsellers", 3);
  const rated = await searchIds("sort_by=Reviews_DESC", 2);
  const fresh = await searchIds("filter=popularnew&sort_by=Released_DESC", 2);
  let requested = [];
  if (SB_KEY) requested = (await sb("track_requests?select=appid&order=created_at.desc&limit=80")).map((r) => r.appid);
  const ids = [...new Set([
    ...requested, ...conc.keys(), ...most.keys(), ...top.slice(0, 100), ...fresh, ...feat("new_releases"),
    ...feat("specials"), ...specials, ...rated, ...(prev?.games || []).map((g) => g.id),
  ])].slice(0, MAX_GAMES + 60);

  console.log(`2/6 商店资料 ${ids.length} 款`);
  const req = {
    include_reviews: true, include_basic_info: true, include_tag_count: 8, include_release: true,
    include_platforms: true, include_assets: true, include_screenshots: true,
    include_all_purchase_options: true, include_supported_languages: true,
  };
  const zh = await getItems(ids, "CN", "schinese", req);
  const en = await getItems(ids, "US", "english", {});
  const tagList = await get(`${API}/IStoreService/GetTagList/v1/?language=schinese`, { label: "tags" });
  const tagNames = new Map((tagList?.response?.tags || []).map((t) => [t.tagid, t.name]));
  const regions = {};
  for (const cc of REGIONS) regions[cc] = await getItems(ids, cc, "english", { include_all_purchase_options: true });
  const fx = await get("https://open.er-api.com/v6/latest/CNY", { label: "fx" });

  const kept = ids.filter((id) => zh.get(id) && zh.get(id).type === 0).slice(0, MAX_GAMES);
  const ccu = await currentPlayers(kept);
  const old = new Map((prev?.games || []).map((g) => [g.id, g]));
  const ts = now();
  const usedTags = new Set();

  const games = kept.map((id) => {
    const it = zh.get(id), o = old.get(id), A = it.assets || {}, info = it.basic_info || {};
    const c = conc.get(id), m = most.get(id);
    const lang = (it.supported_languages || []).find((l) => l.elanguage === 6);
    const file = (f) => (f ? A.asset_url_format?.replace("${FILENAME}", f) : undefined);
    const tags = (it.tags || []).filter((t) => tagNames.has(t.tagid)).map((t) => [t.tagid, t.weight]);
    tags.forEach((t) => usedTags.add(t[0]));
    const pr = priceOf(it);
    const reg = {};
    for (const cc of REGIONS) {
      const p = priceOf(regions[cc].get(id));
      if (p) reg[cc] = p[0];
    }
    const rv = it.reviews?.summary_filtered, cn = it.reviews?.summary_language_specific;
    const name = it.name, enName = en.get(id)?.name;
    return {
      id, n: name, en: enName && enName !== name ? enName : undefined,
      free: it.is_free ? 1 : undefined,
      rel: it.release?.steam_release_date || it.release?.original_release_date,
      soon: it.release?.is_coming_soon ? 1 : undefined,
      dev: (info.developers || []).map((x) => x.name).slice(0, 2),
      pub: (info.publishers || []).map((x) => x.name).slice(0, 2),
      desc: (info.short_description || "").replace(/\s+/g, " ").slice(0, 180),
      tags,
      zh: lang?.supported ? (lang.full_audio ? 2 : 1) : 0,
      os: (it.platforms?.windows ? 1 : 0) | (it.platforms?.mac ? 2 : 0) | (it.platforms?.steamos_linux || it.platforms?.linux ? 4 : 0),
      deck: it.platforms?.steam_deck_compat_category || 0,
      ctl: it.categories?.controller_categoryids?.includes(28) ? 2 : it.categories?.controller_categoryids?.length ? 1 : 0,
      coop: (it.categories?.supported_player_categoryids || []).some((x) => [9, 38, 39].includes(x)) ? 1 : undefined,
      h_: file(A.header), c_: file(A.small_capsule), p_: file(A.library_capsule), e_: file(A.library_hero),
      ic: A.community_icon,
      shots: (it.screenshots?.all_ages_screenshots || []).slice(0, 4).map((s) => s.filename),
      pr, reg,
      rv: rv ? [rv.review_count, rv.percent_positive] : undefined,
      cn: cn ? [cn.review_count, cn.percent_positive] : undefined,
      col: o?.col, mo: o?.mo, dy: o?.dy, own: o?.own, play: o?.play, news: o?.news, ach: o?.ach,
      ccu: ccu.get(id) ?? c?.concurrent_in_game,
      peak: c?.peak_in_game ?? m?.peak_in_game,
      r: c?.rank, mr: m?.rank, lw: m?.last_week_rank,
      ts_: top.indexOf(id) >= 0 ? top.indexOf(id) + 1 : undefined,
      h: prevHistory(o, ts, ccu.get(id)),
      ph: prevPrices(o, ts, pr),
    };
  });

  const out = {
    v: 1, at: ts, start: prev?.start || ts,
    tags: Object.fromEntries([...usedTags].map((t) => [t, tagNames.get(t)])),
    fx: fx?.rates ? { at: fx.time_last_update_unix, r: Object.fromEntries(["USD", "JPY", "RUB", "BRL", "INR", "UAH", "KZT", "HKD"].map((k) => [k, fx.rates[k]])) } : prev?.fx,
    games,
    site: await siteSeries(prev?.site),
  };

  console.log("3/6 封面主色与图片校验");
  await pool(games, 8, 0, async (g) => {
    if (g.col || !g.c_) return;
    const buf = await get(CDN + g.c_, { json: false, tries: 2, label: "image" });
    if (buf) g.col = accent(buf);
    else delete g.c_;
  });
  save(out);

  console.log("4/6 评价历史（较慢）");
  await pool(games, 3, 450, async (g, k) => {
    const d = await get(`${STORE}/appreviewhistogram/${g.id}?l=schinese`, { label: "histogram" });
    const res = d?.results;
    if (res) {
      const pack = (x) => [x.date, x.recommendations_up, x.recommendations_down];
      g.mo = (res.rollups || []).slice(-36).map(pack);
      g.dy = (res.recent || []).slice(-30).map(pack);
    }
    if (k % 100 === 0) console.log("  ", k, "/", games.length);
  });
  save(out);

  console.log("5/6 新闻与成就");
  await pool(games, 4, 100, async (g) => {
    const n = await get(`${API}/ISteamNews/GetNewsForApp/v2/?appid=${g.id}&count=4&maxlength=1&feeds=steam_community_announcements`, { tries: 2, label: "news" });
    if (n?.appnews) g.news = n.appnews.newsitems.map((x) => [x.date, x.title.slice(0, 80), x.gid]);
    const a = await get(`${API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${g.id}`, { tries: 1, label: "ach" });
    const list = a?.achievementpercentages?.achievements;
    if (list?.length) {
      const b = Array(10).fill(0);
      for (const x of list) b[Math.min(9, Math.floor(Number(x.percent) / 10))]++;
      g.ach = b;
    }
  });
  save(out);

  console.log("6/6 SteamSpy 估算（限速 1 次/秒）");
  const needSpy = games.filter((g) => !g.own);
  for (const g of needSpy) {
    const d = await get(`https://steamspy.com/api.php?request=appdetails&appid=${g.id}`, { tries: 2, label: "steamspy" });
    if (d?.owners) {
      g.own = d.owners.split("..").map((s) => Number(s.replace(/\D/g, "")));
      if (d.average_forever) g.play = [d.average_forever, d.median_forever];
    }
    await sleep(1050);
  }
  return out;
}

async function live(prev) {
  if (!prev) throw new Error("没有基础目录，请先运行 full");
  const ids = prev.games.map((g) => g.id);
  const { conc, most } = await charts();
  const items = await getItems(ids, "CN", "schinese", { include_all_purchase_options: true });
  const ccu = await currentPlayers(ids);
  const ts = now();
  for (const g of prev.games) {
    const c = conc.get(g.id), m = most.get(g.id);
    const pr = items.has(g.id) ? priceOf(items.get(g.id)) : g.pr;
    const n = ccu.get(g.id);
    g.h = prevHistory(g, ts, n);
    g.ph = prevPrices(g, ts, pr);
    Object.assign(g, { pr, ccu: n ?? g.ccu, peak: c?.peak_in_game ?? m?.peak_in_game ?? g.peak, r: c?.rank, mr: m?.rank, lw: m?.last_week_rank });
  }
  prev.site = await siteSeries(prev.site);
  prev.at = ts;
  return prev;
}

function save(data) {
  fs.mkdirSync("src/data", { recursive: true });
  fs.writeFileSync(SEED, JSON.stringify(data));
}

const livePart = (d) => ({
  at: d.at,
  site: d.site,
  g: Object.fromEntries(d.games.map((g) => [g.id, { ccu: g.ccu, peak: g.peak, r: g.r, mr: g.mr, lw: g.lw, pr: g.pr, h: g.h, ph: g.ph }])),
});

async function publish(data, started) {
  if (!SB_KEY) {
    console.log("未配置 SUPABASE_SECRET_KEY，仅写出本地数据文件");
    return;
  }
  const iso = (t) => new Date(t * 1000).toISOString();
  const at = iso(data.at);
  const snaps = [{ id: "live", data: livePart(data), updated_at: at }];
  if (MODE === "full") snaps.push({ id: "catalog", data, updated_at: at });
  await upsert("snapshots", snaps, "id");
  await upsert("player_counts", data.games.filter((g) => g.ccu != null).map((g) => ({ appid: g.id, ts: at, players: g.ccu })), "appid,ts");
  await upsert("site_stats", data.site.slice(-96).map((p) => ({ ts: iso(p[0]), online: p[1] })), "ts");
  const prices = data.games.flatMap((g) => (g.ph || []).filter((p) => MODE === "full" || p[0] >= data.at - 5).map((p) => ({ appid: g.id, cc: "CN", ts: iso(p[0]), price: p[1], discount: p[2] })));
  if (prices.length) await upsert("price_history", prices, "appid,cc,ts");
  if (MODE === "full") await sb("rpc/rollup_players", { method: "POST", body: "{}" });
  await sb("sync_runs", {
    method: "POST",
    body: JSON.stringify({ job: MODE, started_at: iso(started), ok: true, rows: data.games.length, message: JSON.stringify(failures).slice(0, 500) }),
  });
}

const started = now();
try {
  const prev = await loadPrevious();
  const data = MODE === "full" ? await full(prev) : await live(prev);
  if (data.games.length < 50) throw new Error("采集到的游戏过少，放弃写入");
  save(data);
  await publish(data, started);
  console.log(`完成：${data.games.length} 款，耗时 ${now() - started}s，失败统计`, failures);
} catch (e) {
  console.error(e.message);
  if (SB_KEY) await sb("sync_runs", { method: "POST", body: JSON.stringify({ job: MODE, ok: false, rows: 0, message: String(e.message).slice(0, 500) }) }).catch(() => {});
  process.exit(1);
}
