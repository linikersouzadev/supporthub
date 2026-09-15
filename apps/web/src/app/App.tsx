import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './layout/AppShell.js';
import { AppProviders } from './providers/AppProviders.js';
import { AuditPage } from '../features/audit/AuditPage.js';
import { ActivationPage } from '../features/auth/ActivationPage.js';
import { LoginPage } from '../features/auth/LoginPage.js';
import { ClientCreatePage } from '../features/clients/ClientCreatePage.js';
import { ClientDetailPage } from '../features/clients/ClientDetailPage.js';
import { ClientsPage } from '../features/clients/ClientsPage.js';
import { RequireAuth } from '../features/auth/RequireAuth.js';
import { RequirePermission } from '../features/auth/RequirePermission.js';
import { NotFoundPage } from '../features/foundation/NotFoundPage.js';
import { HomePage } from '../features/home/HomePage.js';
import { AdminUsersPage } from '../features/users/AdminUsersPage.js';
import { TicketCreatePage } from '../features/tickets/TicketCreatePage.js';
import { TicketDetailPage } from '../features/tickets/TicketDetailPage.js';
import { TicketsPage } from '../features/tickets/TicketsPage.js';

export function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/activate" element={<ActivationPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppShell />}>
              <Route index element={<HomePage />} />
              <Route path="tickets" element={<RequirePermission permission="tickets.read"><TicketsPage /></RequirePermission>} />
              <Route path="tickets/new" element={<RequirePermission permission="tickets.create"><TicketCreatePage /></RequirePermission>} />
              <Route path="tickets/:ticketId" element={<RequirePermission permission="tickets.read"><TicketDetailPage /></RequirePermission>} />
              <Route path="clients" element={<RequirePermission permission="clients.read"><ClientsPage /></RequirePermission>} />
              <Route path="clients/new" element={<RequirePermission permission="clients.write"><ClientCreatePage /></RequirePermission>} />
              <Route path="clients/:organizationId" element={<RequirePermission permission="clients.read"><ClientDetailPage /></RequirePermission>} />
              <Route path="admin/users" element={<RequirePermission permission="members.read"><AdminUsersPage /></RequirePermission>} />
              <Route path="admin/audit" element={<RequirePermission permission="audit.read"><AuditPage /></RequirePermission>} />
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AppProviders>
  );
}
