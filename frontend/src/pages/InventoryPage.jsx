import { useEffect, useState } from "react";
import api from "../api/axios";
import Layout from "../components/Layout";
import ConfirmDialog from "../components/ConfirmDialog";
import { useAuth } from "../context/AuthContext";
import "./SuppliersPage.css";

const UNITS = ["kg", "litre", "piece", "packet", "gram", "dozen"];
const SIMILARITY_CUTOFF = 0.8;

// Longest-common-subsequence similarity for catching misspelled brand names
function similarity(a, b) {
  const x = (a || "").replace(/\s+/g, " ").trim().toLowerCase();
  const y = (b || "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!x || !y) return 0;
  const m = x.length;
  const n = y.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = x[i - 1] === y[j - 1]
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return (2 * dp[m][n]) / (m + n);
}

function findSimilarBrand(name, brands) {
  const candidate = (name || "").replace(/\s+/g, " ").trim();
  if (candidate.length < 2) return null;
  let best = null;
  let bestScore = 0;
  for (const b of brands) {
    const score = similarity(candidate, b.name);
    if (score >= SIMILARITY_CUTOFF && score > bestScore) {
      best = b;
      bestScore = score;
    }
  }
  return best;
}

function apiMessage(err, fallback) {
  const data = err?.response?.data;
  if (!data) return fallback;
  if (typeof data === "string") return data;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.name)) return data.name.join(" ");
  if (typeof data.name === "string") return data.name;
  return JSON.stringify(data);
}

