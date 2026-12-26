import { redirect } from "next/navigation";

// PlayPulse 本体是 playpulse/ 下的静态站（部署到 GitHub Pages）；这里只用于沙盒预览
export default function HomePage() {
  redirect("/playpulse/index.html");
}
