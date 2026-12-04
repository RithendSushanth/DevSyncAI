"use client";

import { AlertTriangle, LoaderCircle, Trash2 } from "lucide-react";
import React, { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import useProject from "@/hooks/use-project";
import useRefetch from "@/hooks/use-refetch";
import { api } from "@/trpc/react";

const ArchiveButton = () => {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { projectId, project } = useProject();
  const refetch = useRefetch();

  const archiveProject = api.project.archiveProject.useMutation({
    onSuccess: async () => {
      toast.success("Repository archived successfully");
      setOpen(false);
      await refetch();
      router.push("/dashboard");
    },
    onError: (error) => {
      toast.error(`Could not archive repository: ${error.message}`);
    },
  });

  if (!projectId) return null;

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="mr-1.5 size-3.5" />
          Archive
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-destructive" />
            Archive repository
          </AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to archive{" "}
            <span className="font-semibold text-foreground">
              {project?.name ?? "this repository"}
            </span>
            ? This will hide it from the active workspace. Only repository
            owners and admins can archive repositories.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={archiveProject.isPending}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={archiveProject.isPending}
            onClick={(e) => {
              e.preventDefault();
              archiveProject.mutate({ projectId });
            }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {archiveProject.isPending ? (
              <>
                <LoaderCircle className="mr-2 size-4 animate-spin" />
                Archiving…
              </>
            ) : (
              "Yes, archive repository"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default ArchiveButton;
