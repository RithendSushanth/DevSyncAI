import { api } from "@/trpc/react";
import React from "react";
import { useLocalStorage } from "usehooks-ts";

const useProject = () => {
  const { data: projects } = api.project.getProjects.useQuery();
  const [projectId, setProjectId] = useLocalStorage("projectId", " ");

  const project =
    projects?.find((project) => project.id === projectId) ?? projects?.[0];

  React.useEffect(() => {
    if (project && project.id !== projectId) {
      setProjectId(project.id);
    }
  }, [project, projectId, setProjectId]);

  return {
    projects,
    project,
    projectId,
    setProjectId,
  };
};

export default useProject;
