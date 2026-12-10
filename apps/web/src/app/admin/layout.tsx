import type { ReactNode } from "react";
import { DEFAULT_CONFIG } from "@wl/config";
import { SkipLink } from "@wl/ui";
import { themeCss } from "@/lib/theme";

export const metadata = { title: "Platform admin", robots: { index: false, follow: false } };

// Admin is unthemed: platform default tokens, including the derived contrast-safe ones.
const css = themeCss(DEFAULT_CONFIG("Platform").brand);

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (<><style id="admin-theme" dangerouslySetInnerHTML={{ __html: css }} /><SkipLink /><main id="main" tabIndex={-1}>{children}</main></>);
}
