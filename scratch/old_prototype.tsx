import React, { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Car, Bike, Banknote, Wrench, UserRound, Wallet, AlertTriangle, Gauge, FileBarChart2, Plus, Search, Receipt, ShieldCheck } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";

const initialVehicles = [
  { id: "V001", type: "Car", make: "Toyota", model: "Vitz", reg: "ABC123GP", odo: 84210, nextServiceAt: 90000, status: "Assigned", driverId: "D001", dailyTarget: 350, insuranceDue: "2026-05-05", licenseDue: "2026-07-10" },
  { id: "V002", type: "Bike", make: "Honda", model: "CB125F", reg: "BIKE01GP", odo: 18220, nextServiceAt: 20000, status: "Assigned", driverId: "D002", dailyTarget: 180, insuranceDue: "2026-06-01", licenseDue: "2026-08-12" },
  { id: "V003", type: "Car", make: "Suzuki", model: "Swift", reg: "XYZ987GP", odo: 120550, nextServiceAt: 125000, status: "Workshop", driverId: null, dailyTarget: 320, insuranceDue: "2026-04-28", licenseDue: "2026-05-20" },
];

const initialDrivers = [
  { id: "D001", name: "Sipho Dlamini", phone: "072 111 2222", status: "Active", assignedVehicleId: "V001", depositBalance: 2500, loanBalance: 1200, joinDate: "2025-11-03", rating: "Good" },
  { id: "D002", name: "Anele Mokoena", phone: "073 333 4444", status: "Active", assignedVehicleId: "V002", depositBalance: 1500, loanBalance: 0, joinDate: "2026-01-14", rating: "Good" },
  { id: "D003", name: "Lerato Nkosi", phone: "071 555 6666", status: "Pending", assignedVehicleId: null, depositBalance: 0, loanBalance: 500, joinDate: "2026-03-01", rating: "Watch" },
];

const initialTransactions = [
  { id: "T001", date: "2026-04-14", type: "Income", category: "Rental Payment", amount: 2450, method: "Cash", vehicleId: "V001", driverId: "D001", note: "Week payment" },
  { id: "T002", date: "2026-04-14", type: "Expense", category: "Fuel Support", amount: 300, method: "EFT", vehicleId: "V002", driverId: "D002", note: "Advance fuel help" },
  { id: "T003", date: "2026-04-15", type: "Expense", category: "Repair", amount: 4800, method: "Card", vehicleId: "V003", driverId: null, note: "Clutch replacement" },
  { id: "T004", date: "2026-04-16", type: "Income", category: "Loan Repayment", amount: 250, method: "Cash", vehicleId: null, driverId: "D001", note: "Partial driver loan repayment" },
  { id: "T005", date: "2026-04-16", type: "Expense", category: "Parts", amount: 1250, method: "Card", vehicleId: "V003", driverId: null, note: "Brake pads + oil filter" },
  { id: "T006", date: "2026-04-17", type: "Income", category: "Rental Payment", amount: 1260, method: "Cash", vehicleId: "V002", driverId: "D002", note: "Week payment" },
];

const initialMaintenance = [
  { id: "M001", vehicleId: "V003", date: "2026-04-15", type: "Repair", cost: 4800, provider: "AutoFix Garage", odo: 120400, nextServiceAt: 125000, status: "In Progress", notes: "Clutch issue and full inspection" },
  { id: "M002", vehicleId: "V001", date: "2026-03-28", type: "Service", cost: 1850, provider: "Quick Service", odo: 81000, nextServiceAt: 90000, status: "Completed", notes: "Oil, filters, general service" },
  { id: "M003", vehicleId: "V002", date: "2026-03-18", type: "Service", cost: 700, provider: "MotoCare", odo: 16000, nextServiceAt: 20000, status: "Completed", notes: "Chain, oil, brake check" },
];

