import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { TenantLayout, RoleRoute, FeatureRoute } from '@/app/TenantLayout'
import { RegisterStorePage, LoginPage } from '@/features/tenant/AuthPages'
import { CatalogPage, PlatformLandingPage } from '@/features/landing/StorefrontPages'
import { CustomCakePage } from '@/features/cake3d/CakeCustomizer'
import { PosPage } from '@/features/pos/PosPage'
import { OwnerPage } from '@/features/dashboard/OwnerDashboard'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PlatformLandingPage />} />
        <Route path="/3d" element={<TenantLayout fallbackSlug="kue-kita" />}>
          <Route index element={<FeatureRoute feature="cake_3d_viewer"><CustomCakePage /></FeatureRoute>} />
        </Route>
        <Route path="/register-store" element={<RegisterStorePage />} />
        <Route path="/t/:slug" element={<TenantLayout />}>
          <Route index element={<CatalogPage />} />
          <Route path="catalog" element={<CatalogPage catalogOnly />} />
          <Route path="custom" element={<FeatureRoute feature="cake_3d_viewer"><CustomCakePage /></FeatureRoute>} />
          <Route path="login" element={<LoginPage />} />
          <Route path="pos" element={<FeatureRoute feature="pos_cashier"><RoleRoute roles={['kasir', 'owner']}><PosPage /></RoleRoute></FeatureRoute>} />
          <Route path="dashboard" element={<RoleRoute roles={['owner']}><OwnerPage /></RoleRoute>} />
        </Route>
        <Route path="*" element={<PlatformLandingPage />} />
      </Routes>
    </BrowserRouter>
  )
}
