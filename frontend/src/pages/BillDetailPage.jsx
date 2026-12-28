import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import api from "../api/axios";
import Layout from "../components/Layout";
import ConfirmDialog from "../components/ConfirmDialog";
import "./SuppliersPage.css";
import "./BillDetailPage.css";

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

export default function BillDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [bill, setBill] = useState(null);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showItemForm, setShowItemForm] = useState(false);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [preview, setPreview] = useState(false);


  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [emailSending, setEmailSending] = useState(false);
  const [emailMessage, setEmailMessage] = useState("");

  // Clear the "saved" / "emailed" message after 3 seconds
  useEffect(() => {
    if (!emailMessage) return;
    const timer = setTimeout(() => setEmailMessage(""), 3000);
    return () => clearTimeout(timer);
  }, [emailMessage]);
  const [qrUrl, setQrUrl] = useState("");
  const [itemForm, setItemForm] = useState({
    item: "",
    quantity: "",
    unit_price: "",
  });
  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    method: "CASH",
  });

  const loadBill = () => {
    setLoading(true);
    Promise.all([api.get(`/bills/${id}/`), api.get("/inventory-items/")])
      .then(([billRes, invRes]) => {
        setBill(billRes.data);
        setCustomerName(billRes.data.customer_name || "");
        setCustomerEmail(billRes.data.customer_email || "");
        setInventoryItems(invRes.data.results ?? invRes.data);
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadBill();
  }, [id]);

  // Load payment QR only while a balance is due (Style A invoice)
  useEffect(() => {
    if (!bill) return;
    const paid = bill.payments.reduce((sum, p) => sum + parseFloat(p.amount), 0);
    const due = parseFloat(bill.total_amount) - paid;
    if (due <= 0) {
      setQrUrl("");
      return;
    }
    let active = true;
    let objectUrl = "";
    api.get(`/bills/${id}/invoice/qr/`, { responseType: "blob" })
      .then((res) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(res.data);
        setQrUrl(objectUrl);
      })
      .catch(() => {
        if (active) setQrUrl("");
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [bill, id]);

  const handleSaveCustomer = async () => {
    try {
      await api.patch(`/bills/${id}/`, { customer_name: customerName, customer_email: customerEmail });
      setEmailMessage("Customer details saved.");
      loadBill();
    } catch (err) {
      alert("Failed to update customer details.");
    }
  };

  const handleDownloadInvoice = async () => {
    try {
      const res = await api.get(`/bills/${id}/invoice/`, { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `bill-${id}-invoice.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert("Failed to download invoice PDF.");
    }
  };

  const handleEmailInvoice = async () => {
    setEmailMessage("");
    const email = (customerEmail || "").trim();
    if (!email) {
      alert("Enter a customer email first.");
      return;
    }
    setEmailSending(true);
    try {
      // Save latest email/name before sending
      await api.patch(`/bills/${id}/`, { customer_name: customerName, customer_email: email });
      const res = await api.post(`/bills/${id}/email-invoice/`, { email });
      setEmailMessage(res.data?.detail || `Invoice emailed to ${email}.`);
      loadBill();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setEmailMessage(typeof detail === "string" ? detail : "Failed to email invoice.");
    } finally {
      setEmailSending(false);
    }
  };

  const handleItemSelect = (itemId) => {
    const selected = inventoryItems.find((i) => String(i.id) === String(itemId));
    setItemForm((prev) => ({
      ...prev,
      item: itemId,
      // Auto-fill selling price from the product/brand, but allow manual override
      unit_price:
        prev.unit_price === "" || prev.unit_price === prev._autoPrice
          ? (selected ? String(selected.selling_price ?? "") : "")
          : prev.unit_price,
      _autoPrice: selected ? String(selected.selling_price ?? "") : "",
    }));
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const { _autoPrice, ...payload } = itemForm;
      await api.post("/bill-items/", { bill: id, ...payload });
      setItemForm({ item: "", quantity: "", unit_price: "" });
      setShowItemForm(false);
      loadBill();
    } catch (err) {
      setError(apiMessage(err, "Failed to add item."));
    } finally {
      setSaving(false);
    }
  };

  const handleAddPayment = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      await api.post("/payments/", { bill: id, ...paymentForm });
      setPaymentForm({ amount: "", method: "CASH" });
      setShowPaymentForm(false);
      loadBill();
    } catch (err) {
      setError(apiMessage(err, "Failed to record payment."));
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteItem = (item) => setDeleteTarget(item);

  const handleDeleteItem = async () => {
    try {
      await api.delete(`/bill-items/${deleteTarget.id}/`);
      setDeleteTarget(null);
      loadBill();
    } catch (err) {
      alert("Failed to delete item.");
    }
  };


  if (loading) {
    return (
      <Layout title="Bill Details">
        <p>Loading...</p>
      </Layout>
    );
  }

  if (!bill) {
    return (
      <Layout title="Bill Details">
        <p>Bill not found.</p>
      </Layout>
    );
  }

  const totalPaid = bill.payments.reduce((sum, p) => sum + parseFloat(p.amount), 0);
  const rawBalance = parseFloat(bill.total_amount) - totalPaid;
  const balanceDue = Math.max(rawBalance, 0);
  const overpaidAmount = rawBalance < 0 ? Math.abs(rawBalance) : 0;
  const billNo = `BILL-${String(bill.id).padStart(4, "0")}`;

  return (
    <Layout title={`Bill ${billNo}`} subtitle="Manage items and payments for this bill.">
      <div className="no-print">
        <button className="link-btn" onClick={() => navigate("/billing")}>
          &larr; Back to Billing
        </button>
      </div>

      {/* Editable controls (hidden on print) */}
      <div className="no-print">
        <div className="bill-summary" style={{ marginTop: 20 }}>
          <div className="bill-summary-row">
            <div className="bill-field">
              <label>Customer Name</label>
              <div className="bill-inline-edit">
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Walk-in Customer"
                />
              </div>
            </div>
            <div className="bill-field">
              <label>Customer Email</label>
              <div className="bill-inline-edit">
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="customer@example.com"
                />
                <button className="link-btn" onClick={handleSaveCustomer}>Save</button>
              </div>
            </div>
            <div className="bill-stat">
              <span>Total</span>
              <strong>Rs. {parseFloat(bill.total_amount).toLocaleString()}</strong>
            </div>
            <div className="bill-stat">
              <span>Paid</span>
              <strong>Rs. {totalPaid.toLocaleString()}</strong>
            </div>
            <div className="bill-stat">
              <span>Balance Due</span>
              <strong className={balanceDue > 0 ? "due" : ""}>Rs. {balanceDue.toLocaleString()}</strong>
              {overpaidAmount > 0 && (
                <span style={{ fontSize: 11, color: "#C9A24B", fontWeight: 600, display: "block" }}>
                  Overpaid by Rs. {overpaidAmount.toLocaleString()}
                </span>
              )}
            </div>
            <div className="bill-stat">
              <span>Status</span>
              <span className={`status-pill ${bill.status.toLowerCase()}`}>{bill.status}</span>
            </div>
          </div>
        </div>

        <div className="page-header" style={{ justifyContent: "flex-end", marginTop: 24 }}>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              className="primary-btn"
              onClick={() => { setShowItemForm(!showItemForm); setShowPaymentForm(false); setError(""); }}
            >
              {showItemForm ? "Cancel" : "+ Add Item"}
            </button>
            <button
              className="primary-btn"
              onClick={() => { setShowPaymentForm(!showPaymentForm); setShowItemForm(false); setError(""); }}
            >
              {showPaymentForm ? "Cancel" : "Record Payment"}
            </button>
          </div>
        </div>

        {showItemForm && (
          <form className="supplier-form" onSubmit={handleAddItem}>
            <div className="form-grid">
              <div className="form-field">
                <label>Item (Brand) *</label>
                <select value={itemForm.item} onChange={(e) => handleItemSelect(e.target.value)} required>
                  <option value="">Select item</option>
                  {inventoryItems.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.display_name || i.name} — Rs. {parseFloat(i.selling_price || 0).toLocaleString()} ({i.current_stock} {i.unit} available)
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Quantity *</label>
                <input
                  type="number"
                  step="0.01"
                  value={itemForm.quantity}
                  onChange={(e) => setItemForm({ ...itemForm, quantity: e.target.value })}
                  required
                  min="0.01"
                />
              </div>
              <div className="form-field">
                <label>Unit Price (Rs.) *</label>
                <input
                  type="number"
                  step="0.01"
                  value={itemForm.unit_price}
                  onChange={(e) => setItemForm({ ...itemForm, unit_price: e.target.value })}
                  required
                  min="0"
                />
                <small style={{ color: "var(--ink-soft)", fontSize: 11 }}>
                  Auto-filled from the product&apos;s selling price. You can override it.
                </small>
              </div>
            </div>
            {error && <div className="form-error">{error}</div>}
            <button type="submit" className="primary-btn" disabled={saving}>
              {saving ? "Saving..." : "Add Item"}
            </button>
          </form>
        )}

        {showPaymentForm && (
          <form className="supplier-form" onSubmit={handleAddPayment}>
            <div className="form-grid">
              <div className="form-field">
                <label>Amount *</label>
                <input
                  type="number"
                  step="0.01"
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                  required
                  min="0.01"
                />
              </div>
              <div className="form-field">
                <label>Method *</label>
                <select
                  value={paymentForm.method}
                  onChange={(e) => setPaymentForm({ ...paymentForm, method: e.target.value })}
                  required
                >
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                  <option value="ESEWA">eSewa</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              </div>
            </div>
            {error && <div className="form-error">{error}</div>}
            <button type="submit" className="primary-btn" disabled={saving}>
              {saving ? "Saving..." : "Record Payment"}
            </button>
          </form>
        )}

        {bill.items.length > 0 && (
        <div className="table-card" style={{ marginTop: 20 }}>
          <div className="dash-table-header"><h3>Items</h3></div>
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Brand</th>
                <th>Quantity</th>
                <th>Unit Price</th>
                <th>Subtotal</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {bill.items.length === 0 && (
                <tr><td colSpan="6" className="empty-row">No items added yet.</td></tr>
              )}
              {bill.items.map((it) => (
                <tr key={it.id}>
                  <td className="cell-strong">{it.item_name}</td>
                  <td>{it.brand_name || "—"}</td>
                  <td>{it.quantity}</td>
                  <td>Rs. {parseFloat(it.unit_price).toLocaleString()}</td>
                  <td>Rs. {parseFloat(it.subtotal).toLocaleString()}</td>
                  <td>
                    <button className="link-btn danger" onClick={() => confirmDeleteItem(it)}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}

        {bill.payments.length > 0 && (
        <div className="table-card" style={{ marginTop: 20 }}>
          <div className="dash-table-header"><h3>Payments</h3></div>
          <table>
            <thead>
              <tr>
                <th>Amount</th>
                <th>Method</th>
                <th>Recorded By</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {bill.payments.length === 0 && (
                <tr><td colSpan="4" className="empty-row">No payments recorded yet.</td></tr>
              )}
              {bill.payments.map((p) => (
                <tr key={p.id}>
                  <td className="cell-strong">Rs. {parseFloat(p.amount).toLocaleString()}</td>
                  <td>{p.method}</td>
                  <td>{p.recorded_by_username}</td>
                  <td>{new Date(p.paid_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {emailMessage && (
        <div className="no-print" style={{ marginBottom: 14, padding: "10px 12px", borderRadius: 10, background: "var(--success-soft)", color: "#2F8F5B", fontSize: 13 }}>
          {emailMessage}
        </div>
      )}

      {bill.payments.length === 0 && bill.items.length > 0 && (
        <button type="button" className="primary-btn no-print" style={{ marginTop: 20 }} onClick={() => setPreview(!preview)}>
          {preview ? "Hide invoice" : "View Invoice"}
        </button>
      )}

      {(bill.payments.length > 0 || preview) && (
        <div style={{ marginTop: 24 }}>
      <div className="bill-actions no-print" style={{ display: "flex", gap: 10, marginBottom: 16, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: 1 }} />
        <button className="primary-btn" onClick={handleDownloadInvoice}>
          Download PDF Invoice
        </button>
        <button className="primary-btn" onClick={handleEmailInvoice} disabled={emailSending}>
          {emailSending ? "Sending..." : "Email Invoice"}
        </button>
        <button className="link-btn" onClick={() => window.print()} style={{ marginLeft: 4 }}>
          Print
        </button>
      </div>
      {/* Printable invoice */}
      <div className="invoice-print-area">
        <div className="invoice-header">
          <div>
            <div className="invoice-brand">ProcureIQ</div>
            <div className="invoice-brand-sub">Sales Invoice</div>
          </div>
          <div className="invoice-meta">
            <div><span className="invoice-meta-label">Invoice No.</span> <strong>{billNo}</strong></div>
            <div><span className="invoice-meta-label">Date</span> {new Date(bill.created_at).toLocaleString()}</div>
            <div>
              <span className="invoice-meta-label">Status</span>{" "}
              <span className={`status-pill ${bill.status.toLowerCase()}`}>{bill.status}</span>
            </div>
          </div>
        </div>

        <div className="invoice-customer">
          <span className="invoice-meta-label">Bill To:</span>{" "}
          <strong>{bill.customer_name || "Walk-in Customer"}</strong>
          {bill.customer_email ? <span style={{ marginLeft: 12, color: "#666" }}>{bill.customer_email}</span> : null}
        </div>

        <table className="invoice-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Item</th>
              <th>Brand</th>
              <th>Qty</th>
              <th>Unit Price (Rs.)</th>
              <th>Amount (Rs.)</th>
            </tr>
          </thead>
          <tbody>
            {bill.items.length === 0 && (
              <tr><td colSpan="6" className="empty-row">No items added yet.</td></tr>
            )}
            {bill.items.map((it, idx) => (
              <tr key={it.id}>
                <td>{idx + 1}</td>
                <td className="cell-strong">{it.item_name}</td>
                <td>{it.brand_name || "—"}</td>
                <td>{it.quantity}</td>
                <td>{parseFloat(it.unit_price).toLocaleString()}</td>
                <td>{parseFloat(it.subtotal).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="invoice-totals">
          <div className="invoice-totals-row"><span>Subtotal</span><strong>Rs. {parseFloat(bill.total_amount).toLocaleString()}</strong></div>
          <div className="invoice-totals-row"><span>Paid</span><span>Rs. {totalPaid.toLocaleString()}</span></div>
          <div className="invoice-totals-row invoice-totals-balance">
            <span>Balance Due</span>
            <strong>Rs. {balanceDue.toLocaleString()}</strong>
          </div>
          {overpaidAmount > 0 && (
            <div className="invoice-totals-row" style={{ color: "#C9A24B" }}>
              <span>Overpaid</span><span>Rs. {overpaidAmount.toLocaleString()}</span>
            </div>
          )}
        </div>

        {balanceDue > 0 && (
          <div className="invoice-pay-block">
            {qrUrl && <img src={qrUrl} alt="Payment QR" className="invoice-qr" />}
            <div className="invoice-pay-details">
              <strong>Pay by QR / Bank Transfer</strong>
              <div>eSewa / Khalti: 98XXXXXXXX &nbsp;|&nbsp; Bank: Nepal Bank Ltd., A/C 01234567890 (ProcureIQ Pvt. Ltd.)</div>
              <div className="invoice-pay-note">Scan to pay the balance due, then share the reference with the cashier for confirmation.</div>
            </div>
          </div>
        )}

        <div className="invoice-footer">
          <span>Thank you for your business.</span>
        </div>
      </div>

        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Remove Bill Item"
        message={`Remove "${deleteTarget?.item_name}" from this bill? The item quantity will be restored to inventory and the bill total will be recalculated.`}
        onConfirm={handleDeleteItem}
        onCancel={() => setDeleteTarget(null)}
      />
    </Layout>
  );
}