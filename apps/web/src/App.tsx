import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, ArrowDownToLine, ArrowUpRight, Bell, Boxes, ChartNoAxesCombined,
  Check, ChevronDown, CircleDollarSign, ClipboardList, CreditCard, FileText, LayoutDashboard,
  LogOut, Menu, Moon, PackagePlus, Pill, Plus, Search, Settings, ShieldCheck, ShoppingCart,
  ShoppingBag, Store, Sun, Truck, Users, X
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const API = import.meta.env.VITE_API_URL ?? "http://localhost:4000/api";
type User = { id: string; name: string; email: string; role: string };
type Medicine = { id: string; name: string; genericName?: string; category?: string; manufacturer?: string; unit: string; mrp: number; gstRate: number; reorderLevel: number; stock: number; barcode?: string; prescription: string };
type Supplier = { id: string; name: string; companyName?: string; phone?: string; _count: { purchases: number; batches: number } };
type Batch = { id: string; batchNumber: string; quantity: number; expiryDate: string; purchaseCostPaise: number; mrpPaise: number; status: string; medicine: { name: string; unit: string }; supplier?: { name: string } };
type Dashboard = { totalMedicines: number; totalStock: number; stockValuePaise: number; todaySalesPaise: number; todayProfitPaise: number; invoicesToday: number; lowStockCount: number; expiringCount: number; expiredCount: number; supplierCount: number; unreadNotifications: number; salesByDay: { date: string; sales: number }[]; salesByMonth: { month: string; sales: number }[]; recentSales: { id: string; invoiceNumber: string; customerName?: string; totalPaise: number; paymentMethod: string; createdAt: string }[]; topMedicines: { name: string; quantity: number }[]; expiryAlerts: { medicine: string; batch: string; quantity: number; expiry: string; supplier: string }[]; lowStock: { id: string; name: string; stock: number; reorderLevel: number }[]; recentActivity: { id: string; action: string; entity: string; details: string; createdAt: string }[] };
type Page = "Overview" | "Medicines" | "Stock batches" | "Point of sale" | "Purchases" | "Suppliers" | "Invoices" | "Reports";
type CartLine = { medicine: Medicine; quantity: number };

