import { Component, useEffect, type ReactNode } from "react";
import { Layout } from "./components/Layout";
import { Empty } from "./components/ui";
import { settings, useRoute } from "./lib/app";
import { initData } from "./lib/data";
import Home from "./pages/Home";
import { Deals, Library, Rank } from "./pages/Lists";
import Detail from "./pages/Detail";
import { Compare, Discover, Insights } from "./pages/Explore";
import { Me, Setup, Status } from "./pages/Account";

const PAGES: Record<string, () => ReactNode> = { "": Home, rank: Rank, deals: Deals, library: Library, game: Detail, discover: Discover, compare: Compare, insights: Insights, me: Me, status: Status, setup: Setup };

class Boundary extends Component<{ children: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() { return { err: true }; }
  render() {
    return this.state.err ? <div className="card"><Empty title="页面出错了" hint="可以返回首页重试。" action={<button className="btn" onClick={() => { location.hash = "/"; location.reload(); }}>返回首页</button>} /></div> : this.props.children;
  }
}

export default function App() {
  const route = useRoute();
  settings.use();
  useEffect(() => void initData(), []);
  const Page = PAGES[route.parts[0] ?? ""];
  return (
    <Layout>
      <Boundary key={route.path}>
        {Page ? <Page /> : <div className="card"><Empty title="404 · 页面不存在" action={<a className="btn btn-primary" href="#/">返回首页</a>} /></div>}
      </Boundary>
    </Layout>
  );
}