const initialLoans = [
  { id: "L001", driverId: "D001", issueDate: "2026-02-12", amount: 1500, repaid: 300, balance: 1200, status: "Open", reason: "Emergency family support" },
  { id: "L002", driverId: "D003", issueDate: "2026-03-11", amount: 500, repaid: 0, balance: 500, status: "Open", reason: "Starter fuel and documents" },
];

const initialParts = [
  { id: "P001", date: "2026-04-16", vehicleId: "V003", partName: "Brake Pads", supplier: "Goldwagen", qty: 1, unitCost: 650, totalCost: 650 },
  { id: "P002", date: "2026-04-16", vehicleId: "V003", partName: "Oil Filter", supplier: "Goldwagen", qty: 1, unitCost: 200, totalCost: 200 },
  { id: "P003", date: "2026-04-16", vehicleId: "V003", partName: "Gearbox Oil", supplier: "AutoZone", qty: 2, unitCost: 200, totalCost: 400 },
];

const money = (n) => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR", maximumFractionDigits: 0 }).format(n || 0);

function MetricCard({ title, value, subtitle, icon: Icon }) {
  return (
    <Card className="rounded-2xl shadow-sm">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-slate-500">{title}</p>
            <h3 className="text-2xl font-semibold mt-1">{value}</h3>
            <p className="text-xs text-slate-500 mt-2">{subtitle}</p>
          </div>
          <div className="p-3 rounded-2xl bg-slate-100">
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function SectionHeader({ title, description, action }) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between mb-4">
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="text-sm text-slate-500">{description}</p>
      </div>
      {action}
    </div>
  );
}

