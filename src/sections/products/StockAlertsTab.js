import PropTypes from "prop-types";
import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Button, Card, CardHeader, Grid, MenuItem, Stack, TextField, Typography } from "@mui/material";
import EntityTable from "../../components/EntityTable";
import EmptyState from "../../components/EmptyState";
import FormDialog from "../../components/FormDialog";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import useApiData from "../../hooks/useApiData";
import { api, can } from "../../utils/api";
import { fDay } from "../memberships/membershipUtils";

export default function StockAlertsTab({ products, overview, onChanged }) {
  const { enqueueSnackbar } = useSnackbar();
  const canManage = can("inventory.manage") || can("products.manage");
  const { data: movements, loading, reload } = useApiData("/api/inventory/movements");

  const [adjDialog, setAdjDialog] = useState(false);
  const [adjForm, setAdjForm] = useState({ product: "", type: "adjustment", quantityChange: "", batchNo: "", expiryDate: "", note: "" });

  const saveAdjustment = async () => {
    if (!adjForm.product) throw new Error("Choose a product.");
    const qty = Number(adjForm.quantityChange);
    if (!Number.isFinite(qty) || qty === 0) throw new Error("Enter a non-zero quantity change (+ or -).");
    await Axios.post(api("/api/inventory/adjust"), {
      product: adjForm.product,
      type: adjForm.type,
      quantityChange: qty,
      batchNo: adjForm.batchNo || undefined,
      expiryDate: adjForm.expiryDate || undefined,
      note: adjForm.note,
    });
    setAdjDialog(false);
    enqueueSnackbar("Stock adjusted", { variant: "success" });
    reload();
    onChanged();
  };

  const lowStock = overview?.lowStock || [];
  const expiring = overview?.expiringBatches || [];

  return (
    <Stack spacing={3}>
      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Card sx={{ p: 2, height: "100%" }}>
            <CardHeader title={`Low & out-of-stock alerts (${lowStock.length})`} />
            {!lowStock.length ? (
              <EmptyState icon="eva:checkmark-circle-2-outline" title="All products well stocked" compact />
            ) : (
              <Stack spacing={1} sx={{ px: 2, pb: 2 }}>
                {lowStock.map((p) => (
                  <Stack key={p._id} direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="body2">
                      <b>{p.productName}</b> {p.sku ? `(${p.sku})` : ""} — reorder at {p.reorderLevel ?? 5}
                    </Typography>
                    <Label color={p.qteStock === 0 ? "error" : "warning"}>{p.qteStock === 0 ? "Out of stock" : `${p.qteStock} left`}</Label>
                  </Stack>
                ))}
              </Stack>
            )}
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card sx={{ p: 2, height: "100%" }}>
            <CardHeader title={`Expiring / expired batches (${expiring.length})`} subheader="Batches expiring within 45 days" />
            {!expiring.length ? (
              <EmptyState icon="eva:checkmark-circle-2-outline" title="No batches expiring soon" compact />
            ) : (
              <Stack spacing={1} sx={{ px: 2, pb: 2 }}>
                {expiring.map((b, i) => (
                  <Stack key={`${b.productId}-${b.batchNo}-${i}`} direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="body2">
                      <b>{b.productName}</b> · Batch {b.batchNo} ({b.quantity} units)
                    </Typography>
                    <Label color={b.expired ? "error" : "warning"}>{b.expired ? `Expired ${fDay(b.expiryDate)}` : `Exp ${fDay(b.expiryDate)}`}</Label>
                  </Stack>
                ))}
              </Stack>
            )}
          </Card>
        </Grid>
      </Grid>

      <Card sx={{ p: 2 }}>
        <CardHeader
          title="Stock movements audit ledger"
          action={
            canManage && (
              <Button
                variant="contained"
                startIcon={<Iconify icon="eva:swap-outline" />}
                onClick={() => {
                  setAdjForm({ product: products[0]?._id || "", type: "adjustment", quantityChange: "", batchNo: "", expiryDate: "", note: "" });
                  setAdjDialog(true);
                }}
              >
                Adjust stock
              </Button>
            )
          }
        />
        <EntityTable
          columns={[
            { id: "date", label: "Date", sortValue: (m) => new Date(m.date).getTime(), render: (m) => fDay(m.date) },
            { id: "productName", label: "Product" },
            {
              id: "type",
              label: "Movement",
              render: (m) => {
                const color = m.quantityChange > 0 ? "success" : "warning";
                return <Label color={color}>{m.type}</Label>;
              },
            },
            {
              id: "quantityChange",
              label: "Change",
              align: "right",
              render: (m) => (
                <Typography variant="subtitle2" sx={{ color: m.quantityChange > 0 ? "success.main" : "error.main" }}>
                  {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                </Typography>
              ),
            },
            { id: "stockAfter", label: "Stock after", align: "right" },
            { id: "referenceNo", label: "Ref", render: (m) => m.referenceNo || "—" },
            { id: "note", label: "Note", render: (m) => m.note || "—" },
          ]}
          rows={movements}
          loading={loading}
          searchPlaceholder="Search movements..."
          searchText={(m) => `${m.productName || ""} ${m.sku || ""} ${m.type} ${m.referenceNo || ""} ${m.note || ""}`}
          emptyState={<EmptyState icon="eva:activity-outline" title="No stock movements yet" compact />}
        />
      </Card>

      <FormDialog open={adjDialog} onClose={() => setAdjDialog(false)} onSubmit={saveAdjustment} title="Manual stock adjustment" submitLabel="Apply adjustment">
        <Stack spacing={2}>
          <Alert severity="info">Use positive numbers (+5) to add stock, or negative numbers (-2) for damage/expiry write-offs.</Alert>
          <TextField select label="Product" value={adjForm.product} onChange={(e) => setAdjForm({ ...adjForm, product: e.target.value })} required fullWidth>
            {products.map((p) => (
              <MenuItem key={p._id} value={p._id}>
                {p.productName} ({p.qteStock} in stock)
              </MenuItem>
            ))}
          </TextField>
          <TextField select label="Reason type" value={adjForm.type} onChange={(e) => setAdjForm({ ...adjForm, type: e.target.value })} fullWidth>
            <MenuItem value="adjustment">Stock count adjustment</MenuItem>
            <MenuItem value="damage">Damaged / spoiled</MenuItem>
            <MenuItem value="expired">Expired write-off</MenuItem>
            <MenuItem value="return_out">Returned to supplier</MenuItem>
          </TextField>
          <TextField
            label="Quantity change (+ / -)"
            type="number"
            value={adjForm.quantityChange}
            onChange={(e) => setAdjForm({ ...adjForm, quantityChange: e.target.value })}
            required
            fullWidth
          />
          <TextField label="Batch no. (optional)" value={adjForm.batchNo} onChange={(e) => setAdjForm({ ...adjForm, batchNo: e.target.value })} fullWidth />
          <TextField label="Note" value={adjForm.note} onChange={(e) => setAdjForm({ ...adjForm, note: e.target.value })} fullWidth />
        </Stack>
      </FormDialog>
    </Stack>
  );
}

StockAlertsTab.propTypes = {
  products: PropTypes.array.isRequired,
  overview: PropTypes.object,
  onChanged: PropTypes.func.isRequired,
};

StockAlertsTab.defaultProps = { overview: null };
