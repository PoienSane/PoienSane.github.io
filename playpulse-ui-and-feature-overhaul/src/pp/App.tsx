"use client";
import { Component, useEffect, type ComponentType, type ReactNode } from "react";
import { Shell } from "./components/shell";
import { Empty, Skeleton } from "./components/ui";
import { initData, useData } from "./lib/data";
import { sb } from "./lib/cloud";
import { useRoute } from "./lib/util";
import Compare from "./pages/Compare";
import Detail from "./pages/Detail";
import { Discover, Insights, Tags } from "./pages/Explore";
import Home from "./pages/Home";
import { Deals, LibraryPage, Rank } from "./pages/Lists";
import Pulse from "./pages/Pulse";
import Shelf from "./pages/Shelf";
import { HelpPage, SettingsPage, StatusPage } from "./pages/System";

const PAGES: Record<string, ComponentType> = {
  "": Home, pulse: Pulse, rank: Rank, deals: Deals, library: LibraryPage, game: Detail, discover: Discover, compare: Compare, tags: Tags,
  insights: Insights, shelf: Shelf, status: StatusPage, settings: SettingsPage, help: HelpPage,
  // 兼容原版链接
  me: Shelf, setup: StatusPage,
};
const TITLES: Record<string, string> = { "": "总览", pulse: "增量动态", rank: "榜单", deals: "折扣", library: "游戏库", discover: "选游台", compare: "对比", tags: "标签", insights: "市场洞察", shelf: "收藏夹", status: "数据状态", settings: "设置", help: "帮助" };
// 这些页面不依赖游戏目录
const OFFLINE_OK = new Set(["settings", "help", "status", "setup"]);

class Boundary extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: "" };
  static getDerivedStateFromError(e: Error) {
    return { err: e.message || "未知错误" };
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card">
        <Empty title="这个页面出错了" hint={this.state.err} action={<button className="btn btn-primary" onClick={() => { location.hash = "/"; location.reload(); }}>返回首页</button>} />
      </div>
    );
  }
}

export default function App() {
  const route = useRoute();
  const data = useData();
  const key = route.parts[0] ?? "";
  useEffect(() => { void initData(); sb(); }, []);
  useEffect(() => {
    const game = key === "game" ? data.byId.get(Number(route.parts[1]))?.name : undefined;
    document.title = `${game ?? TITLES[key] ?? "页面"} · PlayPulse`;
  }, [key, route.path, data.status]);
  const Page = PAGES[key];
  let body: ReactNode;
  if (!Page) body = <div className="card"><Empty title="404 · 页面不存在" action={<a className="btn btn-primary" href="#/">返回首页</a>} /></div>;
  else if (data.status === "ready" || OFFLINE_OK.has(key)) body = <Page />;
  else if (data.status === "error") body = <div className="card"><Empty title="游戏目录加载失败" hint="请检查网络后重试。" action={<button className="btn btn-primary" onClick={() => void initData()}>重试</button>} /></div>;
  else body = (<><Skeleton h={260} /><div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={104} />)}</div><Skeleton h={380} /></>);
  return (
    <Shell>
      <Boundary key={route.path}>
        <div className="page space-y-5">{body}</div>
      </Boundary>
    </Shell>
  );
}
