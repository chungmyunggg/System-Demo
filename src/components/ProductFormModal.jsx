import { useState } from "react";
import { CircleAlert, Plus } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import ConfirmDialog from "./ConfirmDialog";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Combobox } from "@/components/ui/combobox";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle } from "@/components/ui/dialog";

const CATEGORIES = ["Cement", "Lumber", "Fasteners", "Plumbing", "Paint", "Other"];

// Lowercase letters and digits only, so "Cement 40kg", "cement-40 kg" and "CEMENT 40KG" compare equal.
const squash = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

// Categories are free text on each product (CLAUDE.md §10), so the list is these defaults plus whatever
// the products already use plus anything added in this popup.
// forPurchase: opened from Purchases to add an item that is not in Inventory yet. The purchase adds the
// stock, so the starting-stock field is hidden (it stays 0) and adding asks for confirmation first.
// products: when given, a name close to an existing item's is flagged (a warning, not a block).
// suppliers: the suppliers to offer. Switched-off ones are left out by the caller — the server refuses
// them with a 409 (CLAUDE.md §11), and a picker should not offer what cannot be chosen.
// defaultSupplierId: which of them a new item starts on. Purchases passes the supplier the purchase is
// already being recorded against, the only one that can be right there.
export default function ProductFormModal({
  product,
  categories = [],
  forPurchase = false,
  products = [],
  suppliers = [],
  defaultSupplierId,
  onClose,
  onSaved
}) {
  const isNew = !product;
  const [confirmingAdd, setConfirmingAdd] = useState(false);
  const [added, setAdded] = useState([]);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [confirmingCategory, setConfirmingCategory] = useState(false);
  const categoryOptions = [...new Set([...CATEGORIES, ...categories, ...added, ...(product ? [product.category] : [])])];
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [form, setForm] = useState({
    name: product?.name ?? "",
    category: product?.category ?? CATEGORIES[0],
    unit: product?.unit ?? "",
    stock_qty: product?.stock_qty ?? 0, // create only — never sent on update
    cost_per_unit: product?.cost_per_unit ?? "",
    selling_price: product?.selling_price ?? "",
    reorder_point: product?.reorder_point ?? 0,
    // "" is no supplier, which is what the column allows: a product bought from several
    // suppliers cannot name one of them (CLAUDE.md §10).
    supplier_id: String(product?.supplier_id ?? defaultSupplierId ?? "")
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // Beside the Category control rather than at the foot of the form: every other field
  // here is validated by the browser, which puts its own message on the field itself.
  const [categoryError, setCategoryError] = useState("");

  function update(field, value) {
    if (field === "category") setCategoryError("");
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  const squashed = squash(form.name);
  const similar =
    squashed.length >= 3
      ? products
          .filter((p) => p.id !== product?.id)
          .filter((p) => {
            const other = squash(p.name);
            return other === squashed || (other.length >= 3 && (other.includes(squashed) || squashed.includes(other)));
          })
          .slice(0, 3)
      : [];

  const typedName = newCategory.trim();
  const existingCategory = categoryOptions.find((c) => c.toLowerCase() === typedName.toLowerCase());

  // A name that already exists is just selected; a genuinely new one asks first.
  function requestCategory() {
    if (!typedName) return;
    if (existingCategory) applyCategory();
    else setConfirmingCategory(true);
  }

  // The new category is selected straight away.
  function applyCategory() {
    if (!existingCategory) setAdded((prev) => [...prev, typedName]);
    update("category", existingCategory ?? typedName);
    setNewCategory("");
    setAddingCategory(false);
    setConfirmingCategory(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.category.trim()) {
      setCategoryError("Choose or type a category.");
      return;
    }
    if (isNew && forPurchase) {
      setConfirmingAdd(true);
      return;
    }
    save();
  }

  async function save() {
    setConfirmingAdd(false);
    setSaving(true);
    setError("");
    try {
      // A blank price is left out on create (it defaults to unpriced) but sent as null on edit:
      // the server writes only the fields it is sent, so omitting it would keep the old price.
      const { selling_price, supplier_id, ...fields } = form;
      const blank = String(selling_price).trim() === "";
      const price = blank ? (isNew ? {} : { selling_price: null }) : { selling_price: String(selling_price) };
      // Always sent, including as null: on edit that is how a supplier is cleared again.
      const supplier = { supplier_id: supplier_id === "" ? null : Number(supplier_id) };
      if (isNew) {
        const created = await api.createProduct({
          ...fields,
          ...price,
          ...supplier,
          stock_qty: Number(form.stock_qty),
          reorder_point: Number(form.reorder_point),
          cost_per_unit: String(form.cost_per_unit)
        });
        onSaved(created);
      } else {
        // ProductUpdate has no stock_qty field — don't send it.
        const { stock_qty, ...rest } = fields;
        const updated = await api.updateProduct(product.id, {
          ...rest,
          ...price,
          ...supplier,
          reorder_point: Number(rest.reorder_point),
          cost_per_unit: String(rest.cost_per_unit)
        });
        onSaved(updated);
      }
    } catch (err) {
      setError(
        err instanceof ApiError && typeof err.detail === "string"
          ? err.detail
          : "Save failed. Check the fields and try again."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent variant={isDesktop ? "dialog" : "sheet"} aria-describedby={undefined}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader className="mb-0">
            <DialogTitle>{isNew ? "Add item" : `Edit "${product.name}"`}</DialogTitle>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="pf-name">Name</Label>
            <Input id="pf-name" required value={form.name} onChange={(e) => update("name", e.target.value)} />
            {similar.length > 0 && (
              <p role="status" className="flex items-start gap-1.5 text-footnote text-warning-text">
                <CircleAlert size={14} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
                <span>
                  Similar item already in Inventory: {similar.map((p) => `${p.name} (${p.stock_qty} ${p.unit})`).join(", ")}.
                  {forPurchase ? " Close this and pick it from the search instead if it is the same." : ""}
                </span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pf-category">Category</Label>
              <Combobox
                id="pf-category"
                value={form.category}
                onChange={(v) => update("category", v)}
                options={categoryOptions.map((c) => ({ value: c, label: c }))}
                placeholder="Type or choose"
                allowCustom
              />
              <FieldError>{categoryError}</FieldError>
              {addingCategory ? (
                <div className="flex items-center gap-2">
                  <Input
                    autoFocus
                    value={newCategory}
                    maxLength={50}
                    placeholder="New category"
                    aria-label="New category"
                    onChange={(e) => setNewCategory(e.target.value)}
                    onKeyDown={(e) => {
                      // Enter adds the category, not the whole product.
                      if (e.key === "Enter") {
                        e.preventDefault();
                        requestCategory();
                      }
                    }}
                    autoComplete="off"
                  />
                  <Button type="button" variant="secondary" size="dense" onClick={requestCategory}>
                    Add
                  </Button>
                </div>
              ) : (
                <Button type="button" variant="tertiary" size="dense" onClick={() => setAddingCategory(true)}>
                  <Plus size={16} strokeWidth={1.75} /> New category
                </Button>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pf-unit">Unit</Label>
              <Input
                id="pf-unit"
                required
                placeholder="bag, sheet, kg..."
                value={form.unit}
                onChange={(e) => update("unit", e.target.value)}
              />
            </div>
          </div>

          {/* Full width, not in a two-column row: a supplier's registered name is a good deal
              longer than a unit or a price. */}
          <div className="space-y-1.5">
            <Label htmlFor="pf-supplier">Supplier</Label>
            <Combobox
              id="pf-supplier"
              value={form.supplier_id}
              onChange={(v) => update("supplier_id", v)}
              placeholder="No supplier"
              options={[
                { value: "", label: "No supplier" },
                ...suppliers.map((s) => ({ value: String(s.id), label: s.name }))
              ]}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {isNew && !forPurchase && (
              <div className="space-y-1.5">
                <Label htmlFor="pf-stock">Starting stock</Label>
                <Input
                  id="pf-stock"
                  required
                  type="number"
                  step="0.25"
                  min="0"
                  inputMode="decimal"
                  className="tabular"
                  value={form.stock_qty}
                  onChange={(e) => update("stock_qty", e.target.value)}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="pf-reorder">Reorder point</Label>
              <Input
                id="pf-reorder"
                required
                type="number"
                min="0"
                inputMode="numeric"
                className="tabular"
                value={form.reorder_point}
                onChange={(e) => update("reorder_point", e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pf-cost">Cost per unit (₱)</Label>
              <Input
                id="pf-cost"
                required
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                className="tabular"
                value={form.cost_per_unit}
                onChange={(e) => update("cost_per_unit", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pf-price">Selling price (₱)</Label>
              <Input
                id="pf-price"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                className="tabular"
                placeholder="Not set"
                value={form.selling_price}
                onChange={(e) => update("selling_price", e.target.value)}
              />
            </div>
          </div>

          {String(form.selling_price).trim() === "" && (
            <p className="text-footnote text-label-2">
              {isNew
                ? "With no selling price this item can't be sold until you set one."
                : "No selling price is set, so this item can't be sold."}
            </p>
          )}

          {!isNew && (
            <p className="text-footnote text-label-2">
              Stock quantity isn't edited here. It only changes through sales, purchases, returns, or damaged-item
              entries once those exist.
            </p>
          )}

          {error && (
            <p role="alert" className="flex items-start gap-2 text-footnote text-danger-text">
              <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {isNew ? "Add item" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>

        {/* Inside DialogContent so clicking it doesn't count as clicking outside this popup. */}
        <ConfirmDialog
          open={confirmingCategory}
          onOpenChange={setConfirmingCategory}
          title={`Add category "${typedName}"?`}
          description="It will be used for this item and offered for other items."
          confirmLabel="Add category"
          confirmVariant="primary"
          onConfirm={applyCategory}
        />
        <ConfirmDialog
          open={confirmingAdd}
          onOpenChange={setConfirmingAdd}
          title={`Add "${form.name.trim()}" to Inventory?`}
          description="It starts with 0 in stock. Recording the purchase adds the units."
          confirmLabel="Add item"
          confirmVariant="primary"
          onConfirm={save}
        />
      </DialogContent>
    </Dialog>
  );
}
