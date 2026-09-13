import { useQuery } from '@tanstack/react-query';
import { getSession } from './auth.api.js';

export const sessionQueryKey = ['session'] as const;

export function useSession() {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: ({ signal }) => getSession(signal),
    retry: false,
    staleTime: 30_000,
  });
}
