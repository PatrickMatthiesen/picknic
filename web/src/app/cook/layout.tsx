import type { ReactNode } from "react";
import { AppNav } from "@/app/_components/app-nav";
import { requireAppAuthContext, resolveActiveMembership } from "@/lib/auth-context";
import { makeCookingScope } from "@/lib/cooking-session";
import "./cook.css";

export default async function CookLayout({ children }: { children: ReactNode }) {
  const { userId, organizationId } = await requireAppAuthContext();
  const membership = await resolveActiveMembership(userId, organizationId);
  const cookingScope = membership ? makeCookingScope(userId, membership.householdId) : undefined;

  return (
    <main className="app-theme-page app-shell">
      <AppNav cookingScope={cookingScope} currentPath="/cook" />
      <div className="cook-workspace">{children}</div>
    </main>
  );
}
