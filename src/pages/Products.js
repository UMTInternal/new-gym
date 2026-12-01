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
  InputAdornment,
  MenuItem,
  OutlinedInput,
  Skeleton,
  Stack,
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
import ProductDialog from "../sections/products/ProductDialog";
import useApiData from "../hooks/useApiData";
import { api, imageSrc } from "../utils/api";
import { fNumber } from "../utils/formatNumber";

const SORTS = {
  name: { label: "Name", fn: (a, b) => a.productName.localeCompare(b.productName) },
  priceAsc: { label: "Price: low to high", fn: (a, b) => a.ourPrice - b.ourPrice },
  priceDesc: { label: "Price: high to low", fn: (a, b) => b.ourPrice - a.ourPrice },
  stock: { label: "Stock: lowest first", fn: (a, b) => a.qteStock - b.qteStock },
};

export default function Products() {
  const { enqueueSnackbar } = useSnackbar();
  const { data: products, loading, error, reload } = useApiData("/api/products");
  const [dialog, setDialog] = useState({ open: false, product: null });
  const [confirm, setConfirm] = useState(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("name");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => !q || `${p.productName} ${p.category || ""}`.toLowerCase().includes(q))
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
          description="Add the drinks, supplements, apparel or gear you sell at the front desk."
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
          let stock = { color: "success", text: `${p.qteStock} in stock` };
          if (p.qteStock === 0) stock = { color: "error", text: "Out of stock" };
          else if (p.qteStock <= 5) stock = { color: "warning", text: `Only ${p.qteStock} left` };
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
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                    <Typography variant="subtitle2" noWrap title={p.productName}>
                      {p.productName}
                    </Typography>
                  </Stack>
                  <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.5 }}>
                    {[p.category, p.gender].filter(Boolean).join(" · ")}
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
                  sx={{ minWidth: { sm: 140 } }}
                >
                  <Typography variant="subtitle1" sx={{ whiteSpace: "nowrap" }}>
                    {onSale && (
                      <Typography component="span" variant="body2" sx={{ color: "text.disabled", textDecoration: "line-through", mr: 0.75 }}>
                        {fNumber(p.originalPrice)}
                      </Typography>
                    )}
                    {fNumber(p.ourPrice)} DHS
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

  return (
    <Page title="Products | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader title="Products" subtitle="Items sold at the front desk" actions={newButton} />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        {products.length > 0 && (
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} justifyContent="space-between" sx={{ mb: 3 }}>
            <OutlinedInput
              size="small"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products..."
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
      </Container>

      <ProductDialog
        open={dialog.open}
        product={dialog.product}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message, variant = "success") => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant });
          reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete product?"
        message={confirm && `"${confirm.productName}" will be removed from the catalog.`}
        onConfirm={async () => {
          await Axios.delete(api(`/api/products/${confirm._id}`));
          enqueueSnackbar("Product deleted", { variant: "success" });
          reload();
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
