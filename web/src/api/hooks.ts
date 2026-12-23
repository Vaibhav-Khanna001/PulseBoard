import {
  keepPreviousData,
  useInfiniteQuery,
  useIsFetching,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { setToken, useToken } from './auth.ts'
import { api, ApiError } from './client.ts'
import { refreshInterval } from './live.ts'
import type {
  AlertDelivery,
  AuthInfo,
  Channel,
  ChannelInput,
  CreatedChannel,
  LoginResult,
  CheckResult,
  HeartbeatInfo,
  Incident,
  IncidentHistory,
  IncidentUpdate,
  IncidentUpdateStatus,
  MaintenanceInput,
  MaintenanceWindow,
  Monitor,
  MonitorInput,
  MonitorListItem,
  MonitorStats,
  MonitorUpdate,
  Slo,
  StatsRange,
  StatusPage,
} from './types.ts'

export { REFRESH_MS } from './live.ts'

// Every monitor key starts with 'monitors', so invalidating ['monitors']
// refreshes the list and every open detail view in one call.
export const queryKeys = {
  monitors: ['monitors'] as const,
  monitor: (id: string) => ['monitors', id] as const,
  stats: (id: string, range: StatsRange) => ['monitors', id, 'stats', range] as const,
  checks: (id: string) => ['monitors', id, 'checks'] as const,
  incidents: (id: string) => ['monitors', id, 'incidents'] as const,
  slo: (id: string) => ['monitors', id, 'slo'] as const,
  status: ['status'] as const,
  history: ['status', 'incidents'] as const,
  maintenance: ['maintenance'] as const,
  channels: ['channels'] as const,
  auth: ['auth'] as const,
}

export function useMonitors() {
  return useQuery({
    queryKey: queryKeys.monitors,
    queryFn: () => api<MonitorListItem[]>('/monitors'),
    refetchInterval: refreshInterval,
  })
}

export function useMonitor(id: string) {
  return useQuery({
    queryKey: queryKeys.monitor(id),
    queryFn: () => api<Monitor>(`/monitors/${id}`),
    refetchInterval: refreshInterval,
  })
}

export function useStats(id: string, range: StatsRange) {
  return useQuery({
    queryKey: queryKeys.stats(id, range),
    queryFn: () => api<MonitorStats>(`/monitors/${id}/stats?range=${range}`),
    refetchInterval: refreshInterval,
    // Keep the previous range on screen while the next one loads.
    placeholderData: keepPreviousData,
  })
}

/** Only for monitors with an SLO: the API answers 404 without one. */
export function useSlo(id: string) {
  return useQuery({
    queryKey: queryKeys.slo(id),
    queryFn: () => api<Slo>(`/monitors/${id}/slo`),
    refetchInterval: refreshInterval,
  })
}

export function useChecks(id: string, limit = 20) {
  return useQuery({
    queryKey: queryKeys.checks(id),
    queryFn: () => api<CheckResult[]>(`/monitors/${id}/checks?limit=${limit}`),
    refetchInterval: refreshInterval,
  })
}

export function useIncidents(id: string) {
  return useQuery({
    queryKey: queryKeys.incidents(id),
    queryFn: () => api<Incident[]>(`/monitors/${id}/incidents`),
    refetchInterval: refreshInterval,
  })
}

/** The public incident history, a page at a time (newest first). */
export function useIncidentHistory(pageSize = 25) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.history, pageSize],
    queryFn: ({ pageParam }) =>
      api<IncidentHistory>(
        `/status/incidents?limit=${pageSize}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
    refetchInterval: refreshInterval,
  })
}

export function usePostIncidentUpdate() {
  const invalidateAll = useInvalidateAll()
  return useMutation({
    mutationFn: ({ incidentId, ...body }: { incidentId: string; status: IncidentUpdateStatus; message: string }) =>
      api<IncidentUpdate>(`/incidents/${incidentId}/updates`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: invalidateAll,
  })
}

export function useDeleteIncidentUpdate() {
  const invalidateAll = useInvalidateAll()
  return useMutation({
    mutationFn: ({ incidentId, updateId }: { incidentId: string; updateId: string }) =>
      api<void>(`/incidents/${incidentId}/updates/${updateId}`, { method: 'DELETE' }),
    onSuccess: invalidateAll,
  })
}

export function useMaintenance() {
  return useQuery({
    queryKey: queryKeys.maintenance,
    queryFn: () => api<MaintenanceWindow[]>('/maintenance'),
    refetchInterval: refreshInterval,
  })
}

export function useCreateMaintenance() {
  const invalidateAll = useInvalidateAll()
  return useMutation({
    mutationFn: (input: MaintenanceInput) =>
      api<MaintenanceWindow>('/maintenance', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: invalidateAll,
  })
}

export function useDeleteMaintenance() {
  const invalidateAll = useInvalidateAll()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/maintenance/${id}`, { method: 'DELETE' }),
    onSuccess: invalidateAll,
  })
}

