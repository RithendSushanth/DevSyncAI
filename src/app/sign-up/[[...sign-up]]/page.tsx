import { SignUp } from "@clerk/nextjs";
import { Braces } from "lucide-react";
import Link from "next/link";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function SignUpPage() {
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
            <CardTitle className="text-2xl">Create your account</CardTitle>
            <CardDescription>
              Set up a workspace for the repositories you work on.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <SignUp path="/sign-up" routing="path" signInUrl="/sign-in" />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
