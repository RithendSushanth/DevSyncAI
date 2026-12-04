"use client";

import { LoaderCircle, UserPlus } from "lucide-react";
import React, { useState } from "react";
import { toast } from "sonner";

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

const InviteButton = () => {
  const { projectId, project } = useProject();
  const refetch = useRefetch();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ADMIN" | "MEMBER" | "VIEWER">("MEMBER");

  const addMember = api.project.addTeamMember.useMutation({
    onSuccess: async () => {
      toast.success(`Added ${email} to ${project?.name ?? "repository"}`);
      setEmail("");
      setRole("MEMBER");
      setOpen(false);
      await refetch();
    },
    onError: (error) => {
      toast.error(`Could not add member: ${error.message}`);
    },
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !email.trim()) return;
    addMember.mutate({
      projectId,
      email: email.trim(),
      role,
    });
  };

  if (!projectId) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <UserPlus className="mr-1.5 size-3.5" />
          Invite
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="size-5 text-primary" />
            Invite to {project?.name ?? "Repository"}
          </DialogTitle>
          <DialogDescription>
            Grant a team member access to this repository with specific role permissions.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label htmlFor="invite-email">Colleague email</Label>
            <Input
              id="invite-email"
              type="email"
              placeholder="developer@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={addMember.isPending}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="invite-role">Role</Label>
            <Select
              value={role}
              onValueChange={(val) =>
                setRole(val as "ADMIN" | "MEMBER" | "VIEWER")
              }
              disabled={addMember.isPending}
            >
              <SelectTrigger id="invite-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="MEMBER">
                  Member — Can ask questions, run agents, and sync PRs
                </SelectItem>
                <SelectItem value="ADMIN">
                  Admin — Can re-index and manage repository members
                </SelectItem>
                <SelectItem value="VIEWER">
                  Viewer — Read-only repository access
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={addMember.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={addMember.isPending || !email.trim()}>
              {addMember.isPending ? (
                <>
                  <LoaderCircle className="mr-2 size-4 animate-spin" />
                  Adding…
                </>
              ) : (
                "Add member"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default InviteButton;
