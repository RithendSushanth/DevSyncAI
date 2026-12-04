import { auth } from "@clerk/nextjs/server";
import { SignIn } from "@clerk/nextjs";
import { AuthShell, clerkAuthAppearance } from "@/components/auth-shell";
import { redirect } from "next/navigation";

export default async function SignInPage() {
  const { userId } = await auth();
  if (userId) {
    redirect("/dashboard");
  }

  return (
    <AuthShell
      eyebrow="Repository intelligence for engineering teams"
      headline="Understand the code you inherited."
      description="Sign in to explore your repositories, ask questions grounded in source, and keep your team’s engineering context close."
      cardTitle="Welcome back"
      cardDescription="Sign in to continue to your engineering workspace."
    >
      <SignIn
        path="/sign-in"
        routing="path"
        signUpUrl="/sign-up"
        fallbackRedirectUrl="/sync-user"
        appearance={clerkAuthAppearance}
      />
    </AuthShell>
  );
}
