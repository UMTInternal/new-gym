import PropTypes from "prop-types";
import { Alert, Box, Button, Card, CardHeader, Grid, Skeleton, Stack, Table, TableBody, TableCell, TableHead, TableRow } from "@mui/material";
import EmptyState from "../../components/EmptyState";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import { StatCard } from "../dashboard/DashboardWidgets";
import useApiData from "../../hooks/useApiData";
import { currency } from "../../utils/api";
import exportCsv from "../../utils/exportCsv";
import { fDay, fMoney, isoDay } from "../memberships/membershipUtils";

function SimpleTable({ columns, rows, empty }) {
  if (!rows.length) return <EmptyState icon="eva:file-outline" title={empty} compact />;
  return (
    <Box sx={{ overflowX: "auto" }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {columns.map((c) => (
              <TableCell key={c.label} align={c.align}>
                {c.label}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={i} hover>
              {columns.map((c) => (
                <TableCell key={c.label} align={c.align}>
                  {c.render(r)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

SimpleTable.propTypes = { columns: PropTypes.array, rows: PropTypes.array, empty: PropTypes.string };

export default function InventoryReport({ range }) {
  const from = isoDay(range.from);
  const to = isoDay(range.to);
  const { data, loading, error } = useApiData(`/api/inventory/reports?from=${from}&to=${to}`, null);
  if (error) return <Alert severity="error">{error}</Alert>;
  if (loading || !data) return <Skeleton variant="rectangular" height={420} sx={{ borderRadius: 2 }} />;

  const { valuation: v, sales: s, purchases: p, topProducts, lowStock, expiringBatches } = data;
  const cur = currency();

  return (
    <Stack spacing={3}>
      <Grid container spacing={3}>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard icon="eva:shopping-bag-fill" color="success" label="Net store sales" value={fMoney(s.netSales)} caption={`${s.count} sales · ${s.unitsSold} units`} />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard icon="eva:trending-up-fill" color="primary" label="Store gross profit" value={fMoney(s.grossProfit)} caption={`COGS ${fMoney(s.cogs)} · Tax ${fMoney(s.taxCollected)}`} />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard icon="eva:archive-fill" color="info" label="Stock cost valuation" value={fMoney(v.costValue)} caption={`Retail ${fMoney(v.retailValue)} (${v.totalUnits} units)`} />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard icon="eva:car-fill" color="warning" label="Purchases in period" value={fMoney(p.totalPurchased)} caption={`Paid ${fMoney(p.totalPaid)} · Due ${fMoney(p.outstanding)}`} />
        </Grid>
      </Grid>

      <Card>
        <CardHeader
          title="Top selling products"
          action={
            <Button
              size="small"
              color="inherit"
              startIcon={<Iconify icon="eva:download-outline" />}
              disabled={!topProducts.length}
              onClick={() =>
                exportCsv(
                  `store-sales-${from}-to-${to}`,
                  [
                    { label: "Product", value: (r) => r.productName },
                    { label: "SKU", value: (r) => r.sku },
                    { label: "Units sold", value: (r) => r.unitsSold },
                    { label: "Returned", value: (r) => r.returnedQty },
                    { label: `Revenue (${cur})`, value: (r) => r.revenue },
                    { label: `Cost (${cur})`, value: (r) => r.cost },
                    { label: `Profit (${cur})`, value: (r) => r.profit },
                  ],
                  topProducts
                )
              }
            >
              CSV
            </Button>
          }
        />
        <Box sx={{ p: 2 }}>
          <SimpleTable
            empty="No store sales in this period"
            rows={topProducts}
            columns={[
              { label: "Product", render: (r) => r.productName },
              { label: "SKU", render: (r) => r.sku || "—" },
              { label: "Units", align: "right", render: (r) => r.unitsSold },
              { label: "Returned", align: "right", render: (r) => r.returnedQty },
              { label: "Revenue", align: "right", render: (r) => fMoney(r.revenue) },
              { label: "Profit", align: "right", render: (r) => <b>{fMoney(r.profit)}</b> },
            ]}
          />
        </Box>
      </Card>

      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title={`Low & out-of-stock items (${lowStock.length})`} />
            <Box sx={{ p: 2 }}>
              <SimpleTable
                empty="All products well stocked"
                rows={lowStock}
                columns={[
                  { label: "Product", render: (r) => r.productName },
                  { label: "SKU", render: (r) => r.sku || "—" },
                  { label: "Stock", align: "right", render: (r) => <Label color={r.qteStock === 0 ? "error" : "warning"}>{r.qteStock}</Label> },
                ]}
              />
            </Box>
          </Card>
        </Grid>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title={`Expiring batches (${expiringBatches.length})`} />
            <Box sx={{ p: 2 }}>
              <SimpleTable
                empty="No batches expiring within 45 days"
                rows={expiringBatches}
                columns={[
                  { label: "Product", render: (r) => r.productName },
                  { label: "Batch", render: (r) => r.batchNo },
                  { label: "Qty", align: "right", render: (r) => r.quantity },
                  { label: "Expiry", align: "right", render: (r) => <Label color={r.expired ? "error" : "warning"}>{fDay(r.expiryDate)}</Label> },
                ]}
              />
            </Box>
          </Card>
        </Grid>
      </Grid>
    </Stack>
  );
}

InventoryReport.propTypes = { range: PropTypes.object.isRequired };
