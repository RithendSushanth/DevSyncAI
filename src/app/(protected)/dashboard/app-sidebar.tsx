"use client";

import {
  Bot,
  ChevronDown,
  CreditCard,
  FolderGit2,
  LayoutDashboard,
  Plus,
  Sparkles,
  GitPullRequest,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import useProject from "@/hooks/use-project";

const navigation = [
  { title: "Overview", url: "/dashboard", icon: LayoutDashboard },
  { title: "Repository Q&A", url: "/qa", icon: Bot },
  { title: "AI Agents", url: "/agents", icon: Sparkles },
  { title: "Pull Requests", url: "/pull-requests", icon: GitPullRequest },
  { title: "Plan & usage", url: "/billing", icon: CreditCard },
];

export function AppSidebar() {
  const pathname = usePathname();
  const { projects, project, setProjectId } = useProject();

  return (
    <Sidebar variant="sidebar" className="border-r bg-sidebar">
      <SidebarHeader className="border-b px-4 py-4">
        <Link href="/dashboard" className="flex items-center gap-3">
          <Image
            src="/logo.png"
            alt=""
            width={34}
            height={34}
            className="size-8"
          />
          <span className="text-sm font-semibold tracking-tight">
            DevSyncAI
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent className="gap-1 px-2 py-3">
        <SidebarGroup>
          <SidebarGroupLabel className="px-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Workspace
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navigation.map(({ title, url, icon: Icon }) => {
                const active =
                  pathname === url ||
                  (url !== "/dashboard" && pathname.startsWith(`${url}/`));
                return (
                  <SidebarMenuItem key={url}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={title}
                    >
                      <Link href={url}>
                        <Icon />
                        <span>{title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <Collapsible defaultOpen className="group/collapsible">
            <div className="flex items-center justify-between px-2">
              <SidebarGroupLabel
                asChild
                className="px-0 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
              >
                <CollapsibleTrigger className="flex w-full items-center justify-between">
                  Repositories
                  <ChevronDown className="size-3 transition-transform group-data-[state=open]/collapsible:rotate-180" />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
            </div>
            <CollapsibleContent>
              <SidebarGroupContent>
                <SidebarMenu>
                  {projects?.map((item) => {
                    const isSelected = item.id === project?.id;
                    const statusColor =
                      item.indexStatus === "SUCCEEDED"
                        ? "bg-emerald-500"
                        : item.indexStatus === "FAILED"
                          ? "bg-rose-500"
                          : item.indexStatus === "RUNNING" || item.indexStatus === "QUEUED"
                            ? "bg-amber-500 animate-pulse"
                            : "bg-muted-foreground/40";
                    return (
                      <SidebarMenuItem key={item.id}>
                        <SidebarMenuButton
                          isActive={isSelected}
                          onClick={() => setProjectId(item.id)}
                          tooltip={`${item.name} (${item.indexStatus.toLowerCase()})`}
                          className="flex items-center justify-between"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <FolderGit2 className="size-4 shrink-0" />
                            <span className="truncate">{item.name}</span>
                          </div>
                          <span
                            className={`size-2 shrink-0 rounded-full ${statusColor}`}
                            title={`Status: ${item.indexStatus}`}
                          />
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                  {projects?.length === 0 && (
                    <li className="px-2 py-2 text-xs text-muted-foreground">
                      No repositories connected
                    </li>
                  )}
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild>
                      <Link href="/create">
                        <Plus />
                        <span>Connect repository</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </CollapsibleContent>
          </Collapsible>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t p-3">
        <p className="px-2 text-xs text-muted-foreground">
          Repository intelligence
        </p>
      </SidebarFooter>
    </Sidebar>
  );
}
