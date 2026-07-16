export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-muted/30 flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <span className="font-heading text-lg font-semibold tracking-tight">Appointment OS</span>
        </div>
        {children}
      </div>
    </div>
  );
}
