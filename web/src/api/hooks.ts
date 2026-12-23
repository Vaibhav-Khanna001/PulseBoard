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
import { ROLES } from './types.ts'
import type {
  AlertDelivery,
  AuditEvent,
  AuthInfo,
  AuthUser,
  CreatedInvite,
  Invite,
  InvitePreview,
  Role,
  TeamMember,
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
  team: ['team'] as const,
  audit: ['audit'] as const,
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

/** The logged-in user, read from the server so a role change shows at once. */
export function useMe() {
  const token = useToken()
  return useQuery({
    queryKey: [...queryKeys.auth, 'me', token],
    queryFn: () => api<AuthUser>('/auth/me'),
    enabled: token !== null,
    staleTime: 60_000,
  })
}

/**
 * What this browser may do. With auth off (local development) everyone is an owner;
 * logged out, null.
 */
export function useRole(): Role | null {
  const info = useAuthInfo()
  const me = useMe()
  if (!info.data) return null
  if (!info.data.required) return 'OWNER'
  return me.data?.role ?? null
}

const rank = (role: Role | null) => (role ? ROLES.indexOf(role) : -1)
/** Whether this browser may change monitors, channels and maintenance. */
export const useCanEdit = (): boolean => rank(useRole()) >= rank('EDITOR')
/** Whether this browser may see internal pages: channels, team and audit log. */
export const useCanView = (): boolean => rank(useRole()) >= rank('VIEWER')
export const useIsOwner = (): boolean => useRole() === 'OWNER'

export function useLogin() {
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      api<LoginResult>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: ({ token }) => setToken(token),
  })
}

export function useTeam(enabled: boolean) {
  return useQuery({ queryKey: queryKeys.team, queryFn: () => api<TeamMember[]>('/users'), enabled })
}

export function useInvites(enabled: boolean) {
  return useQuery({ queryKey: [...queryKeys.team, 'invites'], queryFn: () => api<Invite[]>('/invites'), enabled })
}

function useTeamMutation<T, V>(mutationFn: (vars: V) => Promise<T>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.team })
      void queryClient.invalidateQueries({ queryKey: queryKeys.audit })
      void queryClient.invalidateQueries({ queryKey: queryKeys.auth })
    },
  })
}

export const useCreateInvite = () =>
  useTeamMutation((body: { email: string; role: Role }) =>
    api<CreatedInvite>('/invites', { method: 'POST', body: JSON.stringify(body) }),
  )
export const useRevokeInvite = () =>
  useTeamMutation((id: string) => api<void>(`/invites/${id}`, { method: 'DELETE' }))
export const useSetRole = () =>
  useTeamMutation(({ id, role }: { id: string; role: Role }) =>
    api<TeamMember>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  )
export const useRemoveUser = () => useTeamMutation((id: string) => api<void>(`/users/${id}`, { method: 'DELETE' }))

export function useInvitePreview(token: string) {
  return useQuery({
    queryKey: ['invite', token],
    queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(token)}`),
    retry: false,
  })
}

export function useAcceptInvite(token: string) {
  return useMutation({
    mutationFn: (body: { name: string; password: string }) =>
      api<LoginResult>(`/invites/${encodeURIComponent(token)}/accept`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: ({ token: session }) => setToken(session),
  })
}

/** Who changed what, newest first, a page at a time. */
export function useAuditLog(enabled: boolean, pageSize = 50) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.audit, pageSize],
    queryFn: ({ pageParam }) =>
      api<AuditEvent[]>(`/audit?limit=${pageSize}${pageParam ? `&before=${pageParam}` : ''}`),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.length === pageSize ? last[last.length - 1].id : null),
    enabled,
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
