import { useEffect, useMemo, useState } from "react";
import { Columns } from "../components/charts";
import { Cover, Kpi, More, Panel, Seg, Wide, Head } from "../components/ui";
import { useData, type Game } from "../lib/data";
import { countdown, num } from "../lib/util";

type Sort = "smart" | "off" | "hot" | "rating" | "cheap" | "end";

export default function Deals() {
  const data = useData();
  const [off, setOff] = useState(0);
  const [cap, setCap] = useState(0);
  const [q, setQ] = useState(80);
  const [sort, setSort] = useState<Sort>("smart");
  const [n, setN] = useState(48);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  useEffect(() => setN(48), [off, cap, q, sort]);
  const now = Date.now() / 1000;

  const sale = useMemo(() => data.games.filter((g) => g.discount > 0 && g.price > 0), [data.games]);
  const rows = useMemo(() => {
    const smart = (g: Game) => g.wilson ** 3 * (0.4 + g.discount / 100) * Math.log10(g.count + 10);
    const by: Record<Sort, (a: Game, b: Game) => number> = {
      smart: (a, b) => smart(b) - smart(a), off: (a, b) => b.discount - a.discount || b.count - a.count, hot: (a, b) => b.count - a.count,
      rating: (a, b) => b.wilson - a.wilson, cheap: (a, b) => a.price - b.price || b.count - a.count, end: (a, b) => (a.discountEnd || 1e12) - (b.discountEnd || 1e12) || b.count - a.count,
    };
    return sale.filter((g) => g.discount >= off && (!cap || g.price <= cap * 100) && (!q || (g.pct >= q && g.count >= 50)) && (sort !== "end" || g.discountEnd > now)).sort(by[sort]);
  }, [sale, off, cap, q, sort]);
  const ending = useMemo(() => sale.filter((g) => g.discountEnd > now && g.count > 3000 && g.pct >= 85).sort((a, b) => a.discountEnd - b.discountEnd || b.count - a.count).slice(0, 8), [sale]);
  const bins = useMemo(() => Array.from({ length: 10 }, (_, i) => ({ label: `${i * 10}%`, value: sale.filter((g) => Math.min(9, Math.floor(g.discount / 10)) === i).length })), [sale]);
  const great = useMemo(() => sale.filter((g) => g.discount >= 75 && g.pct >= 90 && g.count >= 500).length, [sale]);

  return (
    <>
      <h1 className="m-0 text-[20px] font-extrabold">特惠</h1>
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="grid grid-cols-2 gap-2">
          <Kpi label="正在打折" value={num(sale.length)} sub="国区可购买" color="var(--accent)" />
          <Kpi label="好评且 75% 以上折扣" value={num(great)} sub="90%+ 好评，500+ 评测" color="var(--up)" />
          <Kpi label="3 天内结束" value={num(sale.filter((g) => g.discountEnd > now && g.discountEnd < now + 3 * 86400).length)} />
          <Kpi label="¥10 以内好评" value={num(sale.filter((g) => g.price <= 1000 && g.pct >= 80 && g.count >= 100).length)} />
        </div>
        <Panel title="折扣力度分布" extra="点击筛选"><Columns height={100} data={bins} onPick={(_, i) => setOff(off === i * 10 ? 0 : i * 10)} active={(_, i) => i * 10 >= off} /></Panel>
      </div>
      {ending.length > 0 && (
        <>
          <Head title="好评大作 · 最快结束" />
          <div className="wides">{ending.map((g) => <Wide key={g.id} g={g} note={<span className="text-accent">剩余 <b className="num">{countdown(g.discountEnd - now)}</b></span>} />)}</div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Seg value={sort} onChange={setSort} options={[["smart", "智能推荐"], ["off", "折扣最大"], ["hot", "最热门"], ["rating", "口碑最好"], ["cheap", "最便宜"], ["end", "快结束"]]} />
        <Seg value={off} onChange={setOff} options={[[0, "全部折扣"], [50, "≥50%"], [70, "≥70%"], [90, "≥90%"]]} />
        <Seg value={cap} onChange={setCap} options={[[0, "不限价"], [10, "¥10"], [30, "¥30"], [60, "¥60"], [120, "¥120"]]} />
        <Seg value={q} onChange={setQ} options={[[0, "全部口碑"], [70, "70%+"], [80, "80%+"], [90, "90%+"]]} />
        <span className="ml-auto text-mute"><b className="num text-fg">{num(rows.length)}</b> 款</span>
      </div>
      <div className="wides">{rows.slice(0, n).map((g) => <Cover key={g.id} g={g} note={g.discountEnd > now ? `剩 ${Math.ceil((g.discountEnd - now) / 86400)} 天` : undefined} />)}</div>
      <More total={rows.length} shown={Math.min(n, rows.length)} onMore={() => setN((x) => x + 48)} />
    </>
  );
}
