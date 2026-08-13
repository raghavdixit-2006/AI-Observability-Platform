import { Card, CardHeader, CardContent } from "@/components/ui/card"

export default function DashboardLoading() {
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <div className="h-8 w-64 bg-muted animate-pulse border-2 border-border"></div>
        <div className="h-4 w-96 bg-muted animate-pulse border-2 border-border"></div>
      </header>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="animate-pulse">
            <CardHeader className="pb-2">
              <div className="h-4 w-24 bg-muted border-2 border-border"></div>
            </CardHeader>
            <CardContent>
              <div className="h-10 w-32 bg-muted border-2 border-border"></div>
            </CardContent>
          </Card>
        ))}
      </div>
      
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {Array.from({ length: 2 }).map((_, i) => (
          <Card key={i} className="animate-pulse">
            <CardHeader>
              <div className="h-6 w-32 bg-muted border-2 border-border"></div>
            </CardHeader>
            <CardContent className="h-[300px]">
              <div className="h-full w-full bg-muted border-2 border-border"></div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
