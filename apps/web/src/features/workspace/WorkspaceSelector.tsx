import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { selectWorkspace } from '../auth/auth.api.js';
import { sessionQueryKey, useSession } from '../auth/useSession.js';

export function WorkspaceSelector() {
  const session = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pendingOperations = useIsMutating();
  const mutation = useMutation({
    mutationKey: ['workspace-switch'],
    mutationFn: selectWorkspace,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['workspace-scoped'] });
    },
    onSuccess: async (nextSession) => {
      queryClient.removeQueries({ queryKey: ['workspace-scoped'] });
      queryClient.setQueryData(sessionQueryKey, nextSession);
      await navigate('/', { replace: true });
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
        disabled={mutation.isPending || pendingOperations > 0}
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
      {mutation.isError ? (
        <span role="alert">Não foi possível trocar o Workspace. Tente novamente.</span>
      ) : null}
    </label>
  );
}
