import PropTypes from "prop-types";
import { useMemo, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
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
import { api, can, currency, errorMessage, fullName, openPdf } from "../../utils/api";
import { PAYMENT_GATEWAYS, PAYMENT_METHODS, fDay, fMoney, methodLabel } from "../memberships/membershipUtils";

export default function StorePosTab({ products, onChanged }) {
  const { enqueueSnackbar } = useSnackbar();
  const canManage = can("inventory.manage") || can("products.manage");
  const { data: sales, loading, reload } = useApiData("/api/inventory/sales");
  const { data: members } = useApiData("/api/members");

  const [cart, setCart] = useState([]);
  const [member, setMember] = useState(null);
  const [customerName, setCustomerName] = useState("Walk-in Customer");
  const [discount, setDiscount] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [gateway, setGateway] = useState("manual");
  const [referenceId, setReferenceId] = useState("");
  const [busy, setBusy] = useState(false);

  const [returnSale, setReturnSale] = useState(null);
  const [returnQty, setReturnQty] = useState({});
  const [returnReason, setReturnReason] = useState("");
  const [restock, setRestock] = useState(true);

  const availableProducts = useMemo(() => products.filter((p) => (p.qteStock || 0) > 0), [products]);

  const addToCart = (p) => {
    if (!p) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.product._id === p._id);
      if (existing) {
        if (existing.quantity >= p.qteStock) {
          enqueueSnackbar(`Only ${p.qteStock} left in stock`, { variant: "warning" });
          return prev;
        }
        return prev.map((c) => (c.product._id === p._id ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { product: p, quantity: 1, discount: 0 }];
    });
  };

  const totals = useMemo(() => {
    let gross = 0;
    let tax = 0;
    let itemDisc = 0;
    cart.forEach((c) => {
      const lineGross = c.product.ourPrice * c.quantity;
      const d = Math.min(lineGross, Number(c.discount) || 0);
      const net = lineGross - d;
      const r = (c.product.taxRate || 0) / 100;
      let t = 0;
      if (r) t = c.product.taxInclusive !== false ? net - net / (1 + r) : net * r;
      gross += lineGross;
      itemDisc += d;
      tax += c.product.taxInclusive !== false ? t : 0;
    });
    const extraTax = cart.reduce((s, c) => {
      const net = c.product.ourPrice * c.quantity - (Number(c.discount) || 0);
      const r = (c.product.taxRate || 0) / 100;
      return s + (r && c.product.taxInclusive === false ? net * r : 0);
    }, 0);
    const billDisc = Math.max(0, Number(discount) || 0);
    const total = Math.max(0, gross - itemDisc + extraTax - billDisc);
    return {
      gross: Math.round(gross * 100) / 100,
      tax: Math.round((tax + extraTax) * 100) / 100,
      discount: Math.round((itemDisc + billDisc) * 100) / 100,
      total: Math.round(total * 100) / 100,
    };
  }, [cart, discount]);

  const checkout = async () => {
    if (!cart.length) {
      enqueueSnackbar("Add at least one item to the cart", { variant: "warning" });
      return;
    }
    setBusy(true);
    try {
      const payload = {
        member: member?._id || undefined,
        customerName: member ? fullName(member) : customerName.trim() || "Walk-in Customer",
        items: cart.map((c) => ({ product: c.product._id, quantity: c.quantity, discount: Number(c.discount) || 0 })),
        discount: Number(discount) || 0,
        discountReason: discountReason.trim(),
        paymentMethod,
        gateway,
        referenceId: referenceId.trim(),
      };
      const { data } = await Axios.post(api("/api/inventory/sales"), payload);
      enqueueSnackbar(`Sale ${data.receiptNo} completed`, { variant: "success" });
      setCart([]);
      setDiscount("");
      setDiscountReason("");
      setReferenceId("");
      reload();
      onChanged();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const openReturn = (sale) => {
    const q = {};
    (sale.items || []).forEach((it) => {
      const rem = it.quantity - (it.returnedQty || 0);
      if (rem > 0) q[it.product] = "";
    });
    setReturnQty(q);
    setReturnReason("");
    setRestock(true);
    setReturnSale(sale);
  };

  const submitReturn = async () => {
    const items = Object.entries(returnQty)
      .map(([product, qty]) => ({ product, quantity: Number(qty) || 0 }))
      .filter((x) => x.quantity > 0);
    if (!items.length) throw new Error("Enter at least one quantity to return.");
    await Axios.post(api(`/api/inventory/sales/${returnSale._id}/return`), {
      items,
      reason: returnReason.trim() || "Customer return",
      restock,
      refundMethod: returnSale.paymentMethod || "cash",
    });
    setReturnSale(null);
    enqueueSnackbar("Return processed & credit note issued", { variant: "success" });
    reload();
    onChanged();
  };

  const saleColumns = [
    { id: "receiptNo", label: "Receipt", render: (s) => <b>{s.receiptNo}</b> },
    { id: "date", label: "Date", sortValue: (s) => new Date(s.date).getTime(), render: (s) => fDay(s.date) },
    { id: "customer", label: "Customer", render: (s) => (s.member ? fullName(s.member) : s.customerName || "Walk-in") },
    { id: "items", label: "Items", sortable: false, render: (s) => (s.items || []).map((i) => `${i.productName} ×${i.quantity}`).join(", ") },
    { id: "method", label: "Payment", render: (s) => methodLabel(s.paymentMethod) },
    { id: "tax", label: "Tax", align: "right", render: (s) => fMoney(s.taxTotal || 0) },
    { id: "totalAmount", label: "Total", align: "right", render: (s) => <b>{fMoney(s.totalAmount)}</b> },
    {
      id: "status",
      label: "Status",
      render: (s) => {
        if (s.status === "returned") return <Label color="error">Returned</Label>;
        if (s.status === "partial_return") return <Label color="warning">Partial return</Label>;
        return <Label color="success">Completed</Label>;
      },
    },
  ];

  return (
    <Stack spacing={3}>
      {canManage && (
        <Card>
          <CardHeader title="Point of Sale (Store checkout)" subheader="Sell supplements, drinks, accessories or merchandise with GST & instant stock deduction" />
          <CardContent>
            <Grid container spacing={3}>
              <Grid item xs={12} md={7}>
                <Stack spacing={2}>
                  <Autocomplete
                    size="small"
                    options={availableProducts}
                    value={null}
                    onChange={(e, p) => p && addToCart(p)}
                    getOptionLabel={(p) =>
                      `${p.productName}${p.sku ? ` · ${p.sku}` : ""}${p.barcode ? ` · ${p.barcode}` : ""} (${fMoney(p.ourPrice)} · ${p.qteStock} left)`
                    }
                    blurOnSelect
                    renderInput={(params) => <TextField {...params} label="Scan barcode, type SKU or search product..." />}
                  />
                  {!cart.length ? (
                    <EmptyState icon="eva:shopping-cart-outline" title="Cart is empty" description="Select products above to add them to the sale." compact />
                  ) : (
                    <Stack spacing={1.5}>
                      {cart.map((c) => (
                        <Paper key={c.product._id} variant="outlined" sx={{ p: 1.5 }}>
                          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
                            <Box sx={{ flexGrow: 1 }}>
                              <Typography variant="subtitle2">{c.product.productName}</Typography>
                              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                                {fMoney(c.product.ourPrice)} · Tax {c.product.taxRate || 0}% · {c.product.qteStock} in stock
                              </Typography>
                            </Box>
                            <TextField
                              size="small"
                              label="Qty"
                              type="number"
                              value={c.quantity}
                              onChange={(e) => {
                                const q = Math.max(1, Math.min(c.product.qteStock, Number(e.target.value) || 1));
                                setCart((prev) => prev.map((x) => (x.product._id === c.product._id ? { ...x, quantity: q } : x)));
                              }}
                              sx={{ width: 85 }}
                            />
                            <TextField
                              size="small"
                              label="Discount"
                              type="number"
                              value={c.discount}
                              onChange={(e) => {
                                const d = Math.max(0, Number(e.target.value) || 0);
                                setCart((prev) => prev.map((x) => (x.product._id === c.product._id ? { ...x, discount: d } : x)));
                              }}
                              sx={{ width: 105 }}
                            />
                            <IconButton color="error" size="small" onClick={() => setCart((prev) => prev.filter((x) => x.product._id !== c.product._id))}>
                              <Iconify icon="eva:trash-2-outline" />
                            </IconButton>
                          </Stack>
                        </Paper>
                      ))}
                    </Stack>
                  )}
                </Stack>
              </Grid>

              <Grid item xs={12} md={5}>
                <Paper variant="outlined" sx={{ p: 2 }}>
                  <Stack spacing={2}>
                    <Autocomplete
                      size="small"
                      options={members}
                      value={member}
                      onChange={(e, m) => setMember(m)}
                      getOptionLabel={(m) => `${fullName(m)}${m.memberCode ? ` · ${m.memberCode}` : ""}`}
                      renderInput={(params) => <TextField {...params} label="Member (optional)" />}
                    />
                    {!member && (
                      <TextField size="small" label="Walk-in customer name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} fullWidth />
                    )}
                    <Grid container spacing={1.5}>
                      <Grid item xs={6}>
                        <TextField select size="small" label="Payment method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} fullWidth>
                          {PAYMENT_METHODS.map((m) => (
                            <MenuItem key={m.value} value={m.value}>
                              {m.label}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Grid>
                      <Grid item xs={6}>
                        <TextField select size="small" label="Gateway" value={gateway} onChange={(e) => setGateway(e.target.value)} fullWidth>
                          {PAYMENT_GATEWAYS.map((g) => (
                            <MenuItem key={g.value} value={g.value}>
                              {g.label}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Grid>
                      <Grid item xs={12}>
                        <TextField size="small" label="Transaction / UTR ref (optional)" value={referenceId} onChange={(e) => setReferenceId(e.target.value)} fullWidth />
                      </Grid>
                      <Grid item xs={6}>
                        <TextField
                          size="small"
                          label="Bill discount"
                          type="number"
                          value={discount}
                          onChange={(e) => setDiscount(e.target.value)}
                          InputProps={{ endAdornment: <InputAdornment position="end">{currency()}</InputAdornment> }}
                          fullWidth
                        />
                      </Grid>
                      <Grid item xs={6}>
                        <TextField size="small" label="Discount reason" value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} fullWidth />
                      </Grid>
                    </Grid>
                    <Divider />
                    <Stack spacing={0.5}>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Subtotal
                        </Typography>
                        <Typography variant="body2">{fMoney(totals.gross)}</Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Discounts
                        </Typography>
                        <Typography variant="body2">- {fMoney(totals.discount)}</Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Tax / GST
                        </Typography>
                        <Typography variant="body2">{fMoney(totals.tax)}</Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="subtitle1">Total</Typography>
                        <Typography variant="subtitle1">{fMoney(totals.total)}</Typography>
                      </Stack>
                    </Stack>
                    <Button variant="contained" size="large" disabled={busy || !cart.length} onClick={checkout}>
                      Complete sale ({fMoney(totals.total)})
                    </Button>
                  </Stack>
                </Paper>
              </Grid>
            </Grid>
          </CardContent>
        </Card>
      )}

      <Card sx={{ p: 2 }}>
        <CardHeader title="Recent store sales" />
        <EntityTable
          columns={saleColumns}
          rows={sales}
          loading={loading}
          searchPlaceholder="Search receipts or customers..."
          searchText={(s) => `${s.receiptNo} ${s.customerName || ""} ${fullName(s.member)}`}
          renderActions={(s) => (
            <Stack direction="row" spacing={1} justifyContent="flex-end">
              <Button size="small" color="inherit" onClick={() => openPdf(`/api/inventory/sales/${s._id}/pdf`)}>
                Receipt PDF
              </Button>
              {canManage && s.status !== "returned" && (
                <Button size="small" color="warning" onClick={() => openReturn(s)}>
                  Return
                </Button>
              )}
            </Stack>
          )}
          emptyState={<EmptyState icon="eva:shopping-bag-outline" title="No store sales yet" compact />}
        />
      </Card>

      <FormDialog open={Boolean(returnSale)} onClose={() => setReturnSale(null)} onSubmit={submitReturn} title={`Return items — ${returnSale?.receiptNo || ""}`} submitLabel="Process return & credit note">
        <Stack spacing={2}>
          {(returnSale?.items || []).map((it) => {
            const rem = it.quantity - (it.returnedQty || 0);
            if (rem <= 0) return null;
            return (
              <Stack key={it.product} direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
                <Box>
                  <Typography variant="subtitle2">{it.productName}</Typography>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Bought {it.quantity} · Returnable {rem}
                  </Typography>
                </Box>
                <TextField
                  size="small"
                  type="number"
                  label="Return qty"
                  value={returnQty[it.product] ?? ""}
                  onChange={(e) => setReturnQty({ ...returnQty, [it.product]: Math.min(rem, Math.max(0, Number(e.target.value) || 0)) })}
                  sx={{ width: 120 }}
                />
              </Stack>
            );
          })}
          <TextField label="Return reason" value={returnReason} onChange={(e) => setReturnReason(e.target.value)} fullWidth />
          <TextField select label="Restock returned items?" value={restock ? "yes" : "no"} onChange={(e) => setRestock(e.target.value === "yes")} fullWidth>
            <MenuItem value="yes">Yes — add back to inventory</MenuItem>
            <MenuItem value="no">No — damaged / write-off</MenuItem>
          </TextField>
        </Stack>
      </FormDialog>
    </Stack>
  );
}

StorePosTab.propTypes = {
  products: PropTypes.array.isRequired,
  onChanged: PropTypes.func.isRequired,
};
