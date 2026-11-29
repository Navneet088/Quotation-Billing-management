import React, { useState } from "react";

type Item = {
  name: string;
  hsn: string;
  unit: string;
  qty: number;
  rate: number;
  gst: number;
};

type CreditNote = {
  id: number;
  number: string;
  customer: string;
  invoice: string;
  date: string;
  reason: string;
  items: Item[];
  total: number;
};

const initialNotes: CreditNote[] = [
  {
    id: 1,
    number: "CN-00003",
    customer: "Delhi Enterprises Pvt Ltd",
    invoice: "INV-00001",
    date: "13 Nov 2026",
    reason: "",
    items: [{ name: "Product", hsn: "", unit: "NOS", qty: 1, rate: 1000, gst: 18 }],
    total: 1180,
  },
  {
    id: 2,
    number: "CN-00002",
    customer: "Delhi Enterprises Pvt Ltd",
    invoice: "—",
    date: "13 Nov 2026",
    reason: "Price adjustment",
    items: [{ name: "Product", hsn: "", unit: "NOS", qty: 1, rate: 500, gst: 18 }],
    total: 590,
  },
];

export default function CreditNotesPage() {
  const [notes, setNotes] = useState<CreditNote[]>(initialNotes);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);

  const [customer, setCustomer] = useState("");
  const [invoice, setInvoice] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState("");
  const [items, setItems] = useState<Item[]>([
    { name: "", hsn: "", unit: "NOS", qty: 1, rate: 0, gst: 18 },
  ]);

  const total = items.reduce((sum, item) => {
    const taxable = item.qty * item.rate;
    return sum + taxable + taxable * item.gst / 100;
  }, 0);

  const taxable = items.reduce((sum, item) => sum + item.qty * item.rate, 0);
  const gstAmount = total - taxable;

  const inputStyle: React.CSSProperties = {
    padding: 10,
    border: "1px solid #cbd5e1",
    borderRadius: 6,
    width: "100%",
    boxSizing: "border-box",
  };

  const updateItem = (index: number, key: keyof Item, value: string) => {
    setItems(old => old.map((item, i) =>
      i === index
        ? { ...item, [key]: ["qty", "rate", "gst"].includes(key) ? Number(value) : value }
        : item
    ));
  };

  const openNew = () => {
    setEditId(null);
    setCustomer("");
    setInvoice("");
    setDate(new Date().toISOString().slice(0, 10));
    setReason("");
    setItems([{ name: "", hsn: "", unit: "NOS", qty: 1, rate: 0, gst: 18 }]);
    setShowForm(true);
  };

  const saveNote = () => {
    if (!customer) {
      alert("Please select customer");
      return;
    }

    if (!items.some(item => item.name.trim())) {
      alert("Please enter at least one item name");
      return;
    }

    const note: CreditNote = {
      id: editId ?? Date.now(),
      number: editId
        ? notes.find(n => n.id === editId)!.number
        : `CN-${String(notes.length + 1).padStart(5, "0")}`,
      customer,
      invoice: invoice || "—",
      date: new Date(date + "T00:00:00").toLocaleDateString("en-GB", {
        day: "2-digit", month: "short", year: "numeric",
      }),
      reason,
      items,
      total,
    };

    if (editId) {
      setNotes(notes.map(n => n.id === editId ? note : n));
    } else {
      setNotes([note, ...notes]);
    }

    setShowForm(false);
  };

  const editNote = (note: CreditNote) => {
    setEditId(note.id);
    setCustomer(note.customer);
    setInvoice(note.invoice === "—" ? "" : note.invoice);
    setReason(note.reason);
    setItems(note.items);
    setDate(new Date(note.date).toISOString().slice(0, 10));
    setShowForm(true);
  };

  const deleteNote = (id: number) => {
    if (window.confirm("Delete this credit note?")) {
      setNotes(notes.filter(n => n.id !== id));
    }
  };

  const filtered = notes.filter(n =>
    `${n.number} ${n.customer}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={{ padding: 28, background: "#f8fafc", minHeight: "100vh", color: "#172033" }}>
      {!showForm ? (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <div>
              <h2 style={{ margin: 0 }}>Credit Notes</h2>
              <p style={{ color: "#64748b" }}>
                Money returned or credited back to a customer — linked notes reduce the invoice's balance due automatically.
              </p>
            </div>
            <button onClick={openNew} style={{ background: "#2563eb", color: "white", border: 0, borderRadius: 7, padding: "12px 18px", cursor: "pointer" }}>
              + New credit note
            </button>
          </div>

          <input
            placeholder="⌕  Search number or customer..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ ...inputStyle, maxWidth: 345, marginBottom: 14 }}
          />

          <div style={{ background: "white", border: "1px solid #e2e8f0", borderRadius: 10, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 750 }}>
              <thead>
                <tr style={{ color: "#64748b", textAlign: "left", fontSize: 13 }}>
                  {["NUMBER", "CUSTOMER", "INVOICE REF", "DATE", "TOTAL", "ACTIONS"].map(h =>
                    <th key={h} style={{ padding: 15, borderBottom: "1px solid #e2e8f0" }}>{h}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map(n => (
                  <tr key={n.id}>
                    <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0" }}>
                      <b style={{ color: "#2563eb" }}>{n.number}</b><br />
                      <small style={{ color: "#94a3b8" }}>{n.date}</small>
                    </td>
                    <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0" }}>{n.customer}</td>
                    <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0" }}>{n.invoice}</td>
                    <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0" }}>{n.reason || "—"}</td>
                    <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0", fontWeight: "bold" }}>
                      ₹{n.total.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </td>
                    <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0", whiteSpace: "nowrap" }}>
                      <button title="Edit" onClick={() => editNote(n)} style={{ border: 0, background: "none", cursor: "pointer" }}>✎</button>
                      <button title="Download" onClick={() => window.print()} style={{ border: 0, background: "none", cursor: "pointer" }}>⇩</button>
                      <button title="Delete" onClick={() => deleteNote(n.id)} style={{ border: 0, background: "none", color: "red", cursor: "pointer" }}>✕</button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && <tr><td colSpan={6} style={{ padding: 25, textAlign: "center" }}>No credit notes found</td></tr>}
              </tbody>
            </table>
            <p style={{ padding: "0 15px", color: "#64748b", fontSize: 13 }}>
              {filtered.length} credit notes · page 1 of 1
            </p>
          </div>
        </>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <h2>{editId ? "Edit Credit Note" : "New Credit Note"}</h2>
              <p style={{ color: "#64748b" }}>Crediting against an invoice automatically reduces its balance due.</p>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setShowForm(false)} style={{ padding: 11, background: "white", border: "1px solid #cbd5e1", borderRadius: 6 }}>← Back</button>
              <button onClick={saveNote} style={{ padding: 11, background: "#2563eb", color: "white", border: 0, borderRadius: 6 }}>▣ Save credit note</button>
            </div>
          </div>

          <div style={{ background: "white", padding: 18, border: "1px solid #e2e8f0", borderRadius: 9, marginTop: 15 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>
              <div>
                <label>Customer *</label>
                <select value={customer} onChange={e => setCustomer(e.target.value)} style={inputStyle}>
                  <option value="">— Select customer —</option>
                  <option>Delhi Enterprises Pvt Ltd</option>
                  <option>Rajesh Kumar</option>
                  <option>ABC Traders</option>
                </select>
              </div>
              <div>
                <label>Against invoice</label>
                <select value={invoice} onChange={e => setInvoice(e.target.value)} style={inputStyle}>
                  <option value="">— Standalone (no invoice) —</option>
                  <option>INV-00001</option>
                  <option>INV-00002</option>
                </select>
              </div>
              <div>
                <label>Credit Note Date *</label>
                <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inputStyle} />
              </div>
            </div>
            <div style={{ marginTop: 15 }}>
              <label>Reason</label>
              <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Why is this credit being issued?" style={inputStyle} />
            </div>
          </div>

          <div style={{ background: "white", border: "1px solid #e2e8f0", borderRadius: 9, marginTop: 17, overflowX: "auto" }}>
            <div style={{ padding: 17, display: "flex", justifyContent: "space-between" }}>
              <b>Items being credited</b>
              <button onClick={() => setItems([...items, { name: "", hsn: "", unit: "NOS", qty: 1, rate: 0, gst: 18 }])} style={{ padding: 9, border: "1px solid #cbd5e1", background: "white", borderRadius: 6 }}>+ Add item</button>
            </div>
            <table style={{ width: "100%", minWidth: 850, borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ color: "#64748b", fontSize: 12, textAlign: "left" }}>
                  {["#", "ITEM NAME *", "HSN/SAC", "UNIT", "QTY *", "RATE *", "GST %", "LINE TOTAL", ""].map(h =>
                    <th key={h} style={{ padding: 12, borderTop: "1px solid #e2e8f0" }}>{h}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => (
                  <tr key={i}>
                    <td style={{ padding: 10 }}>{i + 1}</td>
                    {(["name", "hsn"] as const).map(key => (
                      <td key={key} style={{ padding: 7 }}>
                        <input value={item[key]} placeholder={key === "name" ? "Item name" : "HSN/SAC"} onChange={e => updateItem(i, key, e.target.value)} style={inputStyle} />
                      </td>
                    ))}
                    <td style={{ padding: 7 }}>
                      <select value={item.unit} onChange={e => updateItem(i, "unit", e.target.value)} style={inputStyle}>
                        <option>NOS</option><option>PCS</option><option>KG</option><option>LTR</option>
                      </select>
                    </td>
                    {(["qty", "rate", "gst"] as const).map(key => (
                      <td key={key} style={{ padding: 7 }}>
                        <input type="number" min="0" value={item[key]} onChange={e => updateItem(i, key, e.target.value)} style={{ ...inputStyle, width: 85 }} />
                      </td>
                    ))}
                    <td style={{ padding: 10, whiteSpace: "nowrap" }}>
                      ₹{(item.qty * item.rate * (1 + item.gst / 100)).toFixed(2)}
                    </td>
                    <td><button onClick={() => setItems(items.filter((_, index) => index !== i))} style={{ border: 0, color: "red", background: "none" }}>♜</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ background: "white", padding: 18, border: "1px solid #e2e8f0", borderRadius: 9, marginTop: 17, display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 20 }}>
            <div style={{ color: "#64748b", lineHeight: 2 }}>
              Taxable: ₹{taxable.toFixed(2)}<br />
              GST: ₹{gstAmount.toFixed(2)}
            </div>
            <h3>Credit Total: <span style={{ color: "red" }}>₹{total.toFixed(2)}</span></h3>
          </div>
        </>
      )}
    </div>
  );
}