export default function FleetBookkeepingApp() {
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [drivers] = useState(initialDrivers);
  const [transactions, setTransactions] = useState(initialTransactions);
  const [maintenance] = useState(initialMaintenance);
  const [loans] = useState(initialLoans);
  const [parts] = useState(initialParts);
  const [search, setSearch] = useState("");
  const [newTx, setNewTx] = useState({
    date: "2026-04-19",
    type: "Income",
    category: "Rental Payment",
    amount: "",
    method: "Cash",
    vehicleId: "",
    driverId: "",
    note: "",
  });

  const incomeTotal = useMemo(() => transactions.filter(t => t.type === "Income").reduce((a, b) => a + b.amount, 0), [transactions]);
  const expenseTotal = useMemo(() => transactions.filter(t => t.type === "Expense").reduce((a, b) => a + b.amount, 0), [transactions]);
  const netCashflow = incomeTotal - expenseTotal;
  const maintenanceCost = useMemo(() => maintenance.reduce((a, b) => a + b.cost, 0), [maintenance]);
  const openLoanBalance = useMemo(() => loans.reduce((a, b) => a + b.balance, 0), [loans]);
  const activeAssignments = useMemo(() => vehicles.filter(v => v.driverId).length, [vehicles]);
  const dueSoon = useMemo(() => vehicles.filter(v => v.nextServiceAt - v.odo <= 3000), [vehicles]);
  const unassignedVehicles = useMemo(() => vehicles.filter(v => !v.driverId).length, [vehicles]);

  const vehicleMap = useMemo(() => Object.fromEntries(vehicles.map(v => [v.id, v])), [vehicles]);
  const driverMap = useMemo(() => Object.fromEntries(drivers.map(d => [d.id, d])), [drivers]);

  const filteredVehicles = useMemo(() => vehicles.filter(v => {
    const hay = `${v.id} ${v.make} ${v.model} ${v.reg} ${v.type}`.toLowerCase();
    return hay.includes(search.toLowerCase());
  }), [vehicles, search]);

  const cashflowByCategory = useMemo(() => {
    const cats = {};
    transactions.forEach(t => {
      cats[t.category] = (cats[t.category] || 0) + (t.type === "Income" ? t.amount : -t.amount);
    });
    return Object.entries(cats).map(([name, value]) => ({ name, value }));
  }, [transactions]);

  const expenseBreakdown = useMemo(() => {
    const cats = {};
    transactions.filter(t => t.type === "Expense").forEach(t => {
      cats[t.category] = (cats[t.category] || 0) + t.amount;
    });
    return Object.entries(cats).map(([name, value]) => ({ name, value }));
  }, [transactions]);

  const vehicleProfitability = useMemo(() => {
    return vehicles.map(v => {
      const income = transactions.filter(t => t.vehicleId === v.id && t.type === "Income").reduce((a, b) => a + b.amount, 0);
      const expenses = transactions.filter(t => t.vehicleId === v.id && t.type === "Expense").reduce((a, b) => a + b.amount, 0);
      return { name: `${v.make} ${v.model}`, income, expenses, net: income - expenses };
    });
  }, [vehicles, transactions]);

  const addTransaction = () => {
    if (!newTx.amount) return;
    const tx = {
      id: `T${String(transactions.length + 1).padStart(3, "0")}`,
      ...newTx,
      amount: Number(newTx.amount),
      vehicleId: newTx.vehicleId || null,
      driverId: newTx.driverId || null,
    };
    setTransactions([tx, ...transactions]);
    setNewTx({
      date: "2026-04-19",
      type: "Income",
      category: "Rental Payment",
      amount: "",
      method: "Cash",
      vehicleId: "",
      driverId: "",
      note: "",
    });
  };

  const assignVehicle = (vehicleId, driverId) => {
    setVehicles(prev => prev.map(v => v.id === vehicleId ? { ...v, driverId: driverId || null, status: driverId ? "Assigned" : "Available" } : v));
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-white shadow-sm">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-3xl font-bold tracking-tight">Fleet Books</h1>
                <p className="text-slate-500">Bookkeeping, fleet control, drivers, maintenance, and business analytics.</p>
              </div>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search vehicles..." className="pl-9 w-72 bg-white" />
            </div>
            <Dialog>
              <DialogTrigger asChild>
                <Button className="rounded-2xl gap-2"><Plus className="h-4 w-4" /> Add transaction</Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-2xl rounded-2xl">
                <DialogHeader>
                  <DialogTitle>Add income or expense</DialogTitle>
                </DialogHeader>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Input type="date" value={newTx.date} onChange={(e) => setNewTx({ ...newTx, date: e.target.value })} />
                  <Select value={newTx.type} onValueChange={(value) => setNewTx({ ...newTx, type: value, category: value === "Income" ? "Rental Payment" : "Repair" })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Income">Income</SelectItem>
                      <SelectItem value="Expense">Expense</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input placeholder="Category" value={newTx.category} onChange={(e) => setNewTx({ ...newTx, category: e.target.value })} />
                  <Input placeholder="Amount" type="number" value={newTx.amount} onChange={(e) => setNewTx({ ...newTx, amount: e.target.value })} />
                  <Select value={newTx.method} onValueChange={(value) => setNewTx({ ...newTx, method: value })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Cash">Cash</SelectItem>
                      <SelectItem value="EFT">EFT</SelectItem>
                      <SelectItem value="Card">Card</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={newTx.vehicleId || "none"} onValueChange={(value) => setNewTx({ ...newTx, vehicleId: value === "none" ? "" : value })}>
                    <SelectTrigger><SelectValue placeholder="Vehicle (optional)" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No vehicle</SelectItem>
                      {vehicles.map(v => <SelectItem key={v.id} value={v.id}>{v.id} · {v.make} {v.model}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={newTx.driverId || "none"} onValueChange={(value) => setNewTx({ ...newTx, driverId: value === "none" ? "" : value })}>
                    <SelectTrigger><SelectValue placeholder="Driver (optional)" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No driver</SelectItem>
                      {drivers.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <div className="md:col-span-2">
                    <Textarea placeholder="Notes" value={newTx.note} onChange={(e) => setNewTx({ ...newTx, note: e.target.value })} />
                  </div>
                  <div className="md:col-span-2 flex justify-end">
                    <Button onClick={addTransaction} className="rounded-2xl">Save transaction</Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <MetricCard title="Money In" value={money(incomeTotal)} subtitle="All recorded income" icon={Banknote} />
          <MetricCard title="Money Out" value={money(expenseTotal)} subtitle="All recorded expenses" icon={Wallet} />
          <MetricCard title="Net Cashflow" value={money(netCashflow)} subtitle="Income minus expenses" icon={Receipt} />
          <MetricCard title="Maintenance Cost" value={money(maintenanceCost)} subtitle="Total workshop/service spend" icon={Wrench} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <MetricCard title="Open Driver Loans" value={money(openLoanBalance)} subtitle="Outstanding balances" icon={UserRound} />
          <MetricCard title="Assigned Vehicles" value={String(activeAssignments)} subtitle={`${unassignedVehicles} not assigned`} icon={Car} />
          <MetricCard title="Service Alerts" value={String(dueSoon.length)} subtitle="Within 3,000 km of service" icon={AlertTriangle} />
          <MetricCard title="Fleet Size" value={String(vehicles.length)} subtitle="Cars and bikes combined" icon={Gauge} />
        </div>

        <Tabs defaultValue="dashboard" className="space-y-6">
          <TabsList className="flex flex-wrap h-auto rounded-2xl bg-white p-1 shadow-sm">
            <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
            <TabsTrigger value="vehicles">Vehicles</TabsTrigger>
            <TabsTrigger value="drivers">Drivers</TabsTrigger>
            <TabsTrigger value="money">Money</TabsTrigger>
            <TabsTrigger value="maintenance">Maintenance</TabsTrigger>
            <TabsTrigger value="loans">Loans</TabsTrigger>
            <TabsTrigger value="parts">Parts</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard" className="space-y-6">
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
              <Card className="xl:col-span-2 rounded-2xl shadow-sm">
                <CardHeader>
                  <CardTitle>Cashflow by category</CardTitle>
                </CardHeader>
                <CardContent className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={cashflowByCategory}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <Card className="rounded-2xl shadow-sm">
                <CardHeader>
                  <CardTitle>Expense split</CardTitle>
                </CardHeader>
                <CardContent className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={expenseBreakdown} dataKey="value" nameKey="name" outerRadius={90} label>
                        {expenseBreakdown.map((_, i) => <Cell key={i} />)}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="rounded-2xl shadow-sm">
                <CardHeader>
                  <CardTitle>Upcoming attention</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {vehicles.map((v) => {
                    const remaining = Math.max(0, v.nextServiceAt - v.odo);
                    const progress = Math.min(100, Math.round((v.odo / v.nextServiceAt) * 100));
                    return (
                      <div key={v.id} className="p-4 rounded-2xl border bg-white">
                        <div className="flex items-center justify-between mb-2">
                          <div>
                            <p className="font-medium">{v.make} {v.model} <span className="text-slate-400">({v.reg})</span></p>
                            <p className="text-sm text-slate-500">{remaining.toLocaleString()} km to next service</p>
                          </div>
                          <Badge variant={remaining <= 3000 ? "destructive" : "secondary"}>{remaining <= 3000 ? "Due Soon" : "Healthy"}</Badge>
                        </div>
                        <Progress value={progress} className="h-2" />
                        <div className="flex gap-6 mt-3 text-sm text-slate-500">
                          <span>Odo: {v.odo.toLocaleString()} km</span>
                          <span>Next service: {v.nextServiceAt.toLocaleString()} km</span>
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>

              <Card className="rounded-2xl shadow-sm">
                <CardHeader>
                  <CardTitle>Business controls to include</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    {[
                      "Driver deposits and balances",
                      "Accident / damage log",
                      "License & insurance renewal alerts",
                      "Penalty and fine tracking",
                      "Per-vehicle profitability",
                      "Missed payment alerts",
                      "Document storage for contracts",
                      "Driver performance notes",
                      "Workshop history per vehicle",
                      "Cash vs EFT reporting",
                    ].map((item) => (
                      <div key={item} className="p-3 rounded-2xl border bg-slate-50">{item}</div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="vehicles" className="space-y-6">
            <SectionHeader title="Fleet register" description="Track status, mileage, service intervals, and assignment." />
            <Card className="rounded-2xl shadow-sm">
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Vehicle</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Driver</TableHead>
                      <TableHead>Odometer</TableHead>
                      <TableHead>Next Service</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Daily Target</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredVehicles.map((v) => (
                      <TableRow key={v.id}>
                        <TableCell>
                          <div className="font-medium">{v.make} {v.model}</div>
                          <div className="text-xs text-slate-500">{v.reg} · {v.id}</div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">{v.type === "Car" ? <Car className="h-4 w-4" /> : <Bike className="h-4 w-4" />}{v.type}</div>
                        </TableCell>
                        <TableCell>
                          <Select value={v.driverId || "none"} onValueChange={(value) => assignVehicle(v.id, value === "none" ? "" : value)}>
                            <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">Unassigned</SelectItem>
                              {drivers.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>{v.odo.toLocaleString()} km</TableCell>
                        <TableCell>{v.nextServiceAt.toLocaleString()} km</TableCell>
                        <TableCell><Badge variant={v.status === "Workshop" ? "destructive" : "secondary"}>{v.status}</Badge></TableCell>
                        <TableCell>{money(v.dailyTarget)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="drivers" className="space-y-6">
            <SectionHeader title="Driver accounts" description="Assignments, balances, deposits, loans, and risk flags." />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {drivers.map((d) => (
                <Card key={d.id} className="rounded-2xl shadow-sm">
                  <CardContent className="p-5 space-y-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="font-semibold text-lg">{d.name}</h3>
                        <p className="text-sm text-slate-500">{d.phone}</p>
                      </div>
                      <Badge>{d.status}</Badge>
                    </div>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between"><span>Assigned vehicle</span><span className="font-medium">{d.assignedVehicleId ? `${vehicleMap[d.assignedVehicleId]?.make} ${vehicleMap[d.assignedVehicleId]?.model}` : "None"}</span></div>
                      <div className="flex justify-between"><span>Deposit balance</span><span className="font-medium">{money(d.depositBalance)}</span></div>
                      <div className="flex justify-between"><span>Loan balance</span><span className="font-medium">{money(d.loanBalance)}</span></div>
                      <div className="flex justify-between"><span>Join date</span><span className="font-medium">{d.joinDate}</span></div>
                      <div className="flex justify-between"><span>Risk / rating</span><span className="font-medium">{d.rating}</span></div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="money" className="space-y-6">
            <SectionHeader title="Cashbook" description="Every income and expense, linked to vehicles and drivers when needed." />
            <Card className="rounded-2xl shadow-sm">
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Vehicle</TableHead>
                      <TableHead>Driver</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Note</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {transactions.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell>{t.date}</TableCell>
                        <TableCell><Badge variant={t.type === "Income" ? "default" : "secondary"}>{t.type}</Badge></TableCell>
                        <TableCell>{t.category}</TableCell>
                        <TableCell>{money(t.amount)}</TableCell>
                        <TableCell>{t.vehicleId ? `${vehicleMap[t.vehicleId]?.make} ${vehicleMap[t.vehicleId]?.model}` : "—"}</TableCell>
                        <TableCell>{t.driverId ? driverMap[t.driverId]?.name : "—"}</TableCell>
                        <TableCell>{t.method}</TableCell>
                        <TableCell className="max-w-56 truncate">{t.note}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="maintenance" className="space-y-6">
            <SectionHeader title="Maintenance log" description="Services, repairs, provider history, and cost control." />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {maintenance.map((m) => (
                <Card key={m.id} className="rounded-2xl shadow-sm">
                  <CardContent className="p-5 space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="font-semibold">{vehicleMap[m.vehicleId]?.make} {vehicleMap[m.vehicleId]?.model}</h3>
                        <p className="text-sm text-slate-500">{m.type} · {m.provider}</p>
                      </div>
                      <Badge variant={m.status === "Completed" ? "secondary" : "destructive"}>{m.status}</Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div className="p-3 rounded-xl bg-slate-50">Date<br /><span className="font-medium">{m.date}</span></div>
                      <div className="p-3 rounded-xl bg-slate-50">Cost<br /><span className="font-medium">{money(m.cost)}</span></div>
                      <div className="p-3 rounded-xl bg-slate-50">Odometer<br /><span className="font-medium">{m.odo.toLocaleString()} km</span></div>
                      <div className="p-3 rounded-xl bg-slate-50">Next Service<br /><span className="font-medium">{m.nextServiceAt.toLocaleString()} km</span></div>
                    </div>
                    <p className="text-sm text-slate-600">{m.notes}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="loans" className="space-y-6">
            <SectionHeader title="Driver loans" description="Track advances, repayments, balances, and reasons." />
            <Card className="rounded-2xl shadow-sm">
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Driver</TableHead>
                      <TableHead>Issue Date</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Repaid</TableHead>
                      <TableHead>Balance</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loans.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell>{driverMap[l.driverId]?.name}</TableCell>
                        <TableCell>{l.issueDate}</TableCell>
                        <TableCell>{money(l.amount)}</TableCell>
                        <TableCell>{money(l.repaid)}</TableCell>
                        <TableCell>{money(l.balance)}</TableCell>
                        <TableCell><Badge>{l.status}</Badge></TableCell>
                        <TableCell>{l.reason}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="parts" className="space-y-6">
            <SectionHeader title="Parts inventory / purchases" description="Track parts bought, suppliers, quantities, and cost per vehicle." />
            <Card className="rounded-2xl shadow-sm">
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Vehicle</TableHead>
                      <TableHead>Part</TableHead>
                      <TableHead>Supplier</TableHead>
                      <TableHead>Qty</TableHead>
                      <TableHead>Unit Cost</TableHead>
                      <TableHead>Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parts.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>{p.date}</TableCell>
                        <TableCell>{vehicleMap[p.vehicleId]?.make} {vehicleMap[p.vehicleId]?.model}</TableCell>
                        <TableCell>{p.partName}</TableCell>
                        <TableCell>{p.supplier}</TableCell>
                        <TableCell>{p.qty}</TableCell>
                        <TableCell>{money(p.unitCost)}</TableCell>
                        <TableCell>{money(p.totalCost)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="analytics" className="space-y-6">
            <SectionHeader title="Analytics" description="See which vehicles make money, what expenses are rising, and where risk is building." />
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <Card className="rounded-2xl shadow-sm">
                <CardHeader>
                  <CardTitle>Vehicle profitability</CardTitle>
                </CardHeader>
                <CardContent className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={vehicleProfitability}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="net" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <Card className="rounded-2xl shadow-sm">
                <CardHeader>
                  <CardTitle>Recommended modules for production</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3 text-sm">
                    {[
                      "Recurring payment schedules by driver (daily / weekly)",
                      "Automatic arrears calculation and reminders",
                      "Contract start / end dates and scanned agreements",
                      "Traffic fine, accident, and damage claim register",
                      "Vehicle downtime tracking and lost-income estimate",
                      "Owner drawings / personal expenses separation",
                      "Tax / VAT-friendly reports and monthly statements",
                      "Role-based access for admin, manager, workshop clerk",
                      "Backup, audit trail, and change history",
                      "Export to Excel / PDF and WhatsApp statement sharing",
                    ].map((item) => (
                      <div key={item} className="p-3 border rounded-2xl bg-slate-50">{item}</div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
