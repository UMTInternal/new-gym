import PropTypes from "prop-types";
import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Box,
  Button,
  Card,
  CardHeader,
  Grid,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import EntityTable from "../../components/EntityTable";
import EmptyState from "../../components/EmptyState";
import FormDialog from "../../components/FormDialog";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import useApiData from "../../hooks/useApiData";
import { api, can, errorMessage } from "../../utils/api";
import { PAYMENT_METHODS, fDay, fMoney } from "../memberships/membershipUtils";

export default function PurchasesTab({ products, suppliers, onReloadSuppliers, onChanged }) {
  const { enqueueSnackbar } = useSnackbar();
  const canManage = can("inventory.manage") || can("products.manage");
  const { data: purchases, loading, reload } = useApiData("/api/inventory/purchases");

  const [supDialog, setSupDialog] = useState({ open: false, sup: null });
  const [supForm, setSupForm] = useState({ name: "", contactPerson: "", phone: "", email: "", gstNumber: "", address: "" });
  const [poDialog, setPoDialog] = useState(false);
  const [poForm, setPoForm] = useState({ supplier: "", vendorInvoiceNo: "", paidAmount: "", paymentMethod: "bank_transfer", items: [{ product: "", quantity: 1, unitCost: "", batchNo: "", expiryDate: "" }] });
  const [payPo, setPayPo] = useState(null);
  const [payAmount, setPayAmount] = useState("");

  const openSup = (sup = null) => {
    setSupForm(
      sup
        ? { name: sup.name || "", contactPerson: sup.contactPerson || "", phone: sup.phone || "", email: sup.email || "", gstNumber: sup.gstNumber || "", address: sup.address || "" }
        : { name: "", contactPerson: "", phone: "", email: "", gstNumber: "", address: "" }
    );
    setSupDialog({ open: true, sup });
  };

  const saveSup = async () => {
    if (!supForm.name.trim()) throw new Error("Enter supplier name.");
    if (supDialog.sup?._id) {
      await Axios.patch(api(`/api/inventory/suppliers/${supDialog.sup._id}`), supForm);
      enqueueSnackbar("Supplier updated", { variant: "success" });
    } else {
      await Axios.post(api("/api/inventory/suppliers"), supForm);
      enqueueSnackbar("Supplier added", { variant: "success" });
    }
    setSupDialog({ open: false, sup: null });
    onReloadSuppliers();
  };

  const deleteSup = async (id) => {
    try {
      await Axios.delete(api(`/api/inventory/suppliers/${id}`));
      enqueueSnackbar("Supplier removed", { variant: "success" });
      onReloadSuppliers();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const savePo = async () => {
    if (!poForm.supplier) throw new Error("Choose a supplier.");
    const items = poForm.items
      .filter((i) => i.product && Number(i.quantity) > 0)
      .map((i) => ({
        product: i.product,
        quantity: Number(i.quantity),
        unitCost: Number(i.unitCost) || 0,
        batchNo: i.batchNo || undefined,
        expiryDate: i.expiryDate || undefined,
      }));
    if (!items.length) throw new Error("Add at least one item.");
    await Axios.post(api("/api/inventory/purchases"), {
      supplier: poForm.supplier,
      vendorInvoiceNo: poForm.vendorInvoiceNo,
      paymentMethod: poForm.paymentMethod,
      paidAmount: poForm.paidAmount === "" ? undefined : Number(poForm.paidAmount),
      items,
    });
    setPoDialog(false);
    enqueueSnackbar("Purchase received & stock updated", { variant: "success" });
    reload();
    onChanged();
  };

  const submitPayPo = async () => {
    await Axios.post(api(`/api/inventory/purchases/${payPo._id}/pay`), { amount: Number(payAmount) });
    setPayPo(null);
    enqueueSnackbar("Vendor payment recorded as expense", { variant: "success" });
    reload();
  };

  const poColumns = [
    { id: "purchaseNo", label: "PO No.", render: (p) => <b>{p.purchaseNo}</b> },
    { id: "date", label: "Date", render: (p) => fDay(p.date) },
    { id: "supplier", label: "Supplier", render: (p) => p.supplierName || p.supplier?.name || "—" },
    { id: "items", label: "Items", sortable: false, render: (p) => (p.items || []).map((i) => `${i.productName} ×${i.quantity}`).join(", ") },
    { id: "totalAmount", label: "Total", align: "right", render: (p) => fMoney(p.totalAmount) },
    { id: "paidAmount", label: "Paid", align: "right", render: (p) => fMoney(p.paidAmount || 0) },
    {
      id: "status",
      label: "Payment",
      render: (p) => {
        const map = { paid: "success", partial: "warning", unpaid: "error" };
        return <Label color={map[p.paymentStatus] || "default"}>{p.paymentStatus}</Label>;
      },
    },
  ];

  return (
    <Stack spacing={3}>
      <Card sx={{ p: 2 }}>
        <CardHeader
          title="Stock purchases & vendor payables"
          action={
            canManage && (
              <Button
                variant="contained"
                startIcon={<Iconify icon="eva:plus-fill" />}
                onClick={() => {
                  setPoForm({
                    supplier: suppliers[0]?._id || "",
                    vendorInvoiceNo: "",
                    paidAmount: "",
                    paymentMethod: "bank_transfer",
                    items: [{ product: products[0]?._id || "", quantity: 1, unitCost: products[0]?.costPrice || "", batchNo: "", expiryDate: "" }],
                  });
                  setPoDialog(true);
                }}
              >
                Record purchase
              </Button>
            )
          }
        />
        <EntityTable
          columns={poColumns}
          rows={purchases}
          loading={loading}
          searchPlaceholder="Search PO number or supplier..."
          searchText={(p) => `${p.purchaseNo} ${p.supplierName || ""} ${p.vendorInvoiceNo || ""}`}
          renderActions={(p) =>
            canManage && p.paymentStatus !== "paid" ? (
              <Button
                size="small"
                variant="outlined"
                onClick={() => {
                  setPayPo(p);
                  setPayAmount(String(Math.round((p.totalAmount - (p.paidAmount || 0)) * 100) / 100));
                }}
              >
                Pay vendor
              </Button>
            ) : null
          }
          emptyState={<EmptyState icon="eva:file-text-outline" title="No stock purchases recorded" compact />}
        />
      </Card>

      <Card sx={{ p: 2 }}>
        <CardHeader
          title="Suppliers"
          action={
            canManage && (
              <Button variant="outlined" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => openSup(null)}>
                New supplier
              </Button>
            )
          }
        />
        <EntityTable
          columns={[
            { id: "name", label: "Supplier", render: (s) => <b>{s.name}</b> },
            { id: "contactPerson", label: "Contact", render: (s) => s.contactPerson || "—" },
            { id: "phone", label: "Phone", render: (s) => s.phone || "—" },
            { id: "gstNumber", label: "GST / Tax No.", render: (s) => s.gstNumber || "—" },
          ]}
          rows={suppliers}
          searchPlaceholder="Search suppliers..."
          searchText={(s) => `${s.name} ${s.contactPerson || ""} ${s.gstNumber || ""}`}
          renderActions={(s) =>
            canManage ? (
              <Stack direction="row" spacing={1} justifyContent="flex-end">
                <Button size="small" color="inherit" onClick={() => openSup(s)}>
                  Edit
                </Button>
                <Button size="small" color="error" onClick={() => deleteSup(s._id)}>
                  Delete
                </Button>
              </Stack>
            ) : null
          }
          emptyState={<EmptyState icon="eva:people-outline" title="No suppliers added yet" compact />}
        />
      </Card>

      {/* Supplier dialog */}
      <FormDialog open={supDialog.open} onClose={() => setSupDialog({ open: false, sup: null })} onSubmit={saveSup} title={supDialog.sup ? "Edit supplier" : "New supplier"} submitLabel="Save supplier">
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}>
            <TextField label="Supplier name" value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} required fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Contact person" value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Phone" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="GST / Tax registration no." value={supForm.gstNumber} onChange={(e) => setSupForm({ ...supForm, gstNumber: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Address" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} fullWidth />
          </Grid>
        </Grid>
      </FormDialog>

      {/* Purchase order dialog */}
      <FormDialog open={poDialog} onClose={() => setPoDialog(false)} onSubmit={savePo} maxWidth="md" title="Record stock purchase" submitLabel="Receive stock">
        <Stack spacing={2.5}>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
              <TextField select label="Supplier" value={poForm.supplier} onChange={(e) => setPoForm({ ...poForm, supplier: e.target.value })} required fullWidth>
                {suppliers.map((s) => (
                  <MenuItem key={s._id} value={s._id}>
                    {s.name}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Vendor invoice no." value={poForm.vendorInvoiceNo} onChange={(e) => setPoForm({ ...poForm, vendorInvoiceNo: e.target.value })} fullWidth />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Paid now (blank = full)" type="number" value={poForm.paidAmount} onChange={(e) => setPoForm({ ...poForm, paidAmount: e.target.value })} fullWidth />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField select label="Payment method" value={poForm.paymentMethod} onChange={(e) => setPoForm({ ...poForm, paymentMethod: e.target.value })} fullWidth>
                {PAYMENT_METHODS.map((m) => (
                  <MenuItem key={m.value} value={m.value}>
                    {m.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
          </Grid>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="subtitle2">Items received</Typography>
            <Button size="small" onClick={() => setPoForm({ ...poForm, items: [...poForm.items, { product: "", quantity: 1, unitCost: "", batchNo: "", expiryDate: "" }] })}>
              Add line
            </Button>
          </Stack>
          {poForm.items.map((item, idx) => (
            <Paper key={idx} variant="outlined" sx={{ p: 1.5 }}>
              <Grid container spacing={1.5} alignItems="center">
                <Grid item xs={12} sm={4}>
                  <TextField
                    select
                    size="small"
                    label="Product"
                    value={item.product}
                    onChange={(e) => {
                      const next = [...poForm.items];
                      const p = products.find((x) => x._id === e.target.value);
                      next[idx] = { ...next[idx], product: e.target.value, unitCost: p?.costPrice ?? next[idx].unitCost };
                      setPoForm({ ...poForm, items: next });
                    }}
                    fullWidth
                  >
                    {products.map((p) => (
                      <MenuItem key={p._id} value={p._id}>
                        {p.productName}
                      </MenuItem>
                    ))}
                  </TextField>
                </Grid>
                <Grid item xs={4} sm={2}>
                  <TextField
                    size="small"
                    type="number"
                    label="Qty"
                    value={item.quantity}
                    onChange={(e) => {
                      const next = [...poForm.items];
                      next[idx].quantity = e.target.value;
                      setPoForm({ ...poForm, items: next });
                    }}
                    fullWidth
                  />
                </Grid>
                <Grid item xs={4} sm={2}>
                  <TextField
                    size="small"
                    type="number"
                    label="Unit cost"
                    value={item.unitCost}
                    onChange={(e) => {
                      const next = [...poForm.items];
                      next[idx].unitCost = e.target.value;
                      setPoForm({ ...poForm, items: next });
                    }}
                    fullWidth
                  />
                </Grid>
                <Grid item xs={4} sm={2}>
                  <TextField
                    size="small"
                    label="Batch #"
                    value={item.batchNo}
                    onChange={(e) => {
                      const next = [...poForm.items];
                      next[idx].batchNo = e.target.value;
                      setPoForm({ ...poForm, items: next });
                    }}
                    fullWidth
                  />
                </Grid>
                <Grid item xs={10} sm={1.5}>
                  <TextField
                    size="small"
                    type="date"
                    label="Expiry"
                    InputLabelProps={{ shrink: true }}
                    value={item.expiryDate}
                    onChange={(e) => {
                      const next = [...poForm.items];
                      next[idx].expiryDate = e.target.value;
                      setPoForm({ ...poForm, items: next });
                    }}
                    fullWidth
                  />
                </Grid>
                <Grid item xs={2} sm={0.5}>
                  <IconButton size="small" color="error" onClick={() => setPoForm({ ...poForm, items: poForm.items.filter((_, i) => i !== idx) })}>
                    <Iconify icon="eva:trash-2-outline" />
                  </IconButton>
                </Grid>
              </Grid>
            </Paper>
          ))}
        </Stack>
      </FormDialog>

      <FormDialog open={Boolean(payPo)} onClose={() => setPayPo(null)} onSubmit={submitPayPo} title={`Pay supplier — ${payPo?.purchaseNo || ""}`} submitLabel="Record payment">
        <Stack spacing={2}>
          <Box>
            <Typography variant="body2">
              Supplier: <b>{payPo?.supplierName}</b> · Balance due: <b>{fMoney((payPo?.totalAmount || 0) - (payPo?.paidAmount || 0))}</b>
            </Typography>
          </Box>
          <TextField label="Amount" type="number" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required fullWidth />
        </Stack>
      </FormDialog>
    </Stack>
  );
}

PurchasesTab.propTypes = {
  products: PropTypes.array.isRequired,
  suppliers: PropTypes.array.isRequired,
  onReloadSuppliers: PropTypes.func.isRequired,
  onChanged: PropTypes.func.isRequired,
};
