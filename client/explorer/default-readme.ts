import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import { projectReadme } from "../../shared/project-readme";
import { openFile, type ExplorerState } from "./state";
export { rootReadme } from "../../shared/project-readme";
export function defaultReadmeState(current: ExplorerState, original: ExplorerState, path: string) {
  return current === original && !current.tabs.length && !current.active ? openFile(current, path) : current;
}
export function useDefaultReadme(
  wide: boolean,
  projectId: string,
  base: string[],
  state: ExplorerState,
  setState: Dispatch<SetStateAction<ExplorerState>>
) {
  const initial = useRef(state),
    done = useRef(Boolean(state.tabs.length || state.active));
  const read = useRpc(projectReadme);
  const result = useQuery({
    queryKey: [...base, "default-readme"],
    queryFn: () => read({ projectId }),
    enabled: wide && !done.current,
    retry: false,
  });
  useEffect(() => {
    if (!wide || done.current || !result.data) return;
    done.current = true;
    const path = result.data.path;
    if (path) setState((current) => defaultReadmeState(current, initial.current, path));
  }, [wide, result.data]);
}
