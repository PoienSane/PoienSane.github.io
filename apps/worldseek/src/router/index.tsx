import { useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from "react";

export function currentPath(): string {
  const hash = window.location.hash.replace(/^#/, "");
  return hash.startsWith("/") ? hash : "/";
}

export function usePathname(): string {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const update = () => setPath(currentPath());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return path;
}

export function navigate(href: string, replace = false) {
  const target = href.startsWith("/") ? href : `/${href}`;
  if (replace) window.history.replaceState(null, "", `#${target}`);
  else window.location.hash = target;
  window.scrollTo({ top: 0, behavior: "auto" });
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function useRouter() {
  return {
    push: (href: string) => navigate(href),
    replace: (href: string) => navigate(href, true),
    back: () => window.history.back(),
  };
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string; children?: ReactNode };
export function Link({ href, children, ...props }: LinkProps) {
  const external = /^(?:[a-z]+:)?\/\//i.test(href) || href.startsWith("mailto:");
  return <a {...props} href={external ? href : `#${href.startsWith("/") ? href : `/${href}`}`}>{children}</a>;
}
