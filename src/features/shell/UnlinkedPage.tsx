import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'

export function UnlinkedPage({ email }: { email: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm space-y-3 rounded-md border border-border bg-card p-6 text-center">
        <h1 className="text-lg font-semibold">รอแอดมินผูกบัญชีกับชื่อของคุณ</h1>
        <p className="text-sm text-muted-foreground">{email}</p>
        <Button variant="outline" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</Button>
      </div>
    </div>
  )
}
