import { NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "./Sidebar.css";

const navSections = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", path: "/dashboard", icon: "home", roles: ["ADMIN", "OWNER", "PROCUREMENT_STAFF", "CASHIER"] },
      { label: "Analytics", path: "/analytics", icon: "chart", roles: ["ADMIN", "OWNER", "PROCUREMENT_STAFF", "CASHIER"] },
    ],
  },
  {
    label: "Operations",
    items: [
      { label: "Suppliers", path: "/suppliers", icon: "users", roles: ["ADMIN", "OWNER", "PROCUREMENT_STAFF"] },
      { label: "Quotations", path: "/quotations", icon: "file", roles: ["ADMIN", "OWNER", "PROCUREMENT_STAFF"] },
      { label: "Purchase Orders", path: "/purchase-orders", icon: "cart", roles: ["ADMIN", "OWNER", "PROCUREMENT_STAFF"] },
      { label: "Inventory", path: "/inventory", icon: "box", roles: ["ADMIN", "OWNER", "PROCUREMENT_STAFF"] },
      { label: "Billing", path: "/billing", icon: "receipt", roles: ["ADMIN", "OWNER", "CASHIER"] },
      { label: "Supplier Payments", path: "/supplier-payments", icon: "payment", roles: ["ADMIN", "OWNER", "PROCUREMENT_STAFF"] },
    ],
  },
];

const icons = {
  home: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  users: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M16 13H8M16 17H8" /></>,
  cart: <><circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" /><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" /></>,
  box: <><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><path d="M3.3 7.3 12 12l8.7-4.7M12 22V12" /></>,
  receipt: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>,
  payment: <><path d="M12 1v22" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></>,
  chart: <><path d="M3 3v18h18" /><path d="M18.7 8l-5.1 5.2-2.8-2.7L7 14.3" /></>,
};

export default function Sidebar() {
  const { user, logout } = useAuth();
  const initial = user?.username?.[0]?.toUpperCase() || "U";

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="sidebar-brand-mark">P</div>
        <div>
          <div className="sidebar-brand-name">ProcureIQ</div>
          <div className="sidebar-brand-sub">Procurement workspace</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        {navSections.map((section) => {
          const visible = section.items.filter((item) => !item.roles || item.roles.includes(user?.role));
          if (visible.length === 0) return null;
          return (
            <div className="sidebar-section" key={section.label}>
              <div className="sidebar-section-label">{section.label}</div>
              {visible.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) => "sidebar-link" + (isActive ? " active" : "")}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    {icons[item.icon]}
                  </svg>
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-user">
          <div className="sidebar-avatar">{initial}</div>
          <div className="sidebar-user-meta">
            <div className="sidebar-username">{user?.username}</div>
            <div className="sidebar-role">{user?.role}</div>
          </div>
        </div>
        <button className="sidebar-logout" onClick={logout}>Log out</button>
      </div>
    </aside>
  );
}
