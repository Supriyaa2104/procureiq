import { Routes, Route, Navigate } from "react-router-dom";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import SuppliersPage from "./pages/SuppliersPage";
import QuotationsPage from "./pages/QuotationsPage";
import PurchaseOrdersPage from "./pages/PurchaseOrdersPage";
import InventoryPage from "./pages/InventoryPage";
import BillingPage from "./pages/BillingPage";
import BillDetailPage from "./pages/BillDetailPage";
import SupplierPaymentsPage from "./pages/SupplierPaymentsPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import { useAuth } from "./context/AuthContext";

const ALL = ["ADMIN", "OWNER", "PROCUREMENT_STAFF", "CASHIER"];
const PROCUREMENT = ["ADMIN", "OWNER", "PROCUREMENT_STAFF"];
const BILLING = ["ADMIN", "OWNER", "CASHIER"];

function RequireRole({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return children;
}

function App() {
  const { user, loading } = useAuth();

  if (loading) return <p style={{ padding: 40 }}>Loading...</p>;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <LoginPage />} />
      <Route path="/dashboard" element={<RequireRole roles={ALL}><DashboardPage /></RequireRole>} />
      <Route path="/suppliers" element={<RequireRole roles={PROCUREMENT}><SuppliersPage /></RequireRole>} />
      <Route path="/quotations" element={<RequireRole roles={PROCUREMENT}><QuotationsPage /></RequireRole>} />
      <Route path="/purchase-orders" element={<RequireRole roles={PROCUREMENT}><PurchaseOrdersPage /></RequireRole>} />
      <Route path="/inventory" element={<RequireRole roles={PROCUREMENT}><InventoryPage /></RequireRole>} />
      <Route path="/billing" element={<RequireRole roles={BILLING}><BillingPage /></RequireRole>} />
      <Route path="/billing/:id" element={<RequireRole roles={BILLING}><BillDetailPage /></RequireRole>} />
      <Route path="/supplier-payments" element={<RequireRole roles={PROCUREMENT}><SupplierPaymentsPage /></RequireRole>} />
      <Route path="/analytics" element={<RequireRole roles={ALL}><AnalyticsPage /></RequireRole>} />
      <Route path="*" element={<Navigate to={user ? "/dashboard" : "/login"} replace />} />
    </Routes>
  );
}

export default App;