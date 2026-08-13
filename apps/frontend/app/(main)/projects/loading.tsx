export default function ProjectsLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-2">
          <div className="h-8 w-48 bg-muted rounded border-2 border-border"></div>
          <div className="h-4 w-64 bg-muted rounded border-2 border-border"></div>
        </div>
        <div className="h-12 w-40 bg-muted rounded border-2 border-border"></div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-64 bg-surface border-2 border-border rounded"></div>
        ))}
      </div>
    </div>
  )
}