async function request<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...options.headers }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed (${response.status}).`);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
const nav: { name: Page; icon: typeof LayoutDashboard; group: string }[] = [
  { name: "Overview", icon: LayoutDashboard, group: "Workspace" },
  { name: "Medicines", icon: Pill, group: "Workspace" },
  { name: "Stock batches", icon: Boxes, group: "Workspace" },
  { name: "Point of sale", icon: ShoppingCart, group: "Operations" },
  { name: "Purchases", icon: PackagePlus, group: "Operations" },
  { name: "Suppliers", icon: Truck, group: "Operations" },
  { name: "Invoices", icon: FileText, group: "Business" },
  { name: "Reports", icon: ChartNoAxesCombined, group: "Business" }
];

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("medismart-token") ?? "");
  const [user, setUser] = useState<User | null>(() => {
    try { return JSON.parse(localStorage.getItem("medismart-user") ?? "null") as User | null; } catch { return null; }
  });
  const [page, setPage] = useState<Page>("Overview");
  const [data, setData] = useState<Dashboard | null>(null);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [sales, setSales] = useState<Record<string, unknown>[]>([]);
  const [query, setQuery] = useState("");
  const [dark, setDark] = useState(localStorage.getItem("medismart-dark") === "true");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState<"medicine" | "stock" | "supplier" | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState("");

  const run = useCallback(async (action: () => Promise<void>) => {
    setError("");
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
  }, []);

  const refresh = useCallback(async () => {
    if (!token) return;
    await run(async () => {
      const [dashboard, medicineRows, batchRows, supplierRows, saleRows] = await Promise.all([
        request<Dashboard>("/dashboard", token), request<Medicine[]>("/medicines", token),
        request<Batch[]>("/batches", token), request<Supplier[]>("/suppliers", token), request<Record<string, unknown>[]>("/sales", token)
      ]);
      setData(dashboard); setMedicines(medicineRows); setBatches(batchRows); setSuppliers(supplierRows); setSales(saleRows);
    });
  }, [run, token]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  function signOut() {
    localStorage.removeItem("medismart-token"); localStorage.removeItem("medismart-user");
    setToken(""); setUser(null);
  }
  function toggleTheme() {
    setDark((value) => { localStorage.setItem("medismart-dark", String(!value)); return !value; });
  }
  async function submitLogin(email: string, password: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to sign in.");
      localStorage.setItem("medismart-token", result.token); localStorage.setItem("medismart-user", JSON.stringify(result.user));
      setToken(result.token); setUser(result.user);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to sign in."); }
    finally { setBusy(false); }
  }
  async function saveMedicine(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run(async () => {
      await request("/medicines", token, { method: "POST", body: JSON.stringify({
        name: form.get("name"), genericName: form.get("genericName") || undefined, brand: form.get("brand") || undefined, category: form.get("category") || undefined,
        manufacturer: form.get("manufacturer") || undefined, composition: form.get("composition") || undefined,
        medicineType: form.get("medicineType") || undefined, strength: form.get("strength") || undefined,
        packSize: form.get("packSize") || undefined, hsnCode: form.get("hsnCode") || undefined,
        storage: form.get("storage") || undefined, description: form.get("description") || undefined,
        unit: form.get("unit"), barcode: form.get("barcode") || undefined,
        mrp: Number(form.get("mrp")), gstRate: Number(form.get("gstRate")), reorderLevel: Number(form.get("reorderLevel")),
        minStock: Number(form.get("minStock") || 0), maxStock: Number(form.get("maxStock") || 0),
        prescription: form.get("prescription")
      }) });
      setModal(null); setToast("Medicine added to your catalogue."); await refresh();
    });
  }
  async function receiveStock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run(async () => {
      await request("/stock/receive", token, { method: "POST", body: JSON.stringify({
        medicineId: form.get("medicineId"), supplierId: form.get("supplierId") || undefined, batchNumber: form.get("batchNumber"),
        expiryMonth: form.get("expiryMonth"), manufactureDate: form.get("manufactureDate") || undefined,
        quantity: Number(form.get("quantity")), freeQuantity: Number(form.get("freeQuantity") || 0),
        purchaseCost: Number(form.get("purchaseCost")), mrp: Number(form.get("mrp")), invoiceNumber: form.get("invoiceNumber") || undefined
      }) });
      setModal(null); setToast("Stock received and inventory updated."); await refresh();
    });
  }
  async function saveSupplier(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run(async () => {
      await request("/suppliers", token, { method: "POST", body: JSON.stringify({ name: form.get("name"), companyName: form.get("companyName") || undefined, phone: form.get("phone") || undefined, email: form.get("email") || undefined, gstin: form.get("gstin") || undefined, paymentTerms: form.get("paymentTerms") || undefined }) });
      setModal(null); setToast("Supplier saved."); await refresh();
    });
  }
  async function checkout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cart.length) return setError("Add at least one medicine to the cart.");
    const form = new FormData(event.currentTarget);
    const total = cart.reduce((sum, line) => sum + line.medicine.mrp * line.quantity, 0);
    setBusy(true);
    await run(async () => {
      const sale = await request<{ invoiceNumber: string }>("/sales", token, { method: "POST", body: JSON.stringify({
        idempotencyKey: crypto.randomUUID(), customerName: form.get("customerName") || undefined, customerPhone: form.get("customerPhone") || undefined,
        paymentMethod: form.get("paymentMethod"), paid: Number(form.get("paid") || total),
        prescriptionReference: form.get("prescriptionReference") || undefined,
        prescriptionVerified: form.get("prescriptionVerified") === "on",
        items: cart.map((line) => ({ medicineId: line.medicine.id, quantity: line.quantity }))
      }) });
      setCart([]); setToast(`Invoice ${sale.invoiceNumber} created.`); await refresh();
    });
    setBusy(false);
  }
  const filteredMeds = useMemo(() => medicines.filter((medicine) => `${medicine.name} ${medicine.genericName ?? ""} ${medicine.barcode ?? ""}`.toLowerCase().includes(query.toLowerCase())), [medicines, query]);
  const addToCart = (medicine: Medicine) => setCart((items) => {
    const found = items.find((item) => item.medicine.id === medicine.id);
    return found ? items.map((item) => item.medicine.id === medicine.id ? { ...item, quantity: item.quantity + 1 } : item) : [...items, { medicine, quantity: 1 }];
  });
  const removeFromCart = (id: string) => setCart((items) => items.filter((item) => item.medicine.id !== id));

  if (!token || !user) return <Login onSubmit={submitLogin} error={error} busy={busy} />;
  const groups = [...new Set(nav.map((item) => item.group))];
  return <div className={dark ? "app dark" : "app"}>
    <aside className="sidebar">
      <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setPage("Overview"); }}>
        <span className="brand-mark"><Plus size={22} strokeWidth={3} /></span><span>Medi<span className="brand-accent">Smart</span><small>PHARMACY OS</small></span>
      </a>
      <div className="branch-select"><span className="branch-icon"><Store size={16} /></span><span><b>Main store</b><small>Central branch</small></span><ChevronDown size={15} /></div>
      <div className="nav-scroll">{groups.map((group) => <div className="nav-group" key={group}><span className="nav-label">{group}</span>
        {nav.filter((item) => item.group === group).map(({ name, icon: Icon }) => <button key={name} onClick={() => setPage(name)} className={`nav-item ${page === name ? "active" : ""}`}><Icon size={18} /><span>{name}</span>{name === "Overview" && data?.unreadNotifications ? <i className="nav-dot" /> : null}</button>)}
      </div>)}</div>
      <div className="sidebar-bottom"><div className="help-card"><ShieldCheck size={17} /><div><b>Protected workspace</b><small>Data stays on your server</small></div></div><button className="nav-item" onClick={toggleTheme}>{dark ? <Sun size={18} /> : <Moon size={18} />}<span>{dark ? "Light appearance" : "Dark appearance"}</span></button><button className="nav-item"><Settings size={18} /><span>Settings</span></button></div>
    </aside>
    <main className="main">
      <header className="topbar"><button className="mobile-menu icon-button" aria-label="Menu"><Menu size={19} /></button><div className="breadcrumb">Workspace <span>/</span> <b>{page}</b></div>
        <div className="top-actions"><label className="global-search"><Search size={16} /><input placeholder="Search medicines, batches..." value={query} onChange={(e) => setQuery(e.target.value)} /><kbd>⌘ K</kbd></label><button className="icon-button notification-button" aria-label="Notifications" onClick={() => setPage("Overview")}><Bell size={18} />{data?.unreadNotifications ? <i /> : null}</button><div className="user-menu"><div className="avatar">{user.name.split(" ").map((word) => word[0]).slice(0, 2).join("")}</div><div><b>{user.name}</b><small>{user.role.toLowerCase()}</small></div><button className="icon-button" aria-label="Sign out" onClick={signOut}><LogOut size={17} /></button></div></div>
      </header>
      <div className="content">
        {error && <div className="error-banner"><AlertTriangle size={17} />{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
        {page === "Overview" && data && <DashboardPage data={data} onNavigate={setPage} />}
        {page === "Medicines" && <MedicinesPage medicines={filteredMeds} onAdd={() => setModal("medicine")} onSearch={setQuery} onArchive={(id) => void run(async () => { await request(`/medicines/${id}/archive`, token, { method: "PATCH" }); setToast("Medicine archived."); await refresh(); })} />}
        {page === "Stock batches" && <BatchesPage batches={batches} onAdd={() => setModal("stock")} />}
        {page === "Purchases" && <PurchasesPage batches={batches} onAdd={() => setModal("stock")} />}
        {page === "Suppliers" && <SuppliersPage suppliers={suppliers} onAdd={() => setModal("supplier")} />}
        {page === "Point of sale" && <PosPage user={user} medicines={medicines} search={search} setSearch={setSearch} cart={cart} addToCart={addToCart} remove={removeFromCart} onSubmit={checkout} busy={busy} />}
        {page === "Invoices" && <InvoicesPage sales={sales} />}
        {page === "Reports" && data && <ReportsPage data={data} sales={sales} />}
      </div>
    </main>
    {modal && <Modal title={modal === "medicine" ? "Add a medicine" : modal === "stock" ? "Receive stock" : "Add supplier"} onClose={() => setModal(null)}>
      {modal === "medicine" && <MedicineForm onSubmit={saveMedicine} />}
      {modal === "stock" && <StockForm medicines={medicines} suppliers={suppliers} onSubmit={receiveStock} />}
      {modal === "supplier" && <SupplierForm onSubmit={saveSupplier} />}
    </Modal>}
    {toast && <div className="toast"><Check size={17} />{toast}</div>}
  </div>;
}

function Login({ onSubmit, error, busy }: { onSubmit: (email: string, password: string) => void; error: string; busy: boolean }) {
  const [email, setEmail] = useState("admin@medismart.local"); const [password, setPassword] = useState("");
  return <div className="login-screen"><div className="login-decoration decor-one" /><div className="login-decoration decor-two" />
    <div className="login-card"><div className="brand login-brand"><span className="brand-mark"><Plus size={22} strokeWidth={3} /></span><span>Medi<span className="brand-accent">Smart</span><small>PHARMACY OS</small></span></div>
      <div className="login-heading"><span className="eyebrow">WELCOME BACK</span><h1>Your store, in good health.</h1><p>Sign in to manage your pharmacy operations.</p></div>
      <form onSubmit={(event) => { event.preventDefault(); onSubmit(email, password); }} className="form-stack">
        <Field label="Work email"><input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <div className="form-error">{error}</div>}<button className="primary-button full-button" disabled={busy}>{busy ? "Signing in..." : "Sign in to MediSmart"}<ArrowUpRight size={17} /></button>
      </form><div className="login-footer"><ShieldCheck size={15} />Secure pharmacy workspace</div>
    </div><div className="login-aside"><div className="login-aside-content"><div className="pulse-mark"><Activity size={26} /></div><h2>More clarity.<br />Better care.</h2><p>One place to manage stock, billing and the everyday business of your pharmacy.</p><div className="login-aside-stats"><span><b>FEFO</b><small>batch tracking</small></span><span><b>Real-time</b><small>inventory updates</small></span><span><b>Branch-ready</b><small>data architecture</small></span></div></div><div className="login-aside-foot">MediSmart · Pharmacy operations platform</div></div>
  </div>;
}

function DashboardPage({ data, onNavigate }: { data: Dashboard; onNavigate: (page: Page) => void }) {
  const dateLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long" }).format(new Date()).toUpperCase();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const stats = [
    { label: "Today's sales", value: money(data.todaySalesPaise), sub: `${data.invoicesToday} invoices today`, icon: CircleDollarSign, tone: "blue", trend: "Live" },
    { label: "Estimated gross profit", value: money(data.todayProfitPaise), sub: "Before overheads & expenses", icon: ChartNoAxesCombined, tone: "green", trend: "Estimated" },
    { label: "Available stock", value: data.totalStock.toLocaleString("en-IN"), sub: `${data.totalMedicines} active medicines`, icon: Boxes, tone: "purple", trend: "Units" },
    { label: "Stock at cost", value: money(data.stockValuePaise), sub: "Eligible, active batches", icon: PackagePlus, tone: "amber", trend: "Value" }
  ];
  return <><div className="page-heading"><div><span className="eyebrow">{dateLabel}</span><h1>{greeting}, welcome back <span>✦</span></h1><p>Here’s what’s happening at your store today.</p></div><div className="heading-actions"><button className="secondary-button" onClick={() => onNavigate("Reports")}><ArrowDownToLine size={16} /> Export report</button><button className="primary-button" onClick={() => onNavigate("Point of sale")}><Plus size={17} /> New sale</button></div></div>
    <div className="stat-grid">{stats.map(({ label, value, sub, icon: Icon, tone, trend }) => <div className="stat-card" key={label}><div className={`stat-icon ${tone}`}><Icon size={19} /></div><span className="stat-trend">{trend}</span><span className="stat-label">{label}</span><strong>{value}</strong><small>{sub}</small></div>)}</div>
    <div className="dashboard-grid"><section className="panel sales-panel"><div className="panel-header"><div><h2>Sales overview</h2><p>Daily sales performance · Last 7 days</p></div><button className="select-button">This week <ChevronDown size={14} /></button></div><div className="chart-total"><strong>{money(data.salesByDay.reduce((n, d) => n + d.sales, 0) * 100)}</strong><span className="trend-positive"><ArrowUpRight size={14} /> 7-day gross sales</span></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.salesByDay} margin={{ left: -18, right: 4, top: 6, bottom: 0 }}><defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2785e8" stopOpacity={0.22} /><stop offset="100%" stopColor="#2785e8" stopOpacity={0.01} /></linearGradient></defs><CartesianGrid vertical={false} strokeDasharray="3 5" stroke="var(--line)" /><XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted)" }} /><YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "var(--muted)" }} tickFormatter={(value) => `₹${value}`} /><Tooltip formatter={(value) => money(Number(value) * 100)} contentStyle={{ borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface)" }} /><Area type="monotone" dataKey="sales" stroke="#2785e8" strokeWidth={2.5} fill="url(#salesFill)" /></AreaChart></ResponsiveContainer></div></section>
      <section className="panel alerts-panel"><div className="panel-header"><div><h2>Needs your attention</h2><p>Stock alerts for your store</p></div><span className="alert-count">{data.lowStockCount + data.expiringCount + data.expiredCount}</span></div>
        <div className="alert-summary"><button onClick={() => onNavigate("Stock batches")}><span className="alert-icon danger"><AlertTriangle size={17} /></span><span><b>Expired batches</b><small>Remove from saleable inventory</small></span><strong className="danger-text">{data.expiredCount}</strong></button>
          <button onClick={() => onNavigate("Stock batches")}><span className="alert-icon warning"><Activity size={17} /></span><span><b>Expiring in 90 days</b><small>Review batches and contact supplier</small></span><strong className="warning-text">{data.expiringCount}</strong></button>
          <button onClick={() => onNavigate("Medicines")}><span className="alert-icon info"><Boxes size={17} /></span><span><b>Low stock medicines</b><small>Below configured reorder level</small></span><strong className="info-text">{data.lowStockCount}</strong></button></div><button className="text-link" onClick={() => onNavigate("Stock batches")}>Review stock alerts <ArrowUpRight size={14} /></button>
      </section>
      <section className="panel table-panel"><div className="panel-header"><div><h2>Expiring soon</h2><p>Prioritize batches with closest expiry</p></div><button className="text-link" onClick={() => onNavigate("Stock batches")}>View all <ArrowUpRight size={14} /></button></div>
        <div className="table-scroll"><table><thead><tr><th>MEDICINE / BATCH</th><th>SUPPLIER</th><th>UNITS</th><th>EXPIRY DATE</th><th>STATUS</th></tr></thead><tbody>{data.expiryAlerts.length ? data.expiryAlerts.map((item) => <tr key={item.batch}><td><b>{item.medicine}</b><small>Batch {item.batch}</small></td><td>{item.supplier}</td><td>{item.quantity}</td><td>{new Date(item.expiry).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</td><td><span className="status-pill warning-pill">Expiring</span></td></tr>) : <EmptyRow colSpan={5} text="No batches expiring in the next 90 days." />}</tbody></table></div></section>
      <section className="panel activity-panel"><div className="panel-header"><div><h2>Top-selling medicines</h2><p>By units sold this month</p></div><ChartNoAxesCombined size={17} className="muted-icon" /></div>
        <div className="top-list">{data.topMedicines.length ? data.topMedicines.map((item, index) => <div className="top-item" key={item.name}><span className={`rank rank-${index + 1}`}>{String(index + 1).padStart(2, "0")}</span><span className="top-name">{item.name}<small>{item.quantity} units sold</small></span><div className="mini-bar"><i style={{ width: `${Math.max(14, (item.quantity / (data.topMedicines[0]?.quantity || 1)) * 100)}%` }} /></div></div>) : <div className="empty-note">Sales data will appear here as you bill.</div>}</div><div className="activity-note"><ShieldCheck size={15} />Sales figures reflect completed invoices</div>
      </section>
    </div>
    <div className="bottom-grid"><section className="panel sales-panel"><div className="panel-header"><div><h2>Monthly revenue</h2><p>Completed sales · Last 6 months</p></div><ChartNoAxesCombined size={17} className="muted-icon" /></div><div className="chart-total"><strong>{money(data.salesByMonth.reduce((n, d) => n + d.sales, 0) * 100)}</strong><span className="trend-positive">6-month gross sales</span></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.salesByMonth} margin={{ left: -18, right: 4, top: 6, bottom: 0 }}><defs><linearGradient id="monthlyFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#15a07e" stopOpacity={0.19} /><stop offset="100%" stopColor="#15a07e" stopOpacity={0.01} /></linearGradient></defs><CartesianGrid vertical={false} strokeDasharray="3 5" stroke="var(--line)" /><XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted)" }} /><YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "var(--muted)" }} tickFormatter={(value) => `₹${value}`} /><Tooltip formatter={(value) => money(Number(value) * 100)} contentStyle={{ borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface)" }} /><Area type="monotone" dataKey="sales" stroke="#159979" strokeWidth={2.5} fill="url(#monthlyFill)" /></AreaChart></ResponsiveContainer></div></section>
      <section className="panel table-panel"><div className="panel-header"><div><h2>Recent transactions</h2><p>Latest invoices created for this branch</p></div><button className="text-link" onClick={() => onNavigate("Invoices")}>All invoices <ArrowUpRight size={14} /></button></div><div className="table-scroll"><table><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>PAYMENT</th><th>TOTAL</th></tr></thead><tbody>{data.recentSales.length ? data.recentSales.map((sale) => <tr key={sale.id}><td><b>{sale.invoiceNumber}</b><small>{new Date(sale.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</small></td><td>{sale.customerName ?? "Walk-in"}</td><td>{sale.paymentMethod}</td><td>{money(sale.totalPaise)}</td></tr>) : <EmptyRow colSpan={4} text="Completed sales will appear here." />}</tbody></table></div></section></div>
  </>;
}

function MedicinesPage({ medicines, onAdd, onSearch, onArchive }: { medicines: Medicine[]; onAdd: () => void; onSearch: (q: string) => void; onArchive: (id: string) => void }) {
  return <><div className="page-heading"><div><span className="eyebrow">CATALOGUE</span><h1>Medicines</h1><p>Manage your product catalogue and current stock levels.</p></div><button className="primary-button" onClick={onAdd}><Plus size={17} /> Add medicine</button></div>
    <section className="panel table-panel"><div className="toolbar"><label className="table-search"><Search size={16} /><input placeholder="Search name, generic or barcode..." onChange={(e) => onSearch(e.target.value)} /></label><span className="result-count">{medicines.length} medicines</span></div><div className="table-scroll"><table><thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>BARCODE</th><th>MRP</th><th>STOCK</th><th>STATUS</th><th></th></tr></thead><tbody>{medicines.map((m) => <tr key={m.id}><td><b>{m.name}</b><small>{m.genericName ?? m.manufacturer ?? "—"}</small></td><td>{m.category ?? "—"}</td><td className="mono">{m.barcode ?? "—"}</td><td>{money(m.mrp * 100)}</td><td>{m.stock} <span className="muted-inline">{m.unit}</span></td><td>{m.stock <= m.reorderLevel ? <span className="status-pill danger-pill">Low stock</span> : <span className="status-pill success-pill">In stock</span>}</td><td><button className="small-action" onClick={() => onArchive(m.id)} disabled={m.stock > 0} title={m.stock > 0 ? "Adjust stock before archiving" : "Archive"}><X size={15} /></button></td></tr>)}{!medicines.length && <EmptyRow colSpan={7} text="No medicines yet. Add your first product to get started." />}</tbody></table></div></section></>;
}

function BatchesPage({ batches, onAdd }: { batches: Batch[]; onAdd: () => void }) {
  const [filter, setFilter] = useState("all");
  const visible = batches.filter((b) => filter === "all" || filter === "expired" && new Date(b.expiryDate) < new Date() || filter === "expiring" && new Date(b.expiryDate) >= new Date() && new Date(b.expiryDate) < new Date(Date.now() + 90 * 86_400_000));
  return <><div className="page-heading"><div><span className="eyebrow">INVENTORY</span><h1>Stock batches</h1><p>Batch-level quantities, supplier traceability and expiry tracking.</p></div><button className="primary-button" onClick={onAdd}><PackagePlus size={17} /> Receive stock</button></div>
    <div className="filter-row">{[["all", "All batches"], ["expiring", "Expiring soon"], ["expired", "Expired"]].map(([value, label]) => <button key={value} className={`filter-chip ${filter === value ? "selected" : ""}`} onClick={() => setFilter(value)}>{label}</button>)}</div>
    <section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>MEDICINE / BATCH</th><th>SUPPLIER</th><th>QUANTITY</th><th>UNIT COST</th><th>MRP</th><th>EXPIRY</th><th>STATUS</th></tr></thead><tbody>{visible.map((batch) => {
      const expired = new Date(batch.expiryDate) < new Date(); const expiring = !expired && new Date(batch.expiryDate) < new Date(Date.now() + 90 * 86_400_000);
      return <tr key={batch.id}><td><b>{batch.medicine.name}</b><small>Batch {batch.batchNumber}</small></td><td>{batch.supplier?.name ?? "—"}</td><td>{batch.quantity} {batch.medicine.unit}</td><td>{money(batch.purchaseCostPaise)}</td><td>{money(batch.mrpPaise)}</td><td>{new Date(batch.expiryDate).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</td><td><span className={`status-pill ${batch.status !== "ACTIVE" || expired ? "danger-pill" : expiring ? "warning-pill" : "success-pill"}`}>{batch.status !== "ACTIVE" ? batch.status : expired ? "Expired" : expiring ? "Expiring" : "Available"}</span></td></tr>;
    })}{!visible.length && <EmptyRow colSpan={7} text="No batch records match this filter." />}</tbody></table></div></section></>;
}

function PurchasesPage({ batches, onAdd }: { batches: Batch[]; onAdd: () => void }) {
  const total = batches.filter((b) => b.status === "ACTIVE").reduce((n, b) => n + b.quantity * b.purchaseCostPaise, 0);
  return <><div className="page-heading"><div><span className="eyebrow">PROCUREMENT</span><h1>Purchases</h1><p>Receive supplier stock and record purchase invoices.</p></div><button className="primary-button" onClick={onAdd}><Plus size={17} /> Receive purchase</button></div>
    <div className="stat-grid compact-stats"><StatMini label="Purchase records" value={String(batches.length)} icon={ClipboardList} /><StatMini label="Current stock cost" value={money(total)} icon={CircleDollarSign} /><StatMini label="Active suppliers" value="Manage suppliers" icon={Truck} /></div>
    <div className="callout"><AlertTriangle size={18} /><span><b>Batch-wise receiving</b><small>Every stock receipt stores a supplier, batch number, purchase cost and printed expiry month. Use the same supplier invoice number to avoid duplicate purchases.</small></span></div>
    <BatchesPage batches={batches} onAdd={onAdd} /></>;
}

function SuppliersPage({ suppliers, onAdd }: { suppliers: Supplier[]; onAdd: () => void }) {
  return <><div className="page-heading"><div><span className="eyebrow">PARTNERS</span><h1>Suppliers</h1><p>Keep supplier contacts and linked purchase history in one place.</p></div><button className="primary-button" onClick={onAdd}><Plus size={17} /> Add supplier</button></div>
    <section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>SUPPLIER</th><th>COMPANY</th><th>PHONE</th><th>RECEIVED BATCHES</th><th>PURCHASE RECORDS</th></tr></thead><tbody>{suppliers.map((s) => <tr key={s.id}><td><div className="supplier-name"><span className="supplier-avatar">{s.name.slice(0, 1)}</span><b>{s.name}</b></div></td><td>{s.companyName ?? "—"}</td><td>{s.phone ?? "—"}</td><td>{s._count.batches}</td><td>{s._count.purchases}</td></tr>)}{!suppliers.length && <EmptyRow colSpan={5} text="No suppliers added yet." />}</tbody></table></div></section></>;
}

function PosPage({ user, medicines, search, setSearch, cart, addToCart, remove, onSubmit, busy }: { user: User; medicines: Medicine[]; search: string; setSearch: (q: string) => void; cart: CartLine[]; addToCart: (medicine: Medicine) => void; remove: (id: string) => void; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void; busy: boolean }) {
  const available = medicines.filter((m) => `${m.name} ${m.genericName ?? ""} ${m.barcode ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  const total = cart.reduce((sum, line) => sum + line.medicine.mrp * line.quantity, 0);
  return <><div className="page-heading"><div><span className="eyebrow">CHECKOUT</span><h1>Point of sale</h1><p>Build a sale with eligible stock and automatic batch allocation.</p></div><span className="pos-secure"><ShieldCheck size={15} /> FEFO allocation on checkout</span></div>
    <div className="pos-layout"><section className="panel product-picker"><div className="pos-search"><Search size={17} /><input autoFocus placeholder="Search by name, generic or scan barcode..." value={search} onChange={(e) => setSearch(e.target.value)} /></div><div className="product-list">{available.map((m) => <button className="product-option" key={m.id} onClick={() => addToCart(m)} disabled={m.stock <= 0}><span className="product-symbol"><Pill size={18} /></span><span><b>{m.name}</b><small>{m.genericName ?? m.category ?? "Medicine"} · {m.stock} available</small></span><span className="product-price">{money(m.mrp * 100)}<Plus size={15} /></span></button>)}{!available.length && <div className="empty-note">No matching medicines found.</div>}</div></section>
      <section className="panel cart-panel"><div className="cart-heading"><div><h2>Current sale</h2><p>{cart.reduce((n, line) => n + line.quantity, 0)} items</p></div><span className="cart-icon"><ShoppingCart size={18} /></span></div>
        <form onSubmit={onSubmit}><div className="cart-lines">{cart.length ? cart.map(({ medicine, quantity }) => <div className="cart-line" key={medicine.id}><div><b>{medicine.name}</b><small>{quantity} × {money(medicine.mrp * 100)}</small></div><div className="cart-line-end"><strong>{money(medicine.mrp * quantity * 100)}</strong><button type="button" className="small-action" onClick={() => remove(medicine.id)}><X size={14} /></button></div></div>) : <div className="cart-empty"><ShoppingCart size={23} /><span>Add medicines to start a sale</span></div>}</div>
          <div className="cart-fields"><Field label="Customer name"><input name="customerName" placeholder="Walk-in customer" /></Field><Field label="Phone"><input name="customerPhone" inputMode="tel" placeholder="Optional" /></Field><Field label="Payment method"><select name="paymentMethod"><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option><option value="OTHER">Other</option></select></Field><Field label="Amount paid (₹)"><input name="paid" type="number" min="0" step="0.01" defaultValue={total.toFixed(2)} /></Field><Field label="Prescription reference"><input name="prescriptionReference" placeholder="Required for prescription items" /></Field>{["OWNER", "PHARMACIST"].includes(user.role) && <label className="verify-check"><input name="prescriptionVerified" type="checkbox" /> Prescription reviewed by pharmacist</label>}</div>
          <div className="cart-total"><span>Total payable</span><strong>{money(total * 100)}</strong></div><button className="primary-button full-button" disabled={!cart.length || busy}><CreditCard size={17} />{busy ? "Processing..." : "Complete sale"}</button><small className="checkout-note">Prescription medicines require a verified pharmacist. Manual batch choice is not available in this checkout.</small>
        </form></section></div></>;
}

