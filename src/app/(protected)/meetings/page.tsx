import { CalendarClock, GitBranch } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function MeetingsPage() {
  return (
    <main className="mx-auto flex min-h-[65vh] max-w-2xl items-center px-4 py-10 sm:px-6">
      <Card className="w-full">
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-muted">
            <CalendarClock className="size-5 text-muted-foreground" />
          </div>
          <CardTitle>Meeting intelligence is not available</CardTitle>
          <CardDescription>
            This route is retained for existing workspace links, but meeting
            capture and analysis are not implemented in the current release.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-6 text-muted-foreground">
            DevSyncAI currently focuses on GitHub repository indexing, source
            retrieval, and code-grounded questions. No meeting data is collected
            from this page.
          </p>
          <Button asChild variant="outline">
            <Link href="/dashboard">
              <GitBranch className="mr-2 size-4" />
              Return to repositories
            </Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
