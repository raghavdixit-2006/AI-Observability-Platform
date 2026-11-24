/**
 * Centralized API Client for AI Observability Platform
 *
 * Connects to NestJS Backend with Global Prefix /api/v1
 * Handles authentication headers, error envelopes, and typed responses.
 */

import type {
  AnalyticsOverview,
  Anomaly,
  AnomalyExplanationResponse,
  ApiKey,
  HealthCheckResult,
  Incident,
  LogEntry,
  Organization,
  OrganizationMember,
  Project,
  ServiceInfo,
  UserProfile,
} from "@/types"

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly data?: unknown
  ) {
    super(message)
    this.name = "ApiError"
  }
}

interface RequestOptions extends RequestInit {
  token?: string | null
  apiKey?: string
}

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const url = `${BASE_URL}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`
  
  // Default headers
  const headers = new Headers(options.headers || {})
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json")
  }

  // Token from options or localStorage
  const token = options.token ?? (typeof window !== "undefined" ? localStorage.getItem("accessToken") : null)
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`)
  }

  // API Key for ingestion
  if (options.apiKey && !headers.has("x-api-key")) {
    headers.set("x-api-key", options.apiKey)
  }

  const response = await fetch(url, {
    ...options,
    headers,
  })

  if (response.status === 204) {
    return undefined as unknown as T
  }

  let body: any
  try {
    body = await response.json()
  } catch {
    body = null
  }

  if (!response.ok) {
    const errorMsg = body?.message || body?.error || `Request failed with status ${response.status}`
    throw new ApiError(response.status, Array.isArray(errorMsg) ? errorMsg.join(", ") : errorMsg, body)
  }

  // NestJS TransformInterceptor wraps in { success: true, data: T, message: '' }
  if (body && typeof body === "object" && "data" in body && "success" in body) {
    return body.data as T
  }

  return body as T
}

export const api = {
  // Auth
  auth: {
    login: (credentials: { email: string; password: string }) =>
      request<{ accessToken: string; refreshToken: string; user: UserProfile }>("/auth/login", {
        method: "POST",
        body: JSON.stringify(credentials),
      }),

    register: (payload: { email: string; password: string; displayName?: string }) =>
      request<UserProfile>("/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      }),

    refresh: (refreshToken: string) =>
      request<{ accessToken: string; refreshToken: string }>("/auth/refresh", {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
      }),

    logout: (refreshToken: string) =>
      request<void>("/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
      }),

    me: () => request<UserProfile>("/auth/me"),
  },

  // Organizations
  organizations: {
    list: () => request<Organization[]>("/organizations"),

    getDefault: () => request<Organization>("/organizations/default"),

    get: (orgId: string) => request<Organization>(`/organizations/${orgId}`),

    create: (data: { name: string; slug: string }) =>
      request<Organization>("/organizations", {
        method: "POST",
        body: JSON.stringify(data),
      }),

    update: (orgId: string, data: { name?: string; slug?: string }) =>
      request<Organization>(`/organizations/${orgId}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),

    delete: (orgId: string) =>
      request<void>(`/organizations/${orgId}`, {
        method: "DELETE",
      }),

    members: {
      list: (orgId: string) => request<OrganizationMember[]>(`/organizations/${orgId}/members`),

      add: (orgId: string, data: { userId: string; role: "ADMIN" | "MEMBER" | "VIEWER" }) =>
        request<OrganizationMember>(`/organizations/${orgId}/members`, {
          method: "POST",
          body: JSON.stringify(data),
        }),

      changeRole: (orgId: string, userId: string, role: string) =>
        request<OrganizationMember>(`/organizations/${orgId}/members/${userId}`, {
          method: "PATCH",
          body: JSON.stringify({ role }),
        }),

      remove: (orgId: string, userId: string) =>
        request<void>(`/organizations/${orgId}/members/${userId}`, {
          method: "DELETE",
        }),
    },
  },

  // Projects
  projects: {
    list: (orgId: string) => request<Project[]>(`/organizations/${orgId}/projects`),

    get: (orgId: string, projectId: string) =>
      request<Project>(`/organizations/${orgId}/projects/${projectId}`),

    create: (orgId: string, data: { name: string; slug: string; description?: string | null }) =>
      request<Project>(`/organizations/${orgId}/projects`, {
        method: "POST",
        body: JSON.stringify(data),
      }),

    update: (
      orgId: string,
      projectId: string,
      data: { name?: string; slug?: string; description?: string | null; status?: "active" | "archived" }
    ) =>
      request<Project>(`/organizations/${orgId}/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),

    delete: (orgId: string, projectId: string) =>
      request<void>(`/organizations/${orgId}/projects/${projectId}`, {
        method: "DELETE",
      }),
  },

  // API Keys
  apiKeys: {
    list: (orgId: string, projectId: string) =>
      request<ApiKey[]>(`/organizations/${orgId}/projects/${projectId}/api-keys`),

    create: (orgId: string, projectId: string, data: { name: string; expiresAt?: string | null }) =>
      request<ApiKey & { rawKey: string }>(`/organizations/${orgId}/projects/${projectId}/api-keys`, {
        method: "POST",
        body: JSON.stringify(data),
      }),

    revoke: (orgId: string, projectId: string, apiKeyId: string) =>
      request<void>(`/organizations/${orgId}/projects/${projectId}/api-keys/${apiKeyId}`, {
        method: "DELETE",
      }),

    rotate: (orgId: string, projectId: string, apiKeyId: string) =>
      request<ApiKey & { rawKey: string }>(
        `/organizations/${orgId}/projects/${projectId}/api-keys/${apiKeyId}/rotate`,
        { method: "POST" }
      ),
  },

  // Logs / Telemetry
  logs: {
    query: async (
      orgId: string,
      projectId: string,
      params: {
        from?: string
        to?: string
        level?: string
        service?: string
        traceId?: string
        spanId?: string
        search?: string
        cursor?: string
        limit?: number
      } = {}
    ) => {
      const searchParams = new URLSearchParams()
      if (params.from) searchParams.set("from", params.from)
      if (params.to) searchParams.set("to", params.to)
      if (params.level) searchParams.set("level", params.level)
      if (params.service) searchParams.set("service", params.service)
      if (params.traceId) searchParams.set("traceId", params.traceId)
      if (params.spanId) searchParams.set("spanId", params.spanId)
      if (params.search) searchParams.set("search", params.search)
      if (params.cursor) searchParams.set("cursor", params.cursor)
      if (params.limit) searchParams.set("limit", params.limit.toString())

      const qs = searchParams.toString()
      // The backend returns `{ data, nextCursor }`; normalize it to the
      // `{ items, nextCursor }` shape used by the logs UI.
      const result = await request<{
        items?: LogEntry[]
        data?: LogEntry[]
        nextCursor?: string | null
      }>(`/organizations/${orgId}/projects/${projectId}/logs${qs ? `?${qs}` : ""}`)

      return {
        items: result.items ?? result.data ?? [],
        nextCursor: result.nextCursor ?? null,
      }
    },

    predict: (orgId: string, projectId: string, message: string) =>
      request<{
        classification: "ERROR" | "NON_ERROR"
        confidence: number
        latencyMs?: number
      }>(`/organizations/${orgId}/projects/${projectId}/logs/predict`, {
        method: "POST",
        body: JSON.stringify({ message }),
      }),
  },

  // Anomalies
  anomalies: {
    list: (
      orgId: string,
      projectId: string,
      params: {
        from?: string
        to?: string
        metric?: string
        severity?: string
        direction?: string
        cursor?: string
        limit?: number
      } = {}
    ) => {
      const searchParams = new URLSearchParams()
      if (params.from) searchParams.set("from", params.from)
      if (params.to) searchParams.set("to", params.to)
      if (params.metric) searchParams.set("metric", params.metric)
      if (params.severity) searchParams.set("severity", params.severity)
      if (params.direction) searchParams.set("direction", params.direction)
      if (params.cursor) searchParams.set("cursor", params.cursor)
      if (params.limit) searchParams.set("limit", params.limit.toString())

      const qs = searchParams.toString()
      return request<{
        items: Anomaly[]
        anomalies: Anomaly[]
        nextCursor: string | null
        from: string
        to: string
        bucketSize?: number
      }>(`/organizations/${orgId}/projects/${projectId}/anomalies${qs ? `?${qs}` : ""}`)
    },

    getExplanation: (orgId: string, projectId: string, anomalyId: string) =>
      request<AnomalyExplanationResponse>(
        `/organizations/${orgId}/projects/${projectId}/anomalies/${anomalyId}/explanation`
      ),
  },

  // Analytics Overview
  analytics: {
    overview: (orgId: string, projectId: string, params: { from?: string; to?: string } = {}) => {
      const searchParams = new URLSearchParams()
      if (params.from) searchParams.set("from", params.from)
      if (params.to) searchParams.set("to", params.to)
      const qs = searchParams.toString()
      return request<AnalyticsOverview>(
        `/organizations/${orgId}/projects/${projectId}/analytics/overview${qs ? `?${qs}` : ""}`
      )
    },
  },

  // Incidents
  incidents: {
    list: (
      orgId: string,
      projectId: string,
      params: {
        from?: string
        to?: string
        status?: string
        severity?: string
        cursor?: string
        limit?: number
      } = {}
    ) => {
      const searchParams = new URLSearchParams()
      if (params.from) searchParams.set("from", params.from)
      if (params.to) searchParams.set("to", params.to)
      if (params.status) searchParams.set("status", params.status)
      if (params.severity) searchParams.set("severity", params.severity)
      if (params.cursor) searchParams.set("cursor", params.cursor)
      if (params.limit) searchParams.set("limit", params.limit.toString())

      const qs = searchParams.toString()
      return request<{ items: Incident[]; nextCursor: string | null }>(
        `/organizations/${orgId}/projects/${projectId}/incidents${qs ? `?${qs}` : ""}`
      )
    },

    get: (orgId: string, projectId: string, incidentId: string) =>
      request<Incident>(`/organizations/${orgId}/projects/${projectId}/incidents/${incidentId}`),

    acknowledge: (orgId: string, projectId: string, incidentId: string) =>
      request<Incident>(`/organizations/${orgId}/projects/${projectId}/incidents/${incidentId}/acknowledge`, {
        method: "POST",
      }),

    resolve: (orgId: string, projectId: string, incidentId: string) =>
      request<Incident>(`/organizations/${orgId}/projects/${projectId}/incidents/${incidentId}/resolve`, {
        method: "POST",
      }),

    reopen: (orgId: string, projectId: string, incidentId: string) =>
      request<Incident>(`/organizations/${orgId}/projects/${projectId}/incidents/${incidentId}/reopen`, {
        method: "POST",
      }),
  },

  // Telemetry Ingestion
  ingest: {
    logs: (
      apiKey: string,
      logs: Array<{
        timestamp?: string
        level: string
        service: string
        message: string
        traceId?: string
        spanId?: string
        attributes?: Record<string, unknown>
      }>
    ) =>
      request<{ accepted: number; rejected: number }>("/ingest/logs", {
        method: "POST",
        apiKey,
        body: JSON.stringify({ logs }),
      }),
  },

  // Health
  health: {
    serviceInfo: () => request<ServiceInfo>("/"),
    live: () => request<HealthCheckResult>("/health/live"),
    ready: () => request<HealthCheckResult>("/health/ready"),
  },
}
