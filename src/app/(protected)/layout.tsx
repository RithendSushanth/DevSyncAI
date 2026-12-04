"use client";

import { UserButton } from "@clerk/nextjs";
import { FolderGit2, PanelTop } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import useProject from "@/hooks/use-project";
import { AppSidebar } from "./dashboard/app-sidebar";

export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { project } = useProject();

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0 bg-background">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-6">
          <div className="flex items-center gap-3">
            <SidebarTrigger aria-label="Toggle navigation" />
            <div className="flex items-center gap-2">
              <span className="hidden text-sm font-medium text-muted-foreground sm:inline">
                <PanelTop className="mr-1.5 inline size-4" />
                Engineering workspace
              </span>
              {project ? (
                <>
                  <span className="hidden text-muted-foreground/40 sm:inline">/</span>
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <FolderGit2 className="size-4 text-primary" />
                    <span className="max-w-[180px] truncate font-semibold sm:max-w-[260px]">
                      {project.name}
                    </span>
                    {project.defaultBranch && (
                      <Badge variant="outline" className="hidden text-[10px] sm:inline-flex">
                        {project.defaultBranch}
                      </Badge>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <UserButton />
          </div>
        </header>
        <div className="min-h-[calc(100svh-3.5rem)]">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
