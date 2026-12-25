import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import LoginForm from "@/components/LoginForm";
import SignInCard from "@/components/SignInCard";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  if (await getCurrentUser()) redirect("/patients");
  const { reset } = await searchParams;

  return (
    <SignInCard subtitle="Practice Manager — sign in">
      {reset && (
        <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          Your password is changed. Sign in with the new one.
        </p>
      )}
      <LoginForm />
      <p className="mt-4 text-center text-sm">
        <Link href="/forgot-password" className="text-teal-700 hover:underline dark:text-teal-400">Forgot password?</Link>
      </p>
    </SignInCard>
  );
}
