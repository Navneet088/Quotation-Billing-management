import React, { useState } from "react";

type Customer = {
  id: number;
  name: string;
  contact: string;
  type: string;
  mobile: string;
  email: string;
  city: string;
  outstanding: number;
};

const initialCustomers: Customer[] = [
  {
    id: 1,
    name: "Delhi Enterprises Pvt Ltd",
    contact: "Rajesh Kumar",
    type: "B2C",
    mobile: "9876543210",
    email: "abc@gmail.com",
    city: "Delhi",
    outstanding: 59500,
  },
];

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>(initialCustomers);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);

  const emptyForm = {
    name: "",
    contact: "",
    type: "B2C",
    mobile: "",
    alternate: "",
    email: "",
    gstin: "",
    state: "",
    stateCode: "",
    city: "",
    pin: "",
    billing: "",
    shipping: "",
  };

  const [form, setForm] = useState(emptyForm);

  const update = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const saveCustomer = () => {
    if (!form.name.trim()) {
      alert("Please enter customer name");
      return;
    }

    const customer: Customer = {
      id: editId ?? Date.now(),
      name: form.name,
      contact: form.contact,
      type: form.type,
      mobile: form.mobile,
      email: form.email,
      city: form.city,
      outstanding: 0,
    };

    if (editId) {
      setCustomers(customers.map(c => c.id === editId ? customer : c));
    } else {
      setCustomers([...customers, customer]);
    }

    setForm(emptyForm);
    setShowForm(false);
    setEditId(null);
  };

  const editCustomer = (c: Customer) => {
    setEditId(c.id);
    setForm({ ...emptyForm, name: c.name, contact: c.contact, type: c.type,
      mobile: c.mobile, email: c.email, city: c.city });
    setShowForm(true);
  };

  const deleteCustomer = (id: number) => {
    if (window.confirm("Delete this customer?")) {
      setCustomers(customers.filter(c => c.id !== id));
    }
  };

  const filtered = customers.filter(c =>
    `${c.name} ${c.mobile} ${c.email} ${c.city}`.toLowerCase().includes(search.toLowerCase())
  );

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "11px", border: "1px solid #cbd5e1",
    borderRadius: "6px", boxSizing: "border-box", fontSize: "14px",
  };

  const field = (label: string, name: string, type = "text") => (
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: "block", marginBottom: 7, fontSize: 13, fontWeight: 500 }}>
        {label}
      </label>
      <input name={name} type={type} value={(form as any)[name]}
        onChange={update} style={inputStyle} />
    </div>
  );

  return (
    <div style={{ padding: 28, background: "#f8fafc", minHeight: "100vh", color: "#172033" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 15 }}>
        <div>
          <h2 style={{ margin: 0 }}>Customers</h2>
          <p style={{ color: "#64748b" }}>Add customers once, then select them on any quotation, invoice or receipt.</p>
        </div>
        <button onClick={() => { setForm(emptyForm); setEditId(null); setShowForm(true); }}
          style={{ background: "#2563eb", color: "white", padding: "12px 20px", border: 0, borderRadius: 7, cursor: "pointer" }}>
          + Add customer
        </button>
      </div>

      <input placeholder="⌕  Search name, mobile, GSTIN, city..."
        value={search} onChange={e => setSearch(e.target.value)}
        style={{ ...inputStyle, maxWidth: 345, marginBottom: 14 }} />

      <div style={{ background: "white", border: "1px solid #e2e8f0", borderRadius: 10, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
          <thead>
            <tr style={{ color: "#64748b", textAlign: "left", fontSize: 13 }}>
              {["NAME", "CONTACT", "LOCATION", "OUTSTANDING", "DOCS", "ACTIONS"].map(h =>
                <th key={h} style={{ padding: 15, borderBottom: "1px solid #e2e8f0" }}>{h}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {filtered.map(c => (
              <tr key={c.id}>
                <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0" }}>
                  <b style={{ color: "#2563eb" }}>{c.name}</b><br />
                  <small style={{ color: "#94a3b8" }}>{c.type}</small>
                </td>
                <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0" }}>
                  {c.mobile}<br /><small style={{ color: "#94a3b8" }}>{c.email}</small>
                </td>
                <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0" }}>⌖ {c.city}</td>
                <td style={{ padding: 15, color: "red", borderBottom: "1px solid #e2e8f0" }}>
                  ₹{c.outstanding.toLocaleString("en-IN")}
                </td>
                <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0" }}>0 inv · 0 qt</td>
                <td style={{ padding: 15, borderBottom: "1px solid #e2e8f0", whiteSpace: "nowrap" }}>
                  <button onClick={() => editCustomer(c)} style={{ border: 0, background: "none", cursor: "pointer" }}>✎</button>
                  <button onClick={() => deleteCustomer(c.id)} style={{ border: 0, background: "none", color: "red", cursor: "pointer" }}>♜</button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={6} style={{ padding: 25, textAlign: "center", color: "#64748b" }}>No customers found</td></tr>
            )}
          </tbody>
        </table>
        <p style={{ padding: "0 15px", color: "#64748b", fontSize: 13 }}>
          {filtered.length} customers · page 1 of 1
        </p>
      </div>

      {showForm && (
        <div style={{ position: "fixed", inset: 0, background: "#0007", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 1000, padding: 15 }}>
          <div style={{ background: "white", width: 700, maxWidth: "100%", maxHeight: "90vh", overflowY: "auto", borderRadius: 10, padding: 22 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <h3>{editId ? "Edit customer" : "Add customer"}</h3>
              <button onClick={() => setShowForm(false)} style={{ border: 0, background: "none", cursor: "pointer" }}>✕</button>
            </div>
            <p style={{ color: "#64748b", fontSize: 13 }}>Fields marked * are required.</p>

            {field("Customer Name *", "name")}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 15 }}>
              {field("Contact Person", "contact")}
              <div>
                <label>Customer Type</label>
                <select name="type" value={form.type} onChange={update} style={inputStyle}>
                  <option>B2C</option><option>B2B</option>
                </select>
              </div>
              {field("Mobile", "mobile", "tel")}
              {field("Alternate Mobile", "alternate", "tel")}
              {field("Email", "email", "email")}
              {field("GSTIN", "gstin")}
              {field("State", "state")}
              {field("State Code", "stateCode")}
              {field("City", "city")}
              {field("PIN Code", "pin")}
            </div>
            <div style={{ marginTop: 10 }}>{field("Billing Address", "billing")}{field("Shipping Address", "shipping")}</div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button onClick={() => setShowForm(false)} style={{ padding: 12, border: "1px solid #cbd5e1", borderRadius: 6, background: "white" }}>Cancel</button>
              <button onClick={saveCustomer} style={{ padding: 12, border: 0, borderRadius: 6, background: "#2563eb", color: "white" }}>Save customer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}