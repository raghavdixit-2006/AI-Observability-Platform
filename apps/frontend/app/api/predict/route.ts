import { NextResponse } from "next/server"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders,
  })
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const message = body?.message

    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json(
        { error: "Log message cannot be empty" },
        { status: 400, headers: corsHeaders }
      )
    }

    const mlUrl = process.env.ML_SERVICE_URL || "http://localhost:8000"
    const startTime = performance.now()

    const res = await fetch(`${mlUrl}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: message.trim() }),
      cache: "no-store",
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      return NextResponse.json(
        { error: err.detail || `ML service returned status ${res.status}` },
        { status: res.status, headers: corsHeaders }
      )
    }

    const data = await res.json()
    const latencyMs = Math.round(performance.now() - startTime)
    return NextResponse.json({ ...data, latencyMs }, { headers: corsHeaders })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to connect to ML service" },
      { status: 500, headers: corsHeaders }
    )
  }
}
