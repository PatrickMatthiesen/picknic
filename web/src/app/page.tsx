import Link from "next/link";
import { redirect } from "next/navigation";
import { withAuth } from "@workos-inc/authkit-nextjs";

export default async function Home() {
  const { user } = await withAuth();
  if (user) {
    redirect("/recipes");
  }

  return (
    <main className="app-theme-page px-6 py-12">
      <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col items-start justify-center gap-6">
        <p className="font-recipe text-4xl font-semibold tracking-tight">Picknic</p>
        <h1 className="font-recipe text-4xl leading-tight font-medium">
          Your household cookbook, kept warm and useful.
        </h1>
        <p className="app-theme-muted max-w-md text-base leading-relaxed">
          Collect recipes from anywhere, scale and convert them cleanly in the kitchen, and turn a few picks into your
          weekly plan and grocery list.
        </p>
        <div className="mt-2 flex flex-wrap gap-3">
          <Link className="app-theme-primary-button px-5 py-2.5 text-sm font-medium" href="/sign-in">
            Sign in
          </Link>
          <Link className="app-theme-secondary-button px-5 py-2.5 text-sm font-medium" href="/sign-up">
            Create account
          </Link>
        </div>
      </div>
    </main>
  );
}
