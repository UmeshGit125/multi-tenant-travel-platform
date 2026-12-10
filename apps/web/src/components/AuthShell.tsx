import type { ReactNode } from "react";
import { Container } from "@wl/ui";
import { getTenantCtx } from "@/lib/tenant-data";

/** Desktop: brand panel on the left, form on the right. Mobile: form only. */
export async function AuthShell({ heading, text, children }: { heading: string; text: string; children: ReactNode }) {
  const ctx = await getTenantCtx();
  return (
    <div className="wl-auth">
      <Container className="wl-auth__grid">
        <aside className="wl-auth__aside">
          <p className="wl-eyebrow">{ctx?.config.brand.name}</p>
          <h2>{heading}</h2>
          <p>{text}</p>
        </aside>
        <div>{children}</div>
      </Container>
    </div>
  );
}
