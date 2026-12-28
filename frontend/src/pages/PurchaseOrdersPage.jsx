import { useEffect, useState } from "react";
import api from "../api/axios";
import Layout from "../components/Layout";
import ConfirmDialog from "../components/ConfirmDialog";
import { useAuth } from "../context/AuthContext";
import "./SuppliersPage.css";

const EMPTY_FORM = {
  supplier: "",
  quotation: "",
  item_name: "",
  brand: "",
  inventory_item: "",
  quantity: "",
  unit_price: "",
  expected_delivery_date: "",
};

function apiMessage(err, fallback) {
  const data = err?.response?.data;
  if (!data) return fallback;
  if (typeof data === "string") return data;
  if (typeof data.detail === "string") return data.detail;
  const first = Object.values(data)[0];
  if (Array.isArray(first)) return first.join(" ");
  if (typeof first === "string") return first;
  return JSON.stringify(data);
}

export default function PurchaseOrdersPage() {
  const { user } = useAuth();
  const canApprove = user?.role === "OWNER" || user?.role === "ADMIN";
  const canEdit = user?.role === "ADMIN" || user?.role === "PROCUREMENT_STAFF";

  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [quotations, setQuotations] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [brands, setBrands] = useState([]);
  const [brandOptions, setBrandOptions] = useState([]);
  const [brandLoading, setBrandLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const itemNames = [...new Set(inventoryItems.map((i) => i.name))].sort((a, b) =>
    a.localeCompare(b),
  );

  const findInventoryItem = (name, brandId) =>
    inventoryItems.find(
      (i) =>
        i.name.toLowerCase() === (name || "").trim().toLowerCase() &&
        (brandId ? String(i.brand) === String(brandId) : true),
    );

  const loadData = () => {
    setLoading(true);
    Promise.all([
      api.get("/purchase-orders/"),
      api.get("/suppliers/"),
      api.get("/quotations/"),
      api.get("/inventory-items/"),
      api.get("/brands/"),
    ])
      .then(([poRes, sRes, qRes, iRes, bRes]) => {
        setPurchaseOrders(poRes.data.results ?? poRes.data);
        setSuppliers(sRes.data.results ?? sRes.data);
        setQuotations(qRes.data.results ?? qRes.data);
        setInventoryItems(iRes.data.results ?? iRes.data);
        setBrands(bRes.data.results ?? bRes.data);
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  // Dependent Brand list: only brands that supply the selected item
  useEffect(() => {
    let active = true;
    const itemName = form.item_name.trim();
    if (!itemName) {
      setBrandLoading(false);
      setBrandOptions(brands);
      return;
    }
    setBrandOptions([]);
    setBrandLoading(true);
    const timer = setTimeout(() => {
      api
        .get("/brands/", { params: { item_name: itemName } })
        .then((res) => {
          if (!active) return;
          const opts = res.data.results ?? res.data;
          setBrandOptions(opts);
          setForm((prev) => {
            if (
              prev.brand &&
              !opts.some((b) => String(b.id) === String(prev.brand))
            ) {
              return { ...prev, brand: "", inventory_item: "", unit_price: "" };
            }
            // Auto-select the single brand when the item has only one
            if (!prev.brand && opts.length === 1) {
              const inv = findInventoryItem(prev.item_name, opts[0].id);
              return {
                ...prev,
                brand: String(opts[0].id),
                inventory_item: inv ? String(inv.id) : "",
                unit_price: inv ? String(inv.selling_price ?? "") : prev.unit_price,
              };
            }
            return prev;
          });
        })
        .catch(() => {
          if (active) setBrandOptions([]);
        })
        .finally(() => {
          if (active) setBrandLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form.item_name, brands, inventoryItems]);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleItemChange = (e) => {
    setForm((prev) => ({
      ...prev,
      item_name: e.target.value,
      brand: "",
      inventory_item: "",
      unit_price: "",
    }));
  };

  const handleBrandChange = (e) => {
    const brandId = e.target.value;
    const inv = findInventoryItem(form.item_name, brandId);
    setForm((prev) => ({
      ...prev,
      brand: brandId,
      inventory_item: inv ? String(inv.id) : "",
      unit_price: inv ? String(inv.selling_price ?? "") : prev.unit_price,
    }));
  };

  const handleQuotationChange = (e) => {
    const qId = e.target.value;
    const q = quotations.find((x) => String(x.id) === String(qId));
    if (!q) {
      setForm((prev) => ({ ...prev, quotation: "" }));
      return;
    }
    const qBrand =
      typeof q.brand === "object" ? q.brand?.id : q.brand;
    const inv = findInventoryItem(q.item_name, qBrand);
    setForm((prev) => ({
      ...prev,
      quotation: String(q.id),
      supplier: String(q.supplier),
      item_name: q.item_name,
      brand: qBrand ? String(qBrand) : "",
      inventory_item: inv ? String(inv.id) : "",
      quantity: q.quantity ? String(q.quantity) : prev.quantity,
      unit_price: q.unit_price ? String(q.unit_price) : prev.unit_price,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payload = {
        supplier: form.supplier,
        quotation: form.quotation || null,
        inventory_item: form.inventory_item || null,
        item_name: form.item_name,
        quantity: form.quantity,
        unit_price: form.unit_price,
        expected_delivery_date: form.expected_delivery_date || null,
      };
      await api.post("/purchase-orders/", payload);
      setForm(EMPTY_FORM);
      setShowForm(false);
      loadData();
    } catch (err) {
      setError(apiMessage(err, "Failed to create purchase order."));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setError("");
    try {
      await api.delete(`/purchase-orders/${deleteTarget.id}/`);
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      setError(apiMessage(err, "Failed to delete purchase order."));
      setDeleteTarget(null);
    }
  };

  const handleApprove = async (po) => {
    setError("");
    try {
      await api.post(`/purchase-orders/${po.id}/approve/`);
      loadData();
    } catch (err) {
      setError(apiMessage(err, "Failed to approve purchase order."));
    }
  };

  const handleStatusChange = async (po, status) => {
    setError("");
    setSaving(true);
    try {
      await api.patch(`/purchase-orders/${po.id}/`, { status });
      loadData();
    } catch (err) {
      setError(apiMessage(err, "Failed to update purchase order status."));
    } finally {
      setSaving(false);
    }
  };

  const linkedItem = inventoryItems.find(
    (i) => String(i.id) === String(form.inventory_item),
  );

  return (
    <Layout
      title="Purchase Orders"
      subtitle="Create, approve, and receive purchase orders sent to suppliers."
    >
      <div className="page-header" style={{ justifyContent: "flex-end" }}>
        {canEdit && (
          <button
            className="primary-btn"
            onClick={() => {
              setShowForm(!showForm);
              setError("");
            }}
          >
            {showForm ? "Cancel" : "+ Create Purchase Order"}
          </button>
        )}
      </div>

      {error && <div className="form-error" style={{ marginBottom: 14 }}>{error}</div>}

      {showForm && canEdit && (
        <form className="supplier-form" onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-field">
              <label>Supplier *</label>
              <select
                name="supplier"
                value={form.supplier}
                onChange={handleChange}
                required
              >
                <option value="">Select supplier</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>From Quotation (optional)</label>
              <select
                name="quotation"
                value={form.quotation}
                onChange={handleQuotationChange}
              >
                <option value="">None</option>
                {quotations.map((q) => (
                  <option key={q.id} value={q.id}>
                    QTN-{String(q.id).padStart(4, "0")} — {q.display_name || q.item_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Item *</label>
              <select
                name="item_name"
                value={form.item_name}
                onChange={handleItemChange}
                required
              >
                <option value="">Select item</option>
                {itemNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Brand</label>
              <select
                name="brand"
                value={form.brand}
                onChange={handleBrandChange}
                disabled={!form.item_name || brandLoading}
              >
                <option value="">Select brand</option>
                {brandOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              {!brandLoading && form.item_name && brandOptions.length === 0 && (
                <small style={{ display: "block", marginTop: 5, color: "#B45309", fontSize: 12 }}>
                  Brand not available
                </small>
              )}
            </div>
            <div className="form-field">
              <label>Quantity *</label>
              <input
                type="number"
                name="quantity"
                value={form.quantity}
                onChange={handleChange}
                required
                min="1"
              />
            </div>
            <div className="form-field">
              <label>Unit Price (Rs.) *</label>
              <input
                type="number"
                step="0.01"
                name="unit_price"
                value={form.unit_price}
                onChange={handleChange}
                required
              />
              <small style={{ color: "var(--ink-soft)", fontSize: 11 }}>
                {linkedItem
                  ? `Auto-filled from ${linkedItem.display_name}. You can override it.`
                  : "Auto-filled from the selected item or quotation."}
              </small>
            </div>
            <div className="form-field">
              <label>Expected Delivery Date</label>
              <input
                type="date"
                name="expected_delivery_date"
                value={form.expected_delivery_date}
                onChange={handleChange}
              />
            </div>
            <div className="form-field" style={{ alignSelf: "end" }}>
              <small style={{ color: linkedItem ? "#2F8F5B" : "#B45309", fontSize: 12 }}>
                {linkedItem
                  ? `Linked to Inventory: ${linkedItem.display_name} — stock will update on delivery.`
                  : "Not linked to an inventory item — delivery will not update stock."}
              </small>
            </div>
          </div>
          <button type="submit" className="primary-btn" disabled={saving}>
            {saving ? "Saving..." : "Save Purchase Order"}
          </button>
        </form>
      )}

      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th>PO No.</th>
              <th>Supplier</th>
              <th>Item</th>
              <th>Qty</th>
              <th>Total</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan="7" className="empty-row">
                  Loading...
                </td>
              </tr>
            )}
            {!loading && purchaseOrders.length === 0 && (
              <tr>
                <td colSpan="7" className="empty-row">
                  No purchase orders yet.
                </td>
              </tr>
            )}
            {purchaseOrders.map((po) => {
              const needsApproval = po.requires_approval && !po.is_approved;
              return (
                <tr key={po.id}>
                  <td className="cell-strong">
                    PO-{String(po.id).padStart(4, "0")}
                  </td>
                  <td>{po.supplier_name}</td>
                  <td>
                    {po.inventory_item_name || po.item_name}
                    {po.stock_recorded && (
                      <span
                        className="status-pill confirmed"
                        style={{ marginLeft: 6, fontSize: 10 }}
                        title="Stock-in recorded on delivery"
                      >
                        Stock Updated
                      </span>
                    )}
                  </td>
                  <td>{po.quantity}</td>
                  <td>Rs. {parseFloat(po.total_amount).toLocaleString()}</td>
                  <td>
                    <span className={`status-pill ${po.status.toLowerCase()}`}>
                      {po.status}
                    </span>
                    {needsApproval && (
                      <span className="status-pill pending" style={{ marginLeft: 6 }}>
                        Needs Approval
                      </span>
                    )}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {needsApproval && canApprove && (
                      <button
                        className="link-btn"
                        style={{ marginRight: 8 }}
                        disabled={saving}
                        onClick={() => handleApprove(po)}
                      >
                        Approve
                      </button>
                    )}
                    {canEdit &&
                      (po.status === "PENDING" || po.status === "DELAYED") &&
                      !needsApproval && (
                        <button
                          className="link-btn"
                          style={{ marginRight: 8 }}
                          disabled={saving}
                          onClick={() => handleStatusChange(po, "CONFIRMED")}
                        >
                          Confirm
                        </button>
                      )}
                    {canEdit &&
                      po.status === "CONFIRMED" &&
                      !po.stock_recorded && (
                        <button
                          className="link-btn"
                          style={{ marginRight: 8 }}
                          disabled={saving}
                          onClick={() => handleStatusChange(po, "DELIVERED")}
                          title="Record delivery and add stock to inventory"
                        >
                          Mark Delivered
                        </button>
                      )}
                    {canEdit &&
                      (po.status === "PENDING" || po.status === "CONFIRMED") && (
                        <button
                          className="link-btn"
                          style={{ marginRight: 8 }}
                          disabled={saving}
                          onClick={() => handleStatusChange(po, "DELAYED")}
                        >
                          Delay
                        </button>
                      )}
                    {canEdit &&
                      ["PENDING", "CONFIRMED", "DELAYED"].includes(po.status) && (
                        <button
                          className="link-btn"
                          style={{ marginRight: 8 }}
                          disabled={saving}
                          onClick={() => handleStatusChange(po, "CANCELLED")}
                        >
                          Cancel
                        </button>
                      )}
                    {canEdit && !po.stock_recorded && (
                      <button
                        className="link-btn danger"
                        disabled={saving}
                        onClick={() => setDeleteTarget(po)}
                      >
                        Delete
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Purchase Order"
        message={`Are you sure you want to delete PO-${String(deleteTarget?.id).padStart(4, "0")}? This cannot be undone.`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Layout>
  );
}