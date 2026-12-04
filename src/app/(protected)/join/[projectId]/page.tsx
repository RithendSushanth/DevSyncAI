import { auth } from "@clerk/nextjs/server";
import { FolderGit2, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { db } from "@/server/db";

export default async function JoinPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { userId } = await auth();
  if (!userId) return redirect("/sign-in");

  const { projectId } = await params;

  const membership = await db.userToProject.findUnique({
    where: {
      userId_projectId: {
        userId,
        projectId,
      },
    },
    include: {
      project: true,
    },
  });

  if (membership && !membership.project.deletedAt) {
    return redirect("/dashboard");
  }

  const project = await db.project.findFirst({
    where: { id: projectId, deletedAt: null },
    select: { name: true },
  });

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-lg items-center px-4 py-12">
      <Card className="w-full text-center">
        <CardHeader>
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-muted">
            <ShieldAlert className="size-6 text-muted-foreground" />
          </div>
          <CardTitle className="text-xl">
            {project ? `Access to ${project.name}` : "Repository Invitation"}
          </CardTitle>
          <CardDescription>
            Direct joining by URL is restricted for security.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            To collaborate on this repository, please ask an owner or
            administrator to add your email address from the repository
            dashboard.
          </p>
          <Button asChild>
            <Link href="/dashboard">
              <FolderGit2 className="mr-2 size-4" />
              Return to workspace
            </Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
