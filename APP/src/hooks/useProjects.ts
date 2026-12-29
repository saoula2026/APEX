import { useState, useEffect, useCallback } from 'react';
import { estimationApi } from '~/api/api';
import type { Project } from '~/api/types';
import { logger, parseError } from '~/utils/errorHandler';

interface UseProjectsResult {
  projects: Project[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  refetch: () => Promise<void>;
}

export function useProjects(): UseProjectsResult {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchProjects = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      const data = await estimationApi.listProjects();
      setProjects(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      // Surface the server's localized message (including 403 subscription
      // codes NO_SUBSCRIPTION / LIMIT_REACHED / FEATURE_NOT_AVAILABLE).
      logger.error('[useProjects]', 'Failed to load projects', err);
      setProjects([]);
      setError(parseError(err, 'Failed to load projects.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects(false);
  }, [fetchProjects]);

  const refresh = useCallback(() => fetchProjects(true), [fetchProjects]);
  const refetch = useCallback(() => fetchProjects(false), [fetchProjects]);

  return { projects, loading, refreshing, error, refresh, refetch };
}
