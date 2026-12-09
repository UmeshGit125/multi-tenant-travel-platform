import type { ReactNode } from "react";
import { SkipLink } from "@wl/ui";

export const metadata = { title: "Platform admin", robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (<><SkipLink /><main id="main" tabIndex={-1}>{children}</main></>);
}
