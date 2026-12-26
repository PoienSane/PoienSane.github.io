import { Component, useEffect, type ComponentType, type ReactNode } from "react";
import { Shell, TITLES } from "./components/shell";
import { Empty, Skeleton } from "./components/ui";
import { initData, prefetchAll, retryInit, useData } from "./lib/data";
import { go, useRoute } from "./lib/util";
import Compare from "./pages/Compare";
import Detail from "./pages/Detail";
import { Discover, Insights, SearchPage, Tags, TagPage } from "./pages/Explore";
import Home from "./pages/Home";
import { Deals, Library, Rank } from "./pages/Lists";
import Pulse from "./pages/Pulse";
import Shelf from "./pages/Shelf";
import { HelpPage, SettingsPage, StatusPage } from "./pages/System";

const PAGES: Record<string, ComponentType> = {
  "": Home,
  pulse: Pulse,
  rank: Rank,
  deals: Deals,
  library: Library,
  game: Detail,
  discover: Discover,
  compare: Compare,
  tags: Tags,
  tag: TagPage,
  insights: Insights,
  search: SearchPage,
  shelf: Shelf,
  status: StatusPage,
  settings: SettingsPage,
  help: HelpPage,
  // 兼容旧版链接
  me: Shelf,
  setup: StatusPage,
  fav: Shelf,
};
// 这些页面不依赖游戏目录，数据没准备好也能打开
const OFFLINE_OK = new Set(["settings", "help", "status", "setup"]);

class Boundary extends Component<{ children: ReactNode; onHome: () => void }, { err: string }> {
  state = { err: "" };
  static getDerivedStateFromError(e: Error) {
    return { err: e.message || "未知错误" };
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card">
        <Empty
          title="这个页面出错了"
          hint={`${this.state.err}。可以返回首页重试；如果反复出现，请在「帮助与反馈」里告诉我们当时的操作。`}
          action={
            <>
              <button className="btn btn-primary" onClick={this.props.onHome}>返回首页</button>
              <button className="btn" onClick={() => location.reload()}>重新加载</button>
            </>
          }
        />
      </div>
    );
  }
}

function DataError() {
  const data = useData();
  return (
    <div className="card">
      <Empty
        title="游戏目录加载失败"
        hint={`${data.loadError || "网络请求被拦截"}。可能是网络不稳定，或部署时 data/ 目录缺失；重试通常就能恢复。`}
        action={
          <>
            <button className="btn btn-primary" onClick={() => { void retryInit().then(() => void initData()); }}>重试</button>
            <button className="btn" onClick={() => location.reload()}>刷新页面</button>
          </>
        }
      />
    </div>
  );
}

function Loading() {
  return (
    <>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={62} />)}
      </div>
      <Skeleton h={190} />
      <div className="grid gap-2 lg:grid-cols-3">
        <Skeleton h={240} />
        <Skeleton h={240} />
        <Skeleton h={240} />
      </div>
      <Skeleton h={300} />
    </>
  );
}

export default function App() {
  const route = useRoute();
  const data = useData();
  const key = route.parts[0] ?? "";
  useEffect(() => { void initData(); }, []);
  // 首屏渲染完再在后台补齐长尾分片，让「19.5 万款」真正能用
  useEffect(() => {
    const idle = (cb: () => void) => (typeof requestIdleCallback === "function" ? requestIdleCallback(cb, { timeout: 4000 }) : setTimeout(cb, 2500));
    const id = idle(() => void prefetchAll());
    return () => {
      if (typeof cancelIdleCallback === "function") cancelIdleCallback(id as number);
      else clearTimeout(id as number);
    };
  }, []);
  useEffect(() => {
    const game = key === "game" ? data.byId.get(Number(route.parts[1]))?.name : undefined;
    document.title = `${game ?? TITLES[key] ?? "页面"} · PlayPulse`;
  }, [key, route.path, data.status]);

  const Page = PAGES[key];
  let body: ReactNode;
  if (!Page) {
    body = (
      <div className="card">
        <Empty
          title="404 · 页面不存在"
          hint={`没有找到「${route.path}」对应的页面。可以回到总览，或按 ⌘K 搜索游戏。`}
          action={<><button className="btn btn-primary" onClick={() => go("/")}>返回总览</button><button className="btn" onClick={() => go("/library")}>浏览游戏库</button></>}
        />
      </div>
    );
  } else if (data.status === "ready" || OFFLINE_OK.has(key) || data.games.length > 0) body = <Page />;
  else if (data.status === "loading") body = <Loading />;
  else body = <DataError />;

  return (
    <Shell>
      <Boundary key={route.path} onHome={() => go("/")}>
        <div className="page space-y-2.5">{body}</div>
      </Boundary>
    </Shell>
  );
}
