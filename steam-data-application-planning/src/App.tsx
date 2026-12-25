import { useEffect, useMemo, useState } from "react";
import { Shell } from "./components/Shell";
import { Btn, Empty } from "./components/ui";
import { DataCtx, enrich, loadCloud, seed } from "./lib/data";
import { savedScroll, useRoute } from "./lib/router";
import { StoreProvider, useStore } from "./lib/store";
import { supabase } from "./lib/supabase";
import type { Catalog } from "./lib/types";
import Compare from "./pages/Compare";
import Deals from "./pages/Deals";
import Discover from "./pages/Discover";
import GamePage from "./pages/Game";
import Home from "./pages/Home";
import Insights from "./pages/Insights";
import Me from "./pages/Me";
import Rankings from "./pages/Rankings";
import Status from "./pages/Status";

const TITLES: Record<string, string> = { rankings: "榜单", deals: "折扣", discover: "发现", compare: "对比", insights: "洞察", me: "我的", status: "数据状态" };

function Routes() {
  const { parts, path } = useRoute();
  useStore(); // 偏好变化（如数字单位）时刷新页面内容
  const page = parts[0] ?? "";
  useEffect(() => {
    if (page !== "game") {
      document.title = TITLES[page] ? `${TITLES[page]} - PlayPulse` : "PlayPulse - Steam 数据站";
      requestAnimationFrame(() => window.scrollTo(0, savedScroll(path)));
    }
  }, [path]); // eslint-disable-line
  switch (page) {
    case "": return <Home />;
    case "rankings": return <Rankings />;
    case "deals": return <Deals />;
    case "discover": return <Discover />;
    case "compare": return <Compare />;
    case "insights": return <Insights />;
    case "game": return <GamePage id={Number(parts[1])} />;
    case "me": return <Me />;
    case "status": return <Status />;
    default: return <Empty title="页面不存在" action={<Btn onClick={() => (location.hash = "#/")}>回到首页</Btn>} />;
  }
}

export default function App() {
  const [cat, setCat] = useState<Catalog>(seed);
  const [source, setSource] = useState<"seed" | "cloud">("seed");
  const [dbReady, setReady] = useState<boolean | null>(null);
  const [live, setLive] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const refresh = () => loadCloud().then((r) => {
      if (!alive) return;
      setReady(r.ready);
      if (r.cat) { setCat(r.cat); setSource("cloud"); }
    }).catch(() => alive && setReady(false));
    refresh();
    const t = setInterval(() => document.visibilityState === "visible" && refresh(), 10 * 60 * 1000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  // 实时：新的全站在线记录写入时刷新顶部数字
  useEffect(() => {
    if (!dbReady) return;
    const ch = supabase.channel("site").on("postgres_changes", { event: "INSERT", schema: "public", table: "site_stats" }, (p) => {
      const row = p.new as { online: number; ts: string };
      if (Date.parse(row.ts) / 1000 >= seed.at) setLive(row.online);
    }).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [dbReady]);

  const games = useMemo(() => enrich(cat), [cat]);
  const value = useMemo(() => ({ cat, games, byId: new Map(games.map((g) => [g.id, g])), source, dbReady, live }), [cat, games, source, dbReady, live]);

  return (
    <StoreProvider>
      <DataCtx.Provider value={value}>
        <Shell><Routes /></Shell>
      </DataCtx.Provider>
    </StoreProvider>
  );
}