export default function InventoryPage() {
  const { user } = useAuth();
  const canEdit = user?.role === "ADMIN" || user?.role === "PROCUREMENT_STAFF";
  const [items, setItems] = useState([]);
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showItemForm, setShowItemForm] = useState(false);
  const [showMoveForm, setShowMoveForm] = useState(false);
  const [showBrandForm, setShowBrandForm] = useState(false);
  const [brandOptions, setBrandOptions] = useState([]);
  const [brandLoading, setBrandLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [itemForm, setItemForm] = useState({
    name: "",
    brand: "",
    unit: "kg",
    low_stock_threshold: "10",
    selling_price: "",
  });
  const [brandName, setBrandName] = useState("");
  const [moveForm, setMoveForm] = useState({
    item: "",
    movement_type: "IN",
    quantity: "",
    reason: "",
  });

  const loadItems = () => {
    setLoading(true);
    Promise.all([api.get("/inventory-items/"), api.get("/brands/")])
      .then(([itemsRes, brandsRes]) => {
        setItems(itemsRes.data.results ?? itemsRes.data);
        setBrands(brandsRes.data.results ?? brandsRes.data);
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadItems();
  }, []);

  // Dependent Brand list: only brands that supply the item being entered
  useEffect(() => {
    let active = true;
    const name = itemForm.name.trim();
    if (!name) {
      setBrandLoading(false);
      setBrandOptions(brands);
      return;
    }
    setBrandOptions([]);
    setBrandLoading(true);
    const timer = setTimeout(() => {
      api.get("/brands/", { params: { item_name: name } })
        .then((res) => {
          if (!active) return;
          const opts = res.data.results ?? res.data;
          setBrandOptions(opts);
          setItemForm((prev) => {
            if (!prev.brand) return prev;
            return opts.some((b) => String(b.id) === String(prev.brand))
              ? prev
              : { ...prev, brand: "" };
          });
        })
        .catch(() => {
          if (active) setBrandOptions([]);
        })
        .finally(() => {
          if (active) setBrandLoading(false);
        });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [itemForm.name, brands]);

  const handleItemChange = (e) =>
    setItemForm({ ...itemForm, [e.target.name]: e.target.value });
  const handleMoveChange = (e) =>
    setMoveForm({ ...moveForm, [e.target.name]: e.target.value });

  const similarBrand = findSimilarBrand(brandName, brands);

  const handleAddBrand = async (e) => {
    e.preventDefault();
    if (!brandName.trim()) return;
    setError("");
    if (similarBrand) {
      setError(`"${brandName.trim()}" looks like "${similarBrand.name}". Select it from the Brand dropdown instead.`);
      return;
    }
    setSaving(true);
    try {
      const res = await api.post("/brands/", { name: brandName.trim() });
      setBrandName("");
      setShowBrandForm(false);
      await loadItems();
      setItemForm((prev) => ({ ...prev, brand: String(res.data.id) }));
    } catch (err) {
      setError(apiMessage(err, "Failed to add brand."));
    } finally {
      setSaving(false);
    }
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payload = {
        ...itemForm,
        brand: itemForm.brand || null,
        selling_price: itemForm.selling_price === "" ? 0 : itemForm.selling_price,
      };
      await api.post("/inventory-items/", payload);
      setItemForm({ name: "", brand: "", unit: "kg", low_stock_threshold: "10", selling_price: "" });
      setShowItemForm(false);
      loadItems();
    } catch (err) {
      setError(apiMessage(err, "Failed to add item."));
    } finally {
      setSaving(false);
    }
  };

  const handleLogMovement = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      await api.post("/stock-movements/", moveForm);
      setMoveForm({ item: "", movement_type: "IN", quantity: "", reason: "" });
      setShowMoveForm(false);
      loadItems();
    } catch (err) {
      setError(apiMessage(err, "Failed to log movement."));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (item) => setDeleteTarget(item);

  const handleDelete = async () => {
    try {
      await api.delete(`/inventory-items/${deleteTarget.id}/`);
      setDeleteTarget(null);
      loadItems();
    } catch (err) {
      alert("Failed to delete item.");
    }
  };

  return (
    <Layout title="Inventory" subtitle="Track stock levels, brands, and pricing.">
      <div className="page-header" style={{ justifyContent: "flex-end" }}>
        {canEdit && (
          <div style={{ display: "flex", gap: 10 }}>
            <button
              className="primary-btn"
              onClick={() => {
                setShowMoveForm(!showMoveForm);
                setShowItemForm(false);
                setShowBrandForm(false);
                setError("");
              }}
            >
              {showMoveForm ? "Cancel" : "Log Movement"}
            </button>
            <button
              className="primary-btn"
              onClick={() => {
                setShowItemForm(!showItemForm);
                setShowMoveForm(false);
                setError("");
              }}
            >
              {showItemForm ? "Cancel" : "+ Add Item"}
            </button>
          </div>
        )}
      </div>

      {showItemForm && canEdit && (
        <form className="supplier-form" onSubmit={handleAddItem}>
          <div className="form-grid">
            <div className="form-field">
              <label>Item Name *</label>
              <input name="name" value={itemForm.name} onChange={handleItemChange} required />
            </div>
            <div className="form-field">
              <label>Brand</label>
              <div style={{ display: "flex", gap: 8 }}>
                <select name="brand" value={itemForm.brand} onChange={handleItemChange} style={{ flex: 1 }}>
                  <option value="">No brand</option>
                  {brandOptions.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
                <button type="button" className="link-btn" onClick={() => setShowBrandForm((v) => !v)}>
                  {showBrandForm ? "Close" : "+ Brand"}
                </button>
              </div>
              {!brandLoading && itemForm.name.trim() && brandOptions.length === 0 && (
                <small style={{ display: "block", marginTop: 5, color: "#B45309", fontSize: 12 }}>
                  Brand not available
                </small>
              )}
            </div>
            <div className="form-field">
              <label>Unit *</label>
              <select name="unit" value={itemForm.unit} onChange={handleItemChange} required>
                {UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Selling Price (Rs.)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                name="selling_price"
                value={itemForm.selling_price}
                onChange={handleItemChange}
                placeholder="0.00"
              />
            </div>
            <div className="form-field">
              <label>Low Stock Threshold</label>
              <input
                type="number"
                step="0.01"
                name="low_stock_threshold"
                value={itemForm.low_stock_threshold}
                onChange={handleItemChange}
              />
            </div>
          </div>

          {showBrandForm && (
            <div style={{ maxWidth: 520, marginBottom: 12 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                <div className="form-field" style={{ flex: 1, marginBottom: 0 }}>
                  <label>New Brand Name</label>
                  <input value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="e.g. Amul" />
                </div>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={handleAddBrand}
                  disabled={saving || !brandName.trim() || !!similarBrand}
                >
                  Add
                </button>
              </div>
              {similarBrand && (
                <small style={{ display: "block", marginTop: 6, color: "#B45309", fontSize: 12 }}>
                  Did you mean &ldquo;{similarBrand.name}&rdquo;? Select it from the Brand dropdown — similar names are blocked to prevent typos.
                </small>
              )}
            </div>
          )}

          {error && <div className="form-error">{error}</div>}
          <button type="submit" className="primary-btn" disabled={saving}>
            {saving ? "Saving..." : "Save Item"}
          </button>
        </form>
      )}

      {showMoveForm && canEdit && (
        <form className="supplier-form" onSubmit={handleLogMovement}>
          <div className="form-grid">
            <div className="form-field">
              <label>Item *</label>
              <select name="item" value={moveForm.item} onChange={handleMoveChange} required>
                <option value="">Select item</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.display_name || i.name} ({i.current_stock} {i.unit})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Movement Type *</label>
              <select name="movement_type" value={moveForm.movement_type} onChange={handleMoveChange} required>
                <option value="IN">Stock In</option>
                <option value="OUT">Stock Out</option>
              </select>
            </div>
            <div className="form-field">
              <label>Quantity *</label>
              <input type="number" step="0.01" name="quantity" value={moveForm.quantity} onChange={handleMoveChange} required min="0.01" />
            </div>
            <div className="form-field">
              <label>Reason *</label>
              <input name="reason" placeholder="e.g. PO #3 delivered, Wastage" value={moveForm.reason} onChange={handleMoveChange} required />
            </div>
          </div>
          {error && <div className="form-error">{error}</div>}
          <button type="submit" className="primary-btn" disabled={saving}>
            {saving ? "Saving..." : "Log Movement"}
          </button>
        </form>
      )}

      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Brand</th>
              <th>Unit</th>
              <th>Selling Price</th>
              <th>Current Stock</th>
              <th>Low Stock Threshold</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan="8" className="empty-row">Loading...</td></tr>
            )}
            {!loading && items.length === 0 && (
              <tr><td colSpan="8" className="empty-row">No inventory items yet.</td></tr>
            )}
            {items.map((i) => (
              <tr key={i.id}>
                <td className="cell-strong">{i.name}</td>
                <td>{i.brand_name || <span style={{ color: "var(--ink-soft)" }}>—</span>}</td>
                <td>{i.unit}</td>
                <td>Rs. {parseFloat(i.selling_price || 0).toLocaleString()}</td>
                <td>{i.current_stock}</td>
                <td>{i.low_stock_threshold}</td>
                <td>
                  <span className={`status-pill ${i.is_low_stock ? "low-stock" : "approved"}`}>
                    {i.is_low_stock ? "Low Stock" : "OK"}
                  </span>
                </td>
                <td>
                  {canEdit && (
                    <button className="link-btn danger" onClick={() => confirmDelete(i)}>Delete</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Inventory Item"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? This cannot be undone.`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Layout>
  );
}
