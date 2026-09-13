import { useMutation, useQueryClient } from '@tanstack/react-query';
import { selectWorkspace } from '../auth/auth.api.js';
import { sessionQueryKey, useSession } from '../auth/useSession.js';

export function WorkspaceSelector() {
  const session = useSession();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: selectWorkspace,
    onSuccess: async (nextSession) => {
      queryClient.setQueryData(sessionQueryKey, nextSession);
      await queryClient.invalidateQueries({ queryKey: ['workspace-scoped'] });
    },
  });

  if (!session.data || session.data.workspaces.length === 0) return null;
  if (session.data.workspaces.length === 1 && session.data.activeWorkspace) return null;

  return (
    <label className="workspace-selector">
      <span className="sr-only">Workspace ativo</span>
      <select
        value={session.data.activeWorkspace?.id ?? ''}
        onChange={(event) => mutation.mutate(event.target.value)}
        disabled={mutation.isPending}
      >
        <option value="" disabled>
          Selecione um Workspace
        </option>
        {session.data.workspaces.map((workspace) => (
          <option key={workspace.id} value={workspace.id}>
            {workspace.name}
          </option>
        ))}
      </select>
    </label>
  );
}