export function useStatus() {
  return useQuery({
    queryKey: queryKeys.status,
    queryFn: () => api<StatusPage>('/status'),
    refetchInterval: refreshInterval,
  })
}

/**
 * False while any query on screen is failing for a reason other than a bad
 * request (API down, restarting, or the proxy can't reach it). Drives the
 * "Live" indicator so it never claims live data that isn't arriving.
 */
export function useApiReachable(): boolean {
  const queryClient = useQueryClient()
  const cache = queryClient.getQueryCache()
  return useSyncExternalStore(
    (onChange) => cache.subscribe(onChange),
    () =>
      !cache
        .getAll()
        .some(
          (q) =>
            q.getObserversCount() > 0 &&
            q.state.status === 'error' &&
            !(q.state.error instanceof ApiError && q.state.error.isClientError),
        ),
  )
}

function useInvalidateAll() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.monitors }),
      queryClient.invalidateQueries({ queryKey: queryKeys.status }),
      queryClient.invalidateQueries({ queryKey: queryKeys.maintenance }),
      queryClient.invalidateQueries({ queryKey: queryKeys.channels }),
    ])
}

export function useCreateMonitor() {
  const invalidateAll = useInvalidateAll()
  return useMutation({
    mutationFn: (input: MonitorInput) =>
      api<Monitor>('/monitors', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: invalidateAll,
  })
}

export function useUpdateMonitor(id: string) {
  const queryClient = useQueryClient()
  const invalidateAll = useInvalidateAll()
  return useMutation({
    mutationFn: (update: MonitorUpdate) =>
      api<Monitor>(`/monitors/${id}`, { method: 'PATCH', body: JSON.stringify(update) }),
    onSuccess: (monitor) => {
      // Show the new status at once, then refresh everything derived from it.
      queryClient.setQueryData(queryKeys.monitor(id), monitor)
      return invalidateAll()
    },
  })
}

export function useDeleteMonitor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/monitors/${id}`, { method: 'DELETE' }),
    onSuccess: (_result, id) => {
      // Drop the deleted monitor's queries so nothing refetches it and gets a 404.
      queryClient.removeQueries({ queryKey: queryKeys.monitor(id) })
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.monitors, exact: true }),
        queryClient.invalidateQueries({ queryKey: queryKeys.status }),
      ])
    },
  })
}

export function useCheckNow(id: string) {
  const invalidateAll = useInvalidateAll()
  return useMutation({
    mutationFn: () => api<CheckResult>(`/monitors/${id}/check`, { method: 'POST' }),
    onSuccess: invalidateAll,
  })
}

/** Notification channels: admin only, so fetched only when the user can edit. */
export function useChannels(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.channels,
    queryFn: () => api<Channel[]>('/channels'),
    enabled,
  })
}

export function useCreateChannel() {
  const invalidateAll = useInvalidateAll()
  return useMutation({
    mutationFn: (input: ChannelInput) =>
      api<CreatedChannel>('/channels', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: invalidateAll,
  })
}

export function useDeleteChannel() {
  const invalidateAll = useInvalidateAll()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/channels/${id}`, { method: 'DELETE' }),
    onSuccess: invalidateAll,
  })
}

/** Sends a test alert through a channel and returns the delivery result. */
export function useTestChannel(id: string) {
  return useMutation({
    mutationFn: () => api<AlertDelivery>(`/channels/${id}/test`, { method: 'POST' }),
  })
}

/** The heartbeat ping path: admin only, so fetched only when the user can edit. */
export function useHeartbeat(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...queryKeys.monitor(id), 'heartbeat'],
    queryFn: () => api<HeartbeatInfo>(`/monitors/${id}/heartbeat`),
    enabled,
    staleTime: Infinity,
  })
}

export function useAuthInfo() {
  return useQuery({
    queryKey: queryKeys.auth,
    queryFn: () => api<AuthInfo>('/auth'),
    staleTime: Infinity,
  })
}

/** Whether this browser may change monitors: auth is off, or the admin is logged in. */
export function useCanEdit(): boolean {
  const info = useAuthInfo()
  const token = useToken()
  return info.data !== undefined && (!info.data.required || token !== null)
}

export function useLogin() {
  return useMutation({
    mutationFn: (password: string) =>
      api<LoginResult>('/auth/login', { method: 'POST', body: JSON.stringify({ password }) }),
    onSuccess: ({ token }) => setToken(token),
  })
}

/**
 * True while a request has been running for more than 5 s: on free hosting
 * that sleeps when idle, the first request waits for the server to wake up.
 */
export function useSlowRequest(): boolean {
  const fetching = useIsFetching() > 0
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!fetching) return
    const timer = setTimeout(() => setSlow(true), 5_000)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [fetching])
  return slow
}
