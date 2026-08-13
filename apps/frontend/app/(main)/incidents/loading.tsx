export default function IncidentsLoading() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="h-8 w-48 bg-muted animate-pulse border-2 border-border"></div>
        <div className="h-4 w-72 bg-muted animate-pulse border-2 border-border"></div>
      </header>

      <div className="flex gap-4">
        <div className="h-10 w-64 bg-muted animate-pulse border-2 border-border"></div>
        <div className="h-10 w-32 bg-muted animate-pulse border-2 border-border"></div>
      </div>

      <div className="flex flex-col gap-2">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="w-full h-16 bg-muted animate-pulse border-2 border-border"></div>
        ))}
      </div>
    </div>
  )
}