function InvoicesPage({ sales }: { sales: Record<string, unknown>[] }) {
  return <><div className="page-heading"><div><span className="eyebrow">TRANSACTIONS</span><h1>Invoices</h1><p>Latest completed sales and payment status.</p></div><span className="record-count">{sales.length} recent invoices</span></div>
    <section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>DATE</th><th>PAYMENT</th><th>TOTAL</th><th>STATUS</th></tr></thead><tbody>{sales.map((sale) => <tr key={String(sale.id)}><td><b>{String(sale.invoiceNumber)}</b></td><td>{String(sale.customerName || "Walk-in customer")}</td><td>{new Date(String(sale.createdAt)).toLocaleString("en-IN")}</td><td>{String(sale.paymentMethod)}</td><td>{money(Number(sale.totalPaise))}</td><td><span className={`status-pill ${Number(sale.paidPaise) >= Number(sale.totalPaise) ? "success-pill" : "warning-pill"}`}>{Number(sale.paidPaise) >= Number(sale.totalPaise) ? "Paid" : "Partial"}</span></td></tr>)}{!sales.length && <EmptyRow colSpan={6} text="No invoices yet. Completed sales will appear here." />}</tbody></table></div></section>
  </>;
}

function ReportsPage({ data, sales }: { data: Dashboard; sales: Record<string, unknown>[] }) {
  const csv = () => {
    const rows = [["Invoice", "Date", "Customer", "Gross total INR", "Paid INR", "Payment method"], ...sales.map((s) => [s.invoiceNumber, s.createdAt, s.customerName || "Walk-in", (Number(s.totalPaise) / 100).toFixed(2), (Number(s.paidPaise) / 100).toFixed(2), s.paymentMethod])];
    const blob = new Blob([rows.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "medismart-sales.csv"; anchor.click(); URL.revokeObjectURL(url);
  };
  return <><div className="page-heading"><div><span className="eyebrow">BUSINESS INTELLIGENCE</span><h1>Reports & analytics</h1><p>Sales, stock health and estimated profit from live records.</p></div><button className="secondary-button" onClick={csv}><ArrowDownToLine size={16} /> Export sales CSV</button></div>
    <div className="stat-grid compact-stats"><StatMini label="Gross sales today" value={money(data.todaySalesPaise)} icon={CircleDollarSign} /><StatMini label="Estimated gross profit" value={money(data.todayProfitPaise)} icon={ChartNoAxesCombined} /><StatMini label="Stock at purchase cost" value={money(data.stockValuePaise)} icon={Boxes} /></div>
    <section className="panel table-panel"><div className="panel-header"><div><h2>Recent sales</h2><p>Revenue is not profit. Profit estimate excludes operating expenses.</p></div></div><div className="table-scroll"><table><thead><tr><th>INVOICE</th><th>DATE</th><th>GROSS SALES</th><th>DISCOUNT</th><th>TAX INCLUDED</th><th>EST. GROSS PROFIT</th></tr></thead><tbody>{sales.map((s) => <tr key={String(s.id)}><td><b>{String(s.invoiceNumber)}</b></td><td>{new Date(String(s.createdAt)).toLocaleDateString("en-IN")}</td><td>{money(Number(s.totalPaise))}</td><td>{money(Number(s.discountPaise))}</td><td>{money(Number(s.taxPaise))}</td><td>{money(Math.max(0, Number(s.subtotalPaise) - Number(s.discountPaise) - Number(s.items instanceof Array ? s.items.reduce((n: number, item: { quantity: number; unitCostPaise: number }) => n + item.quantity * item.unitCostPaise, 0) : 0)))}</td></tr>)}{!sales.length && <EmptyRow colSpan={6} text="Create sales to populate analytics." />}</tbody></table></div></section>
  </>;
}

function StatMini({ label, value, icon: Icon }: { label: string; value: string; icon: typeof Boxes }) {
  return <div className="mini-stat"><span className="mini-stat-icon"><Icon size={17} /></span><span>{label}</span><b>{value}</b></div>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="field"><span>{label}</span>{children}</label>; }
function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="modal"><div className="modal-head"><div><span className="eyebrow">MEDISMART</span><h2>{title}</h2></div><button className="icon-button" onClick={onClose}><X size={19} /></button></div>{children}</div></div>;
}
function MedicineForm({ onSubmit }: { onSubmit: (event: React.FormEvent<HTMLFormElement>) => void }) {
  return <form className="form-stack modal-form" onSubmit={onSubmit}><div className="form-grid"><Field label="Medicine name *"><input name="name" required placeholder="e.g. Paracetamol 500 mg" /></Field><Field label="Generic name"><input name="genericName" placeholder="Generic ingredient" /></Field><Field label="Brand"><input name="brand" /></Field><Field label="Composition"><input name="composition" /></Field><Field label="Category"><input name="category" placeholder="e.g. Analgesic" /></Field><Field label="Manufacturer"><input name="manufacturer" /></Field><Field label="Medicine type"><input name="medicineType" placeholder="Tablet, syrup..." /></Field><Field label="Strength"><input name="strength" placeholder="e.g. 500 mg" /></Field><Field label="Unit"><select name="unit"><option value="strip">Strip</option><option value="pack">Pack</option><option value="bottle">Bottle</option><option value="piece">Piece</option><option value="box">Box</option></select></Field><Field label="Pack size"><input name="packSize" /></Field><Field label="Barcode"><input name="barcode" /></Field><Field label="HSN code"><input name="hsnCode" /></Field><Field label="MRP (₹) *"><input name="mrp" type="number" min="0" step="0.01" required /></Field><Field label="GST rate (%)"><input name="gstRate" type="number" min="0" max="100" step="0.1" defaultValue="5" /></Field><Field label="Reorder level"><input name="reorderLevel" type="number" min="0" defaultValue="10" /></Field><Field label="Minimum stock"><input name="minStock" type="number" min="0" defaultValue="0" /></Field><Field label="Maximum stock"><input name="maxStock" type="number" min="0" defaultValue="0" /></Field><Field label="Prescription category"><select name="prescription"><option>OTC</option><option>Schedule H</option><option>Schedule H1</option><option>Schedule X</option></select></Field><Field label="Storage instructions"><input name="storage" /></Field><Field label="Description"><input name="description" /></Field></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => (document.querySelector(".modal-backdrop .icon-button") as HTMLButtonElement | null)?.click()}>Cancel</button><button className="primary-button"><Plus size={16} /> Save medicine</button></div></form>;
}
function StockForm({ medicines, suppliers, onSubmit }: { medicines: Medicine[]; suppliers: Supplier[]; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void }) {
  return <form className="form-stack modal-form" onSubmit={onSubmit}><div className="form-grid"><Field label="Medicine *"><select name="medicineId" required>{medicines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field><Field label="Supplier"><select name="supplierId"><option value="">Select supplier</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field><Field label="Batch number *"><input name="batchNumber" required /></Field><Field label="Manufacturing date"><input name="manufactureDate" type="date" /></Field><Field label="Printed expiry month *"><input name="expiryMonth" type="month" required /></Field><Field label="Quantity *"><input name="quantity" type="number" min="1" required /></Field><Field label="Free quantity"><input name="freeQuantity" type="number" min="0" defaultValue="0" /></Field><Field label="Purchase cost / unit (₹) *"><input name="purchaseCost" type="number" min="0" step="0.01" required /></Field><Field label="Batch MRP / unit (₹) *"><input name="mrp" type="number" min="0" step="0.01" required /></Field><Field label="Supplier invoice no."><input name="invoiceNumber" /></Field></div><p className="form-hint">The printed expiry month remains valid through its final calendar day. Free units are included in saleable inventory.</p><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => (document.querySelector(".modal-backdrop .icon-button") as HTMLButtonElement | null)?.click()}>Cancel</button><button className="primary-button"><PackagePlus size={16} /> Receive stock</button></div></form>;
}
function SupplierForm({ onSubmit }: { onSubmit: (event: React.FormEvent<HTMLFormElement>) => void }) {
  return <form className="form-stack modal-form" onSubmit={onSubmit}><div className="form-grid"><Field label="Supplier name *"><input name="name" required /></Field><Field label="Company"><input name="companyName" /></Field><Field label="Phone"><input name="phone" /></Field><Field label="Email"><input name="email" type="email" /></Field><Field label="GSTIN"><input name="gstin" /></Field><Field label="Payment terms"><input name="paymentTerms" placeholder="e.g. 30 days" /></Field></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => (document.querySelector(".modal-backdrop .icon-button") as HTMLButtonElement | null)?.click()}>Cancel</button><button className="primary-button"><Plus size={16} /> Save supplier</button></div></form>;
}
function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) { return <tr><td colSpan={colSpan}><div className="empty-row"><span className="empty-icon"><FileText size={18} /></span>{text}</div></td></tr>; }
