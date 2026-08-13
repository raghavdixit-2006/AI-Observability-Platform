export default function SettingsLoading() {
  return (
    <div className="max-w-4xl space-y-8">
      <header className="space-y-2">
        <div className="h-8 w-32 bg-muted animate-pulse border-2 border-border"></div>
        <div className="h-4 w-64 bg-muted animate-pulse border-2 border-border"></div>
      </header>

      <div className="flex gap-2 border-b-2 border-border pb-2">
         {Array.from({ length: 5 }).map((_, i) => (
           <div key={i} className="h-10 w-24 bg-muted animate-pulse border-2 border-border"></div>
         ))}
      </div>

      <div className="h-64 w-full bg-muted animate-pulse border-2 border-border"></div>
    </div>
  )
}
