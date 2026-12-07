import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import {
  Box,
  ButtonBase,
  FormControlLabel,
  FormLabel,
  Grid,
  InputAdornment,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
} from "@mui/material";
import FormDialog from "../../components/FormDialog";
import ImagePicker from "../../components/ImagePicker";
import Iconify from "../../components/Iconify";
import { api, errorMessage, imageSrc, uploadPicture, currency } from "../../utils/api";

export const PRODUCT_COLORS = [
  { name: "Black", value: "#000000" },
  { name: "White", value: "#FFFFFF" },
  { name: "Grey", value: "#919EAB" },
  { name: "Red", value: "#FF4842" },
  { name: "Blue", value: "#1890FF" },
  { name: "Green", value: "#00AB55" },
  { name: "Yellow", value: "#FFC107" },
  { name: "Pink", value: "#FF6B9D" },
];
export const CATEGORIES = ["Supplements", "Drinks", "Accessories", "Merchandise", "Apparel", "Shoes", "Equipment"];
const GENDERS = ["Unisex", "Men", "Women", "Kids"];
const UNITS = ["pcs", "bottle", "tub", "box", "pack", "kg", "sachet"];

const EMPTY = {
  productName: "",
  category: "Supplements",
  gender: "Unisex",
  ourPrice: "",
  originalPrice: "",
  costPrice: "",
  qteStock: "",
  reorderLevel: "5",
  sku: "",
  barcode: "",
  brand: "",
  unit: "pcs",
  taxRate: "0",
  taxInclusive: true,
  hsnCode: "",
  supplier: "",
  trackBatches: false,
  colors: [],
};

