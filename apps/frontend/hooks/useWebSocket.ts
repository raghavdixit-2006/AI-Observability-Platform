"use client"

import { useEffect, useRef, useState, useCallback } from "react"

export type WebSocketStatus = "CONNECTING" | "OPEN" | "CLOSING" | "CLOSED" | "ERROR"

export interface WebSocketEvent<T = unknown> {
  type: string
  payload: T
}

export interface UseWebSocketOptions {
  url?: string
  reconnectAttempts?: number
  reconnectInterval?: number
  onMessage?: (event: WebSocketEvent) => void
  onOpen?: () => void
  onClose?: () => void
  onError?: (error: Event) => void
}

export function useWebSocket({
  url = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:4000/live",
  reconnectAttempts = 5,
  reconnectInterval = 3000,
  onMessage,
  onOpen,
  onClose,
  onError,
}: UseWebSocketOptions = {}) {
  const [status, setStatus] = useState<WebSocketStatus>("CLOSED")
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectCountRef = useRef(0)
  const reconnectTimerRef = useRef<NodeJS.Timeout | null>(null)

  // A registry for specific event subscriptions
  const subscribersRef = useRef<Map<string, Set<(payload: unknown) => void>>>(new Map())

  const connectRef = useRef<() => void>(() => {})

  const handleReconnect = useCallback(() => {
    if (reconnectCountRef.current >= reconnectAttempts) {
      console.warn("WebSocket reconnect limit reached.")
      return
    }

    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)

    reconnectTimerRef.current = setTimeout(() => {
      reconnectCountRef.current += 1
      connectRef.current()
    }, reconnectInterval * Math.pow(1.5, reconnectCountRef.current))
  }, [reconnectAttempts, reconnectInterval])

  const connect = useCallback(() => {
    if (!url) return
    if (wsRef.current?.readyState === WebSocket.OPEN) return

    try {
      setStatus("CONNECTING")
      const ws = new WebSocket(url)
      wsRef.current = ws

      ws.onopen = () => {
        setStatus("OPEN")
        reconnectCountRef.current = 0
        onOpen?.()
      }

      ws.onmessage = (event) => {
        try {
          const data: WebSocketEvent = JSON.parse(event.data)
          onMessage?.(data)

          if (data.type && subscribersRef.current.has(data.type)) {
            const subscribers = subscribersRef.current.get(data.type)!
            subscribers.forEach(callback => callback(data.payload))
          }
        } catch (e) {
          console.error("Failed to parse WebSocket message", e)
        }
      }

      ws.onclose = () => {
        setStatus("CLOSED")
        onClose?.()
        handleReconnect()
      }

      ws.onerror = (error) => {
        setStatus("ERROR")
        onError?.(error)
      }
    } catch {
      setStatus("ERROR")
      handleReconnect()
    }
  }, [url, onMessage, onOpen, onClose, onError, handleReconnect])

  useEffect(() => {
    connectRef.current = connect
  }, [connect])

  const disconnect = useCallback(() => {
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
    setStatus("CLOSED")
  }, [])

  const subscribe = useCallback((type: string, callback: (payload: unknown) => void) => {
    if (!subscribersRef.current.has(type)) {
      subscribersRef.current.set(type, new Set())
    }
    subscribersRef.current.get(type)!.add(callback)

    return () => {
      const subscribers = subscribersRef.current.get(type)
      if (subscribers) {
        subscribers.delete(callback)
        if (subscribers.size === 0) {
          subscribersRef.current.delete(type)
        }
      }
    }
  }, [])

  const send = useCallback((type: string, payload: unknown) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, payload }))
    } else {
      console.warn("WebSocket is not open. Cannot send message.")
    }
  }, [])

  useEffect(() => {
    return () => disconnect()
  }, [disconnect])

  return {
    status,
    connect,
    disconnect,
    subscribe,
    send,
  }
}
