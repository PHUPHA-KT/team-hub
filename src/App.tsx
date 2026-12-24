import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/lib/queryClient'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { AppShell } from '@/features/shell/AppShell'
import { AdminLayout } from '@/features/admin/AdminLayout'
import { TeamsPage } from '@/features/admin/teams/TeamsPage'
import { PeoplePage } from '@/features/admin/people/PeoplePage'
import { AccountsPage } from '@/features/admin/accounts/AccountsPage'
import { DataPage } from '@/features/admin/data/DataPage'
import { CoinSettingsPage } from '@/features/admin/coins/CoinSettingsPage'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { Toaster } from '@/components/ui/sonner'
import { UndoProvider } from '@/features/work/undo'
import { PromptProvider } from '@/features/work/components/PromptDialog'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { RecurringPage } from '@/features/recurring/RecurringPage'
import { CalendarPage } from '@/features/calendar/CalendarPage'
import { AllStoriesPage } from '@/features/all/AllStoriesPage'
import { TodayPage } from '@/features/today/TodayPage'
import { NewStoriesPage } from '@/features/newstory/NewStoriesPage'
import { SchedulePage } from '@/features/schedule/SchedulePage'
import { ExpensesPage } from '@/features/expenses/ExpensesPage'
import { TrashPage } from '@/features/trash/TrashPage'
import { IncomePage } from '@/features/income/IncomePage'
import { LedgerPage } from '@/features/ledger/LedgerPage'
import { useMe } from '@/features/auth/useMe'
import { HistoryPage } from '@/features/history/HistoryPage'
import { ReportsPage } from '@/features/reports/ReportsPage'
import { canSeeHistory, canSeeMoney, canSeeReports } from '@/lib/permissions'

function MoneyGuard({ children }: { children: React.ReactNode }) {
  const { data: me } = useMe()
  if (!me) return null
  return canSeeMoney(me) ? <>{children}</> : <Navigate to="/" replace />
}

function HistoryGuard({ children }: { children: React.ReactNode }) {
  const { data: me } = useMe()
  if (!me) return null
  return canSeeHistory(me) ? <>{children}</> : <Navigate to="/" replace />
}

function ReportsGuard({ children }: { children: React.ReactNode }) {
  const { data: me } = useMe()
  if (!me) return null
  return canSeeReports(me) ? <>{children}</> : <Navigate to="/" replace />
}

const ComingSoon = () => <p className="text-muted-foreground">ยังไม่เปิดใช้ — มาในช่วงถัดไป</p>

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <HashRouter>
          <UndoProvider>
          <PromptProvider>
          <ConfirmProvider>
          <ErrorBoundary>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<AppShell />}>
              <Route index element={<TodayPage />} />
              <Route path="recurring" element={<RecurringPage />} />
              <Route path="all" element={<AllStoriesPage />} />
              <Route path="calendar" element={<CalendarPage />} />
              <Route path="new" element={<NewStoriesPage />} />
              <Route path="schedule" element={<SchedulePage />} />
              <Route path="history" element={<HistoryGuard><HistoryPage /></HistoryGuard>} />
              <Route path="reports" element={<ReportsGuard><ReportsPage /></ReportsGuard>} />
              <Route path="expenses" element={<MoneyGuard><ExpensesPage /></MoneyGuard>} />
              <Route path="income" element={<MoneyGuard><IncomePage /></MoneyGuard>} />
              <Route path="ledger" element={<MoneyGuard><LedgerPage /></MoneyGuard>} />
              <Route path="trash" element={<MoneyGuard><TrashPage /></MoneyGuard>} />
              <Route path="admin" element={<AdminLayout />}>
                <Route index element={<Navigate to="teams" replace />} />
                <Route path="teams" element={<TeamsPage />} />
                <Route path="people" element={<PeoplePage />} />
                <Route path="accounts" element={<AccountsPage />} />
                <Route path="coins" element={<CoinSettingsPage />} />
                <Route path="data" element={<DataPage />} />
                <Route path="*" element={<ComingSoon />} />
              </Route>
              <Route path="*" element={<ComingSoon />} />
            </Route>
          </Routes>
          </ErrorBoundary>
          </ConfirmProvider>
          </PromptProvider>
          </UndoProvider>
        </HashRouter>
        <Toaster />
      </AuthProvider>
    </QueryClientProvider>
  )
}
