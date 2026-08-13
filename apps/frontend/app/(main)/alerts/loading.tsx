export default function AlertsLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-2">
          <div className="h-8 w-48 bg-muted rounded border-2 border-border"></div>
          <div className="h-4 w-64 bg-muted rounded border-2 border-border"></div>
        </div>
        <div className="h-12 w-32 bg-muted rounded border-2 border-border"></div>
      </header>

      <div className="w-full bg-surface border-2 border-border shadow-neo">
        <div className="h-14 border-b-2 border-border bg-muted"></div>
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-16 border-b-2 border-border flex items-center px-6">
             <div className="h-4 w-1/4 bg-muted rounded"></div>
          </div>
        ))}
      </div>
    </div>
  )
}
