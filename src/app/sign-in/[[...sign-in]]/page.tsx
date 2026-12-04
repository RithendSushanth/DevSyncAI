import { SignIn } from "@clerk/nextjs";
import { Braces } from "lucide-react";
import Link from "next/link";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function SignInPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/20 px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <Link
          href="/"
          className="mx-auto flex w-fit items-center gap-2 font-semibold"
        >
          <div className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Braces className="size-4" />
          </div>
          DevSyncAI
        </Link>
        <Card>
          <CardHeader className="text-center">
            <CardTitle className="text-2xl">Welcome back</CardTitle>
            <CardDescription>
              Sign in to continue to your engineering workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <SignIn path="/sign-in" routing="path" signUpUrl="/sign-up" />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
