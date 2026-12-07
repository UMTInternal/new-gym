import { useMemo, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { alpha } from "@mui/material/styles";
import {
  Alert,
  Box,
  Button,
  Card,
  Container,
  Grid,
  InputAdornment,
  MenuItem,
  OutlinedInput,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import RowMenu from "../components/RowMenu";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import ProductDialog from "../sections/products/ProductDialog";
import StorePosTab from "../sections/products/StorePosTab";
import PurchasesTab from "../sections/products/PurchasesTab";
import StockAlertsTab from "../sections/products/StockAlertsTab";
import useApiData from "../hooks/useApiData";
import { api, can, imageSrc, currency } from "../utils/api";
import { fNumber } from "../utils/formatNumber";
import { fMoney } from "../sections/memberships/membershipUtils";

const SORTS = {
  name: { label: "Name", fn: (a, b) => a.productName.localeCompare(b.productName) },
  priceAsc: { label: "Price: low to high", fn: (a, b) => a.ourPrice - b.ourPrice },
  priceDesc: { label: "Price: high to low", fn: (a, b) => b.ourPrice - a.ourPrice },
  stock: { label: "Stock: lowest first", fn: (a, b) => a.qteStock - b.qteStock },
};

export default function Products() {
  const { enqueueSnackbar } = useSnackbar();
  const canInventory = can("inventory.manage") || can("products.manage") || can("reports.view");
  const { data: products, loading, error, reload } = useApiData("/api/products");
  const { data: overview, reload: reloadOverview } = useApiData(canInventory ? "/api/inventory/overview" : null, null);
  const { data: suppliers, reload: reloadSuppliers } = useApiData(canInventory ? "/api/inventory/suppliers" : null, []);
  const [tab, setTab] = useState("catalog");
  const [dialog, setDialog] = useState({ open: false, product: null });
  const [confirm, setConfirm] = useState(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("name");

  const reloadAll = () => {
    reload();
    reloadOverview();
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => !q || `${p.productName} ${p.category || ""} ${p.sku || ""} ${p.barcode || ""} ${p.brand || ""}`.toLowerCase().includes(q))
      .sort(SORTS[sort].fn);
  }, [products, query, sort]);

  const newButton = (
    <Button
      variant="contained"
      startIcon={<Iconify icon="eva:plus-fill" />}
      onClick={() => setDialog({ open: true, product: null })}
    >
      New product
    </Button>
  );

  let content;
  if (loading) {
    content = (
      <Stack spacing={2}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} variant="rectangular" height={104} sx={{ borderRadius: 2 }} />
        ))}
      </Stack>
    );
  } else if (products.length === 0) {
    content = (
      <Card>
        <EmptyState
          icon="eva:shopping-bag-outline"
          title="No products yet"
          description="Add the supplements, drinks, apparel, accessories or merchandise you sell at the front desk."
          action={newButton}
        />
      </Card>
    );
  } else if (visible.length === 0) {
    content = (
      <Card>
        <EmptyState icon="eva:search-outline" title="No matches" description={`Nothing matches "${query}".`} />
      </Card>
    );
  } else {
    content = (
      <Stack spacing={2}>
        {visible.map((p) => {
          const onSale = p.originalPrice > p.ourPrice;
          const reorder = p.reorderLevel ?? 5;
          let stock = { color: "success", text: `${p.qteStock} in stock` };
          if (p.qteStock === 0) stock = { color: "error", text: "Out of stock" };
          else if (p.qteStock <= reorder) stock = { color: "warning", text: `Only ${p.qteStock} left` };
          return (
            <Card
              key={p._id}
              sx={{
                p: 1.5,
                display: "flex",
                flexDirection: { xs: "column", sm: "row" },
                alignItems: { xs: "stretch", sm: "center" },
                gap: 2,
              }}
            >
              <Box
                sx={{
                  width: { xs: "100%", sm: 112 },
                  height: { xs: 112, sm: 72 },
                  flexShrink: 0,
                  position: "relative",
                  overflow: "hidden",
                  borderRadius: 1.5,
                  bgcolor: (theme) => alpha(theme.palette.grey[500], 0.08),
                }}
              >
                {imageSrc(p.profilePic) ? (
                  <Box
                    component="img"
                    alt={p.productName}
                    src={imageSrc(p.profilePic)}
                    sx={{ position: "absolute", inset: 0, width: 1, height: 1, objectFit: "cover" }}
                  />
                ) : (
                  <Box sx={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "grey.500" }}>
                    <Iconify icon="eva:image-outline" width={48} height={48} />
                  </Box>
                )}
                {onSale && (
                  <Label variant="filled" color="error" sx={{ position: "absolute", top: 4, left: 4 }}>
                    Sale
                  </Label>
                )}
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0, flexWrap: "wrap" }}>
                  <Typography variant="subtitle2" noWrap title={p.productName}>
                    {p.productName}
                  </Typography>
                  {p.sku && <Label color="default">{p.sku}</Label>}
                  {p.taxRate > 0 && <Label color="info">{p.taxRate}% GST</Label>}
                </Stack>
                <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.5 }}>
                  {[p.category, p.brand, p.gender, p.supplier?.name && `Supplier: ${p.supplier.name}`].filter(Boolean).join(" · ")}
                </Typography>
                <Stack direction="row" spacing={0.5} sx={{ mt: 1 }}>
                  {(p.colors || []).slice(0, 5).map((c) => (
                    <Box
                      key={c}
                      sx={{
                        width: 14,
                        height: 14,
                        borderRadius: "50%",
                        bgcolor: c,
                        border: (theme) => `1px solid ${theme.palette.grey[300]}`,
                      }}
                    />
                  ))}
                </Stack>
              </Box>
              <Stack
                direction={{ xs: "row", sm: "column" }}
                alignItems={{ xs: "center", sm: "flex-start" }}
                justifyContent="space-between"
                spacing={0.75}
                sx={{ minWidth: { sm: 160 } }}
              >
                <Typography variant="subtitle1" sx={{ whiteSpace: "nowrap" }}>
                  {onSale && (
                    <Typography component="span" variant="body2" sx={{ color: "text.disabled", textDecoration: "line-through", mr: 0.75 }}>
                      {fNumber(p.originalPrice)}
                    </Typography>
                  )}
                  {fNumber(p.ourPrice)} {currency()}
                </Typography>
                <Label color={stock.color}>{stock.text}</Label>
              </Stack>
              <RowMenu
                label={`Actions for ${p.productName}`}
                actions={[
                  { label: "Edit", icon: "eva:edit-fill", onClick: () => setDialog({ open: true, product: p }) },
                  { label: "Delete", icon: "eva:trash-2-outline", color: "error", onClick: () => setConfirm(p) },
                ]}
              />
            </Card>
          );
        })}
      </Stack>
    );
  }

  const stats = overview?.stats || {};

  return (
    <Page title="Inventory & Store | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader title="Inventory & store" subtitle="Supplements, drinks, accessories, merchandise, POS sales, purchases and stock alerts" actions={newButton} />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        {canInventory && overview && (
          <Grid container spacing={3} sx={{ mb: 3 }}>
            <Grid item xs={6} md={3}>
              <StatCard icon="eva:shopping-bag-fill" label="Catalog SKUs" value={stats.totalSkus ?? products.length} caption={`${stats.totalUnits ?? 0} total units`} />
            </Grid>
            <Grid item xs={6} md={3}>
              <StatCard
                icon="eva:archive-fill"
                color="info"
                label="Inventory valuation"
                value={fMoney(stats.costValue || 0)}
                caption={`Retail value ${fMoney(stats.retailValue || 0)}`}
              />
            </Grid>
            <Grid item xs={6} md={3}>
              <StatCard
                icon="eva:alert-triangle-fill"
                color={(stats.lowStockCount || 0) + (stats.outOfStockCount || 0) ? "warning" : "success"}
                label="Low / out of stock"
                value={(stats.lowStockCount || 0) + (stats.outOfStockCount || 0)}
                caption={`${stats.outOfStockCount || 0} out of stock`}
              />
            </Grid>
            <Grid item xs={6} md={3}>
              <StatCard
                icon="eva:clock-fill"
                color={stats.expiringBatchesCount ? "error" : "success"}
                label="Expiring batches"
                value={stats.expiringBatchesCount ?? 0}
                caption={`${stats.unpaidPurchases ?? 0} unpaid supplier POs`}
              />
            </Grid>
          </Grid>
        )}

        {canInventory && (
          <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 3 }} variant="scrollable" allowScrollButtonsMobile>
            <Tab value="catalog" label={`Catalog (${products.length})`} />
            <Tab value="pos" label="Store POS & sales" />
            <Tab value="purchases" label="Purchases & suppliers" />
            <Tab value="alerts" label={`Stock & alerts (${(stats.lowStockCount || 0) + (stats.outOfStockCount || 0) + (stats.expiringBatchesCount || 0)})`} />
          </Tabs>
        )}

        {tab === "catalog" && (
          <>
            {products.length > 0 && (
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2} justifyContent="space-between" sx={{ mb: 3 }}>
                <OutlinedInput
                  size="small"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search products, SKU or barcode..."
                  inputProps={{ "aria-label": "Search products" }}
                  startAdornment={
                    <InputAdornment position="start">
                      <Iconify icon="eva:search-fill" sx={{ color: "text.disabled", width: 20, height: 20 }} />
                    </InputAdornment>
                  }
                  sx={{ width: { xs: "100%", sm: 320 }, bgcolor: "background.paper" }}
                />
                <TextField
                  select
                  size="small"
                  label="Sort by"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  sx={{ minWidth: 200, bgcolor: "background.paper" }}
                >
                  {Object.entries(SORTS).map(([key, s]) => (
                    <MenuItem key={key} value={key}>
                      {s.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
            )}
            {content}
          </>
        )}

        {tab === "pos" && <StorePosTab products={products} onChanged={reloadAll} />}
        {tab === "purchases" && <PurchasesTab products={products} suppliers={suppliers} onReloadSuppliers={reloadSuppliers} onChanged={reloadAll} />}
        {tab === "alerts" && <StockAlertsTab products={products} overview={overview} onChanged={reloadAll} />}
      </Container>

      <ProductDialog
        open={dialog.open}
        product={dialog.product}
        suppliers={suppliers}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message, variant = "success") => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant });
          reloadAll();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete product?"
        message={confirm && `"${confirm.productName}" will be removed from the catalog.`}
        onConfirm={async () => {
          await Axios.delete(api(`/api/products/${confirm._id}`));
          enqueueSnackbar("Product deleted", { variant: "success" });
          reloadAll();
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
