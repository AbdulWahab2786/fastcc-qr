"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { ImagePlus, Loader2, Plus, Upload } from "lucide-react";
import { isIpqcConfig } from "@/lib/ipqc-schema";
import type { IpqcProductRow, QrCodeRow } from "@/types/qr";

interface ProductCatalogPanelProps {
  qrCodes: QrCodeRow[];
}

export function ProductCatalogPanel({ qrCodes }: ProductCatalogPanelProps) {
  const [products, setProducts] = useState<IpqcProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prodName, setProdName] = useState("");
  const [prodPartNo, setProdPartNo] = useState("");
  const [prodClientName, setProdClientName] = useState("");
  const [prodMaterialGrade, setProdMaterialGrade] = useState("");
  const [prodStdWeight, setProdStdWeight] = useState("");
  const [prodWeightTol, setProdWeightTol] = useState("");
  const [prodCavityNos, setProdCavityNos] = useState("");
  const [prodMasterRef, setProdMasterRef] = useState("");
  const [prodMasterPhotoUrl, setProdMasterPhotoUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);

  async function loadProducts() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ipqc/products");
      const body = (await res.json().catch(() => null)) as {
        products?: IpqcProductRow[];
        error?: string;
      } | null;
      if (!res.ok) {
        setErrorMsg(body?.error || "Could not load your product catalog.");
        return;
      }
      setProducts(body?.products ?? []);
    } catch {
      setErrorMsg("Network error while loading your product catalog.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/ipqc/products")
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as {
          products?: IpqcProductRow[];
          error?: string;
        } | null;
        if (!active) return;
        if (!res.ok) {
          setErrorMsg(body?.error || "Could not load your product catalog.");
          return;
        }
        setProducts(body?.products ?? []);
      })
      .catch(() => {
        if (active) {
          setErrorMsg("Network error while loading your product catalog.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function resetForm() {
    setEditingId(null);
    setProdName("");
    setProdPartNo("");
    setProdClientName("");
    setProdMaterialGrade("");
    setProdStdWeight("");
    setProdWeightTol("");
    setProdCavityNos("");
    setProdMasterRef("");
    setProdMasterPhotoUrl("");
  }

  function startEdit(product: IpqcProductRow) {
    const specs =
      typeof product.specs_json === "object" &&
      product.specs_json !== null &&
      !Array.isArray(product.specs_json)
        ? (product.specs_json as Record<string, unknown>)
        : {};
    setEditingId(product.id);
    setProdName(product.name);
    setProdPartNo(product.part_no ?? "");
    setProdClientName(product.client_name ?? "");
    setProdMaterialGrade(
      typeof specs.material_grade === "string" ? specs.material_grade : "",
    );
    setProdStdWeight(
      typeof specs.std_weight_g === "string" ? specs.std_weight_g : "",
    );
    setProdWeightTol(
      typeof specs.weight_tolerance === "string" ? specs.weight_tolerance : "",
    );
    setProdCavityNos(
      typeof specs.cavity_nos === "string" ? specs.cavity_nos : "",
    );
    setProdMasterRef(product.master_sample_ref ?? "");
    setProdMasterPhotoUrl(product.master_sample_photo_url ?? "");
  }

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const ipqcQr = qrCodes.find((q) => isIpqcConfig(q.config_json));
    if (!ipqcQr) {
      setErrorMsg(
        "Create a manufacturing QC checklist first to upload reference photos.",
      );
      return;
    }
    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const form = new FormData();
      form.set("photo", file);
      const res = await fetch(
        `/api/qr/${encodeURIComponent(ipqcQr.id)}/master-sample`,
        { method: "POST", body: form },
      );
      const body = (await res.json().catch(() => null)) as {
        masterSamplePhotoUrl?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.masterSamplePhotoUrl) {
        setErrorMsg(body?.error || "Could not upload reference photo.");
        return;
      }
      setProdMasterPhotoUrl(body.masterSamplePhotoUrl);
    } catch {
      setErrorMsg("Failed to upload reference photo.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSave() {
    const trimmedName = prodName.trim();
    if (!trimmedName) {
      setErrorMsg("Product name is required.");
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload = {
        name: trimmedName,
        part_no: prodPartNo.trim() || null,
        client_name: prodClientName.trim() || null,
        specs_json: {
          ...(prodMaterialGrade.trim()
            ? { material_grade: prodMaterialGrade.trim() }
            : {}),
          ...(prodStdWeight.trim()
            ? { std_weight_g: prodStdWeight.trim() }
            : {}),
          ...(prodWeightTol.trim()
            ? { weight_tolerance: prodWeightTol.trim() }
            : {}),
          ...(prodCavityNos.trim()
            ? { cavity_nos: prodCavityNos.trim() }
            : {}),
        },
        master_sample_ref: prodMasterRef.trim() || null,
        master_sample_photo_url: prodMasterPhotoUrl.trim() || null,
      };
      const url = editingId
        ? `/api/ipqc/products/${encodeURIComponent(editingId)}`
        : "/api/ipqc/products";
      const res = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setErrorMsg(body?.error || "Could not save product.");
        return;
      }
      resetForm();
      await loadProducts();
    } catch {
      setErrorMsg("Network error while saving product.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/ipqc/products/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setErrorMsg(body?.error || "Could not delete product.");
        return;
      }
      if (editingId === id) {
        resetForm();
      }
      await loadProducts();
    } catch {
      setErrorMsg("Network error while deleting product.");
    }
  }

  async function handleCsvImport() {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const firstCols = lines[0].toLowerCase().split(",").map((c) => c.trim());
    const hasHeader =
      firstCols.includes("name") || firstCols.includes("product_name");
    const dataLines = hasHeader ? lines.slice(1) : lines;
    const rows = dataLines
      .map((line) => line.split(",").map((c) => c.trim()))
      .filter((cols) => cols[0]?.length > 0)
      .map((cols) => ({
        name: cols[0],
        part_no: cols[1] || null,
        client_name: cols[2] || null,
        specs_json: {
          ...(cols[3] ? { material_grade: cols[3] } : {}),
          ...(cols[4] ? { std_weight_g: cols[4] } : {}),
          ...(cols[5] ? { weight_tolerance: cols[5] } : {}),
          ...(cols[6] ? { cavity_nos: cols[6] } : {}),
        },
      }));

    if (rows.length === 0) {
      setErrorMsg("No valid product rows found in your CSV text.");
      return;
    }

    setImportingCsv(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ipqc/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ products: rows }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setErrorMsg(body?.error || "CSV import failed.");
        return;
      }
      setCsvText("");
      await loadProducts();
    } catch {
      setErrorMsg("Network error during CSV import.");
    } finally {
      setImportingCsv(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-5">
      <div>
        <h2 className="text-base font-semibold text-ink">Product Catalog</h2>
        <p className="mt-0.5 text-xs text-ink-muted">
          Optional for manufacturing teams: save shared parts, weight limits,
          and reference photos so workers can switch products on any machine QR.
        </p>
      </div>

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-alert-red/30 bg-alert-red/5 px-3 py-2 text-xs text-alert-red"
        >
          {errorMsg}
        </div>
      ) : null}

      <div className="space-y-3 rounded-xl border border-border bg-canvas p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-ink">
            {editingId ? "Edit Product" : "Add a Product"}
          </span>
          {editingId ? (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-utility-blue hover:underline"
            >
              Cancel edit
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <input
            type="text"
            value={prodName}
            onChange={(e) => setProdName(e.target.value)}
            placeholder="Product Name *"
            className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
          />
          <input
            type="text"
            value={prodPartNo}
            onChange={(e) => setProdPartNo(e.target.value)}
            placeholder="Part Number"
            className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
          />
          <input
            type="text"
            value={prodClientName}
            onChange={(e) => setProdClientName(e.target.value)}
            placeholder="Customer Name"
            className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
          />
          <input
            type="text"
            value={prodMaterialGrade}
            onChange={(e) => setProdMaterialGrade(e.target.value)}
            placeholder="Material Type"
            className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
          />
          <input
            type="text"
            value={prodStdWeight}
            onChange={(e) => setProdStdWeight(e.target.value)}
            placeholder="Target Weight (g)"
            className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
          />
          <input
            type="text"
            value={prodWeightTol}
            onChange={(e) => setProdWeightTol(e.target.value)}
            placeholder="Allowed Variance (e.g., ±0.5g)"
            className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
          />
          <input
            type="text"
            value={prodCavityNos}
            onChange={(e) => setProdCavityNos(e.target.value)}
            placeholder="Cavity Numbers"
            className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
          />
          <input
            type="text"
            value={prodMasterRef}
            onChange={(e) => setProdMasterRef(e.target.value)}
            placeholder="Reference Sample Code"
            className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
          />
          <div className="flex items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:border-utility-blue">
              {uploadingPhoto ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5 text-utility-blue" />
              )}
              <span>
                {prodMasterPhotoUrl ? "Replace Photo" : "Reference Photo"}
              </span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={handlePhotoUpload}
              />
            </label>
            {prodMasterPhotoUrl ? (
              <span className="truncate font-mono text-[10px] text-action-green">
                Photo ready
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            {editingId ? "Update Product" : "Add Product"}
          </button>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-canvas p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">
            Paste CSV to Add Multiple Products
          </span>
          <span className="font-mono text-[10px] text-ink-muted">
            name,part_no,client_name,material_grade,std_weight_g,weight_tolerance,cavity_nos
          </span>
        </div>
        <textarea
          rows={2}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder="Cap 30mm,CAP-30,Apex Beverages,PP Homo,3.2,±0.1g,1-8"
          className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
        />
        <div className="flex justify-end">
          <button
            type="button"
            disabled={importingCsv || !csvText.trim()}
            onClick={() => void handleCsvImport()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-utility-blue/40 bg-utility-blue/10 px-3 py-1.5 text-xs font-semibold text-utility-blue disabled:opacity-50"
          >
            {importingCsv ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            Import Rows
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-ink-muted">
          Saved Products ({products.length})
        </h3>
        {loading ? (
          <div className="flex items-center gap-2 py-4 text-xs text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading products...
          </div>
        ) : products.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-canvas px-4 py-4 text-center text-xs text-ink-muted">
            No products saved yet. Add one above when you need batch tracking.
          </p>
        ) : (
          <div className="divide-y divide-border rounded-xl border border-border">
            {products.map((prod) => (
              <div
                key={prod.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {prod.name}{" "}
                    {prod.part_no ? (
                      <span className="font-mono text-[11px] text-ink-muted">
                        ({prod.part_no})
                      </span>
                    ) : null}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {prod.client_name ? `Customer: ${prod.client_name} · ` : ""}
                    {prod.master_sample_ref
                      ? `Ref: ${prod.master_sample_ref}`
                      : "No reference code"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startEdit(prod)}
                    className="rounded border border-border px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-canvas-muted"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(prod.id)}
                    className="rounded border border-alert-red/30 px-2.5 py-1 text-[11px] font-medium text-alert-red hover:bg-alert-red/10"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
