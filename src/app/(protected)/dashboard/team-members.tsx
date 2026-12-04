"use client";

import React, { useState } from "react";
import { LoaderCircle, Shield, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import useProject from "@/hooks/use-project";
import useRefetch from "@/hooks/use-refetch";
import { api } from "@/trpc/react";

const roleDescriptions = {
  OWNER: "Owner · Full project administration",
  ADMIN: "Admin · Can re-index and manage members",
  MEMBER: "Member · Can query, run agents, and sync PRs",
  VIEWER: "Viewer · Read-only access",
} as const;

const TeamMembers = () => {
  const { projectId, project } = useProject();
  const refetch = useRefetch();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ADMIN" | "MEMBER" | "VIEWER">("MEMBER");

  const {
    data: members,
    isLoading,
    isError,
  } = api.project.getTeamMembers.useQuery(
    { projectId: projectId || "" },
    { enabled: Boolean(projectId && projectId.trim()) },
  );

  const overviewQuery = api.project.getDashboardOverview.useQuery(
    { projectId: projectId || "" },
    { enabled: Boolean(projectId && projectId.trim()) },
  );

  const canManage =
    overviewQuery.data?.currentUserRole === "OWNER" ||
    overviewQuery.data?.currentUserRole === "ADMIN";

  const addMember = api.project.addTeamMember.useMutation({
    onSuccess: async () => {
      toast.success(`Added ${email} to ${project?.name ?? "repository"}`);
      setEmail("");
      setRole("MEMBER");
      await refetch();
    },
    onError: (error) => {
      toast.error(`Could not add member: ${error.message}`);
    },
  });

  const removeMember = api.project.removeTeamMember.useMutation({
    onSuccess: async () => {
      toast.success("Member removed from repository");
      await refetch();
    },
    onError: (error) => {
      toast.error(`Could not remove member: ${error.message}`);
    },
  });

  const updateRole = api.project.updateMemberRole.useMutation({
    onSuccess: async () => {
      toast.success("Role updated successfully");
      await refetch();
    },
    onError: (error) => {
      toast.error(`Could not update role: ${error.message}`);
    },
  });

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !email.trim()) return;
    addMember.mutate({
      projectId,
      email: email.trim(),
      role,
    });
  };

  if (isLoading) {
    return <span className="text-sm text-muted-foreground">Loading team…</span>;
  }

  if (isError) {
    return <span className="text-sm text-destructive">Team unavailable</span>;
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="group flex items-center gap-1.5 rounded-full border bg-background/50 p-1 pl-2 pr-2.5 transition-colors hover:border-primary/50 hover:bg-muted/50"
          title="Manage repository team & members"
        >
          <div className="flex -space-x-1.5 overflow-hidden">
            {members?.slice(0, 4).map((member) => {
              const name = [member.user.firstName, member.user.lastName]
                .filter(Boolean)
                .join(" ");
              return member.user.imageUrl ? (
                <img
                  key={member.id}
                  className="size-6 rounded-full object-cover ring-2 ring-background"
                  src={member.user.imageUrl}
                  alt={name || "Member"}
                />
              ) : (
                <span
                  key={member.id}
                  className="flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-medium ring-2 ring-background"
                >
                  {(name || member.user.emailAddress || "?")
                    .slice(0, 1)
                    .toUpperCase()}
                </span>
              );
            })}
          </div>
          <span className="text-xs font-medium text-muted-foreground group-hover:text-foreground">
            {members?.length ?? 0} {members?.length === 1 ? "member" : "members"}
          </span>
        </button>
      </DialogTrigger>

      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="size-5 text-primary" />
            Repository team & access
          </DialogTitle>
          <DialogDescription>
            Manage members and role permissions for{" "}
            <span className="font-medium text-foreground">
              {project?.name ?? "this repository"}
            </span>
            .
          </DialogDescription>
        </DialogHeader>

        {canManage && (
          <form
            onSubmit={handleAddMember}
            className="space-y-3 rounded-lg border bg-muted/30 p-3.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <UserPlus className="size-3.5" />
              Invite new member
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_130px]">
              <div className="space-y-1">
                <Label htmlFor="member-email" className="sr-only">
                  Email address
                </Label>
                <Input
                  id="member-email"
                  type="email"
                  placeholder="colleague@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={addMember.isPending}
                  required
                  className="h-9"
                />
              </div>
              <Select
                value={role}
                onValueChange={(val) =>
                  setRole(val as "ADMIN" | "MEMBER" | "VIEWER")
                }
                disabled={addMember.isPending}
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MEMBER">Member</SelectItem>
                  <SelectItem value="ADMIN">Admin</SelectItem>
                  <SelectItem value="VIEWER">Viewer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={addMember.isPending || !email.trim()}
              >
                {addMember.isPending ? (
                  <>
                    <LoaderCircle className="mr-1.5 size-3.5 animate-spin" />
                    Adding…
                  </>
                ) : (
                  <>
                    <UserPlus className="mr-1.5 size-3.5" />
                    Add member
                  </>
                )}
              </Button>
            </div>
          </form>
        )}

        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Current members ({members?.length ?? 0})
          </p>
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {members?.map((member) => {
              const name = [member.user.firstName, member.user.lastName]
                .filter(Boolean)
                .join(" ");
              const isOwner = member.role === "OWNER";
              const isCurrentUserOwner =
                overviewQuery.data?.currentUserRole === "OWNER";

              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-3 rounded-md border p-2.5 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {member.user.imageUrl ? (
                      <img
                        className="size-8 shrink-0 rounded-full object-cover"
                        src={member.user.imageUrl}
                        alt={name || "Member"}
                      />
                    ) : (
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted font-medium">
                        {(name || member.user.emailAddress || "?")
                          .slice(0, 1)
                          .toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium leading-tight">
                        {name || member.user.emailAddress || "Member"}
                      </p>
                      {name && member.user.emailAddress && (
                        <p className="truncate text-xs text-muted-foreground">
                          {member.user.emailAddress}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {isCurrentUserOwner && !isOwner ? (
                      <Select
                        value={member.role}
                        onValueChange={(val) => {
                          if (projectId) {
                            updateRole.mutate({
                              projectId,
                              userId: member.userId,
                              role: val as "OWNER" | "ADMIN" | "MEMBER" | "VIEWER",
                            });
                          }
                        }}
                        disabled={updateRole.isPending}
                      >
                        <SelectTrigger className="h-7 w-24 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="OWNER">Owner</SelectItem>
                          <SelectItem value="ADMIN">Admin</SelectItem>
                          <SelectItem value="MEMBER">Member</SelectItem>
                          <SelectItem value="VIEWER">Viewer</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge
                        variant={isOwner ? "default" : "secondary"}
                        className="text-xs capitalize"
                      >
                        {member.role.toLowerCase()}
                      </Badge>
                    )}

                    {canManage && (!isOwner || isCurrentUserOwner) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-destructive"
                        title="Remove member"
                        disabled={removeMember.isPending}
                        onClick={() => {
                          if (projectId) {
                            removeMember.mutate({
                              projectId,
                              userId: member.userId,
                            });
                          }
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default TeamMembers;