export default function ProductDialog({ open, onClose, onSaved, product, suppliers = [] }) {
  const edit = Boolean(product);
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState(null);

  useEffect(() => {
    if (!open) return;
    setPhoto(null);
    setForm(
      product
        ? {
            productName: product.productName || "",
            category: product.category || "Supplements",
            gender: product.gender || "Unisex",
            ourPrice: product.ourPrice ?? "",
            originalPrice: product.originalPrice ?? "",
            costPrice: product.costPrice ?? "",
            qteStock: product.qteStock ?? "",
            reorderLevel: product.reorderLevel ?? 5,
            sku: product.sku || "",
            barcode: product.barcode || "",
            brand: product.brand || "",
            unit: product.unit || "pcs",
            taxRate: product.taxRate ?? 0,
            taxInclusive: product.taxInclusive !== false,
            hsnCode: product.hsnCode || "",
            supplier: product.supplier?._id || product.supplier || "",
            trackBatches: Boolean(product.trackBatches),
            colors: product.colors || [],
          }
        : EMPTY
    );
  }, [open, product]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const toggleColor = (value) =>
    setForm({
      ...form,
      colors: form.colors.includes(value) ? form.colors.filter((c) => c !== value) : [...form.colors, value],
    });

  const handleSubmit = async () => {
    if (!form.productName.trim()) throw new Error("Give the product a name.");
    if (!(Number(form.ourPrice) > 0)) throw new Error("Enter the selling price.");
    if (form.originalPrice !== "" && Number(form.originalPrice) < 0) throw new Error("Original price cannot be negative.");
    if (form.qteStock === "" || Number(form.qteStock) < 0 || !Number.isInteger(Number(form.qteStock)))
      throw new Error("Enter the quantity in stock (a whole number).");

    const body = {
      ...form,
      productName: form.productName.trim(),
      ourPrice: Number(form.ourPrice),
      originalPrice: form.originalPrice === "" ? undefined : Number(form.originalPrice),
      costPrice: form.costPrice === "" ? 0 : Math.max(0, Number(form.costPrice) || 0),
      qteStock: Number(form.qteStock),
      reorderLevel: Math.max(0, Number(form.reorderLevel) || 0),
      taxRate: Math.min(100, Math.max(0, Number(form.taxRate) || 0)),
      sku: form.sku.trim().toUpperCase() || undefined,
      barcode: form.barcode.trim() || undefined,
      brand: form.brand.trim() || undefined,
      hsnCode: form.hsnCode.trim() || undefined,
      supplier: form.supplier || undefined,
    };
    const saved = edit
      ? (await Axios.patch(api(`/api/products/${product._id}`), body)).data
      : (await Axios.post(api("/api/products"), body)).data;

    let warning = "";
    if (photo) {
      try {
        await uploadPicture("/upload/products", saved._id, photo);
      } catch (err) {
        warning = `, but the picture was not uploaded (${errorMessage(err)})`;
      }
    }
    onSaved(`${edit ? "Product updated" : "Product added"}${warning}`, warning ? "warning" : "success");
  };

  const dhs = { endAdornment: <InputAdornment position="end">{currency()}</InputAdornment> };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={edit ? "Edit product" : "New product"}
      subtitle={edit ? product.productName : "Supplements, drinks, accessories or merchandise sold at the front desk."}
      submitLabel={edit ? "Save changes" : "Add product"}
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <ImagePicker
            label="Picture"
            variant="rounded"
            value={imageSrc(product?.profilePic)}
            file={photo}
            onChange={setPhoto}
          />
        </Grid>
        <Grid item xs={12} sm={8}>
          <TextField label="Name" value={form.productName} onChange={set("productName")} required fullWidth />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField label="Brand (optional)" value={form.brand} onChange={set("brand")} fullWidth />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField select label="Category" value={form.category} onChange={set("category")} fullWidth>
            {CATEGORIES.map((c) => (
              <MenuItem key={c} value={c}>
                {c}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField select label="For" value={form.gender} onChange={set("gender")} fullWidth>
            {GENDERS.map((g) => (
              <MenuItem key={g} value={g}>
                {g}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField select label="Unit" value={form.unit} onChange={set("unit")} fullWidth>
            {UNITS.map((u) => (
              <MenuItem key={u} value={u}>
                {u}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            label="Price"
            type="number"
            value={form.ourPrice}
            onChange={set("ourPrice")}
            required
            fullWidth
            InputProps={{ ...dhs, inputProps: { min: 0, step: "0.01" } }}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            label="Was (optional)"
            type="number"
            value={form.originalPrice}
            onChange={set("originalPrice")}
            fullWidth
            helperText="Shows as a sale"
            InputProps={{ ...dhs, inputProps: { min: 0, step: "0.01" } }}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            label="In stock"
            type="number"
            value={form.qteStock}
            onChange={set("qteStock")}
            required
            fullWidth
            InputProps={{ inputProps: { min: 0, step: 1 } }}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            label="Cost price"
            type="number"
            value={form.costPrice}
            onChange={set("costPrice")}
            fullWidth
            helperText="For valuation & profit"
            InputProps={{ ...dhs, inputProps: { min: 0, step: "0.01" } }}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            label="Low-stock alert at"
            type="number"
            value={form.reorderLevel}
            onChange={set("reorderLevel")}
            fullWidth
            InputProps={{ inputProps: { min: 0, step: 1 } }}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField select label="Preferred supplier" value={form.supplier} onChange={set("supplier")} fullWidth>
            <MenuItem value="">
              <em>None</em>
            </MenuItem>
            {suppliers.map((s) => (
              <MenuItem key={s._id} value={s._id}>
                {s.name}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField label="SKU" value={form.sku} onChange={set("sku")} placeholder="e.g. WHEY-2KG" fullWidth />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField label="Barcode / EAN" value={form.barcode} onChange={set("barcode")} fullWidth />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField label="HSN / SAC code" value={form.hsnCode} onChange={set("hsnCode")} fullWidth />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            label="Tax / GST rate"
            type="number"
            value={form.taxRate}
            onChange={set("taxRate")}
            fullWidth
            InputProps={{ inputProps: { min: 0, max: 100, step: "0.01" }, endAdornment: <InputAdornment position="end">%</InputAdornment> }}
          />
        </Grid>
        <Grid item xs={12} sm={4} sx={{ display: "flex", alignItems: "center" }}>
          <FormControlLabel
            control={<Switch checked={form.taxInclusive} onChange={(e) => setForm({ ...form, taxInclusive: e.target.checked })} />}
            label="Price includes tax"
          />
        </Grid>
        <Grid item xs={12} sm={4} sx={{ display: "flex", alignItems: "center" }}>
          <FormControlLabel
            control={<Switch checked={form.trackBatches} onChange={(e) => setForm({ ...form, trackBatches: e.target.checked })} />}
            label="Track batch / expiry"
          />
        </Grid>
        <Grid item xs={12}>
          <FormLabel sx={{ display: "block", mb: 1, typography: "body2" }}>Colors</FormLabel>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
            {PRODUCT_COLORS.map((color) => {
              const selected = form.colors.includes(color.value);
              return (
                <Tooltip key={color.value} title={color.name}>
                  <ButtonBase
                    onClick={() => toggleColor(color.value)}
                    aria-label={color.name}
                    aria-pressed={selected}
                    sx={{
                      width: 32,
                      height: 32,
                      borderRadius: "50%",
                      bgcolor: color.value,
                      border: (theme) => `2px solid ${selected ? theme.palette.primary.main : theme.palette.grey[300]}`,
                      boxShadow: selected ? (theme) => `0 0 0 2px ${theme.palette.background.paper} inset` : "none",
                    }}
                  >
                    {selected && (
                      <Box
                        component={Iconify}
                        icon="eva:checkmark-fill"
                        sx={{ width: 18, height: 18, color: color.value === "#FFFFFF" ? "grey.800" : "common.white" }}
                      />
                    )}
                  </ButtonBase>
                </Tooltip>
              );
            })}
          </Stack>
        </Grid>
      </Grid>
    </FormDialog>
  );
}

ProductDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  product: PropTypes.object,
  suppliers: PropTypes.array,
};

ProductDialog.defaultProps = { product: null, suppliers: [] };
