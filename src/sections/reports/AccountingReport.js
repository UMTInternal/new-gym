import PropTypes from "prop-types";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Card, CardHeader, Grid, Link, Skeleton, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import EmptyState from "../../components/EmptyState";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import { StatCard, TrendChart } from "../dashboard/DashboardWidgets";
import useApiData from "../../hooks/useApiData";
import { currency, fullName } from "../../utils/api";
import exportCsv from "../../utils/exportCsv";
import { expenseCategoryLabel, fDay, fMoney, gatewayLabel, isoDay, methodLabel } from "../memberships/membershipUtils";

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

export default function AccountingReport({ range }) {
  const from = isoDay(range.from);
  const to = isoDay(range.to);
  const { data, loading, error } = useApiData(`/api/reports/accounting?from=${from}&to=${to}`, null);
  if (error) return <Alert severity="error">{error}</Alert>;
  if (loading || !data) return <Skeleton variant="rectangular" height={420} sx={{ borderRadius: 2 }} />;

  const { pnl, tax, cashFlow, outstanding, reconciliation, taxConfig } = data;
  const cur = currency() || data.currency;

  const pnlRows = [
    { item: "Membership collections", amount: pnl.membershipCollected },
    { item: "Store & product sales", amount: pnl.storeCollected },
    { item: "Other receipts", amount: pnl.otherCollected },
    { item: "Less: Refunds & credit notes", amount: -pnl.totalRefunds },
    { item: `Less: ${taxConfig.taxName} / Tax collected`, amount: -pnl.netTaxCollected },
    { item: "Net revenue (ex-tax)", amount: pnl.netRevenueExTax, bold: true },
    { item: "Less: Store Cost of Goods Sold (COGS)", amount: -pnl.storeCogs },
    { item: "Gross profit", amount: pnl.grossProfit, bold: true },
    { item: "Less: Operating expenses (ex-inventory purchases)", amount: -pnl.operatingExpenses },
    { item: "Net profit / (loss)", amount: pnl.netProfit, bold: true },
  ];

  return (
    <Stack spacing={3}>
      <Grid container spacing={3}>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard
            icon="eva:trending-up-fill"
            color="success"
            label="Net receipts"
            value={fMoney(pnl.netReceipts)}
            caption={`Memberships ${fMoney(pnl.membershipCollected)} · Store ${fMoney(pnl.storeCollected)}`}
          />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard
            icon="eva:percent-fill"
            color="info"
            label={`${taxConfig.taxName} collected (net)`}
            value={fMoney(tax.netTaxCollected)}
            caption={taxConfig.splitTax ? `CGST ${fMoney(tax.cgst)} · SGST ${fMoney(tax.sgst)}` : `Taxable excl. refunds`}
          />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard
            icon="eva:activity-fill"
            color={pnl.netProfit >= 0 ? "primary" : "error"}
            label={pnl.netProfit >= 0 ? "Net profit (P&L)" : "Net loss (P&L)"}
            value={fMoney(Math.abs(pnl.netProfit))}
            caption={`Margin ${pnl.marginPercent}% · COGS ${fMoney(pnl.storeCogs)}`}
          />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard
            icon="eva:swap-fill"
            color={cashFlow.netCashFlow >= 0 ? "success" : "warning"}
            label="Net cash flow"
            value={fMoney(cashFlow.netCashFlow)}
            caption={`In ${fMoney(cashFlow.inflows)} − Out ${fMoney(cashFlow.outflows)}`}
          />
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid item xs={12} lg={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader
              title="Profit & Loss (P&L) statement"
              subheader="Revenue, tax, COGS and operating expenses"
              action={
                <Button
                  size="small"
                  color="inherit"
                  startIcon={<Iconify icon="eva:download-outline" />}
                  onClick={() =>
                    exportCsv(
                      `pnl-${from}-to-${to}`,
                      [
                        { label: "Line item", value: (r) => r.item },
                        { label: `Amount (${cur})`, value: (r) => r.amount },
                      ],
                      pnlRows
                    )
                  }
                >
                  CSV
                </Button>
              }
            />
            <Box sx={{ p: 2 }}>
              <SimpleTable
                empty="No activity"
                rows={pnlRows}
                columns={[
                  { label: "Line item", render: (r) => (r.bold ? <b>{r.item}</b> : r.item) },
                  {
                    label: "Amount",
                    align: "right",
                    render: (r) => (
                      <Typography variant={r.bold ? "subtitle2" : "body2"} sx={{ color: r.amount < 0 ? "error.main" : undefined }}>
                        {fMoney(r.amount)}
                      </Typography>
                    ),
                  },
                ]}
              />
            </Box>
          </Card>
        </Grid>

        <Grid item xs={12} lg={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="GST / Tax summary & reconciliation" subheader={taxConfig.taxNumber ? `${taxConfig.taxName}IN: ${taxConfig.taxNumber}` : "Configure GSTIN in Gym settings"} />
            <Box sx={{ p: 2 }}>
              <SimpleTable
                empty="No tax records"
                rows={[
                  { label: "Membership GST collected", val: tax.membershipTaxCollected },
                  { label: "Store sales GST collected", val: tax.storeTaxCollected },
                  { label: "Credit notes / refunds GST adjustment", val: -tax.refundTaxAdjustment },
                  { label: `Net ${taxConfig.taxName} payable`, val: tax.netTaxCollected, bold: true },
                  ...(taxConfig.splitTax
                    ? [
                        { label: "  CGST component", val: tax.cgst },
                        { label: "  SGST component", val: tax.sgst },
                      ]
                    : []),
                  { label: "Reconciled payments", val: reconciliation.reconciledTotal, note: `${reconciliation.reconciledCount} entries` },
                  { label: "Unreconciled payments", val: reconciliation.unreconciledTotal, note: `${reconciliation.unreconciledCount} entries` },
                ]}
                columns={[
                  { label: "Item", render: (r) => (r.bold ? <b>{r.label}</b> : r.label) },
                  { label: "Detail", render: (r) => r.note || "—" },
                  { label: "Amount", align: "right", render: (r) => (r.bold ? <b>{fMoney(r.val)}</b> : fMoney(r.val)) },
                ]}
              />
            </Box>
          </Card>
        </Grid>
      </Grid>

      <TrendChart
        title="Daily cash flow (inflows vs expenses)"
        rows={cashFlow.daily}
        series={[
          { name: "Cash inflows", key: "revenue" },
          { name: "Expenses", key: "expenses" },
        ]}
        height={260}
        empty="No cash-flow data in this period"
      />

      <Grid container spacing={3}>
        <Grid item xs={12} md={4}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="Inflows by method" />
            <Box sx={{ p: 2 }}>
              <SimpleTable
                empty="No inflows"
                rows={cashFlow.byMethod}
                columns={[
                  { label: "Method", render: (r) => methodLabel(r.method) },
                  { label: "Amount", align: "right", render: (r) => fMoney(r.amount) },
                ]}
              />
            </Box>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="Inflows by gateway" />
            <Box sx={{ p: 2 }}>
              <SimpleTable
                empty="No gateway entries"
                rows={cashFlow.byGateway}
                columns={[
                  { label: "Gateway", render: (r) => gatewayLabel(r.gateway) },
                  { label: "Amount", align: "right", render: (r) => fMoney(r.amount) },
                ]}
              />
            </Box>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="Expenses by category" />
            <Box sx={{ p: 2 }}>
              <SimpleTable
                empty="No expenses"
                rows={pnl.expensesByCategory}
                columns={[
                  { label: "Category", render: (r) => expenseCategoryLabel(r.category) },
                  { label: "Amount", align: "right", render: (r) => fMoney(r.amount) },
                ]}
              />
            </Box>
          </Card>
        </Grid>
      </Grid>

      <Card>
        <CardHeader
          title={`Scheduled instalments due (${outstanding.instalmentsDueCount})`}
          subheader={`Total instalment balance: ${fMoney(outstanding.instalmentsDueTotal)} · ${outstanding.instalmentsOverdueCount} overdue · Supplier payables: ${fMoney(outstanding.supplierPayablesTotal)}`}
        />
        <Box sx={{ p: 2 }}>
          <SimpleTable
            empty="No pending instalments"
            rows={outstanding.instalments}
            columns={[
              {
                label: "Member",
                render: (r) =>
                  r.member ? (
                    <Link component={RouterLink} to={`/dashboard/members/${r.member._id}`} underline="hover" color="text.primary">
                      {fullName(r.member)}
                    </Link>
                  ) : (
                    "—"
                  ),
              },
              { label: "Invoice", render: (r) => r.invoiceNo || "—" },
              { label: "Plan", render: (r) => r.plan },
              { label: "Due date", render: (r) => fDay(r.dueDate) },
              { label: "Status", render: (r) => (r.overdue ? <Label color="error">Overdue</Label> : <Label color="warning">Due</Label>) },
              { label: "Remaining", align: "right", render: (r) => <b>{fMoney(r.remaining)}</b> },
            ]}
          />
        </Box>
      </Card>
    </Stack>
  );
}

AccountingReport.propTypes = { range: PropTypes.object.isRequired };
