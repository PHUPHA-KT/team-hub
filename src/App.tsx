import { HashRouter, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/lib/queryClient'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { AppShell } from '@/features/shell/AppShell'
import { TodayPage } from '@/features/today/TodayPage'

const ComingSoon = () => <p className="text-muted-foreground">ยังไม่เปิดใช้ — มาในช่วงถัดไป</p>

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <HashRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<AppShell />}>
              <Route index element={<TodayPage />} />
              {/* Tasks 7-9 replace this placeholder with the back office routes */}
              <Route path="admin/*" element={<ComingSoon />} />
              <Route path="*" element={<ComingSoon />} />
            </Route>
          </Routes>
        </HashRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
