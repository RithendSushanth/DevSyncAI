import { auth } from "@clerk/nextjs/server";
import { SignUp } from "@clerk/nextjs";
import { AuthShell, clerkAuthAppearance } from "@/components/auth-shell";
import { redirect } from "next/navigation";

export default async function SignUpPage() {
  const { userId } = await auth();
  if (userId) {
    redirect("/dashboard");
  }

  return (
    <AuthShell
      eyebrow="Repository intelligence for engineering teams"
      headline="Make unfamiliar code feel familiar."
      description="Create an account to connect the repositories your team builds on and get useful, source-linked context."
      cardTitle="Create your account"
      cardDescription="Set up your access to the DevSyncAI workspace."
    >
      <SignUp
        path="/sign-up"
        routing="path"
        signInUrl="/sign-in"
        fallbackRedirectUrl="/sync-user"
        appearance={clerkAuthAppearance}
      />
    </AuthShell>
  );
}
