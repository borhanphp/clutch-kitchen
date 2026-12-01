// Shown instantly while a dashboard page renders on the server, so navigation responds to the
// click instead of freezing until the page's data arrives. The sidebar stays in place.
function Bar({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-md bg-sunken ${className}`} />;
}

export default function DashboardLoading() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading">
      <div className="mb-6 space-y-2">
        <Bar className="h-3 w-28" />
        <Bar className="h-7 w-64" />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="rounded-card border border-line bg-surface p-5 shadow-card">
            <Bar className="h-3 w-20" />
            <Bar className="mt-3 h-6 w-28" />
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-card border border-line bg-surface p-5 shadow-card">
        <Bar className="h-4 w-40" />
        <div className="mt-5 space-y-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Bar key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
