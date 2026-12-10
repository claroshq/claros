/**
 * Settings / Products (instance admins).
 *
 * Every product of this install: create one, archive or unarchive it,
 * change its color (the dot beside its name in the product switcher), or
 * switch to it. An archived product keeps its data readable; changes to it
 * are refused until it is unarchived.
 */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useMe } from "../../auth.js";
import { setProductArchived, setProductHue, type ProductSummary } from "../../api.js";
import { PRODUCT_HUES, PRODUCT_HUE_NAMES, productHue, productHueColor } from "../../product-entry.js";
import { ProductDot } from "../../components/product-switcher.js";
import { PRODUCTS_QUERY_KEY, useProducts } from "../../products.js";
import { switchProduct } from "../../product.js";
import { CreateProductForm } from "../../components/create-product-form.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Skeleton } from "../../components/ui/skeleton.js";
import { Section } from "./shared.js";
import InstanceKeysSettings from "./InstanceKeysSettings.js";

export default function ProductsSettings() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const products = useProducts();

  const archive = useMutation({
    mutationFn: ({ slug: s, archived }: { slug: string; archived: boolean }) => setProductArchived(s, archived),
    onSuccess: () => qc.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY }),
  });

  if (products.data && !products.data.instance_admin) {
    return (
      <Section title="Products" configured={null}>
        <p className="text-body text-muted-foreground">Only instance admins manage products.</p>
      </Section>
    );
  }

  const list = products.data?.products ?? [];

  return (
    <div className="flex flex-col gap-6">
    <Section
      title="Products"
      configured={null}
      description="Each product has its own contacts, flows, settings and team. Archived products stay readable and refuse changes."
    >
      {products.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-left text-body">
              <thead>
                <tr className="bg-sunken text-micro font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                  <th className="px-4 py-2">Product</th>
                  <th className="px-4 py-2">Color</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5">
                      <p className="text-foreground">
                        {p.name}
                        {p.id === me?.user.tenantId && (
                          <span className="ml-2 text-caption text-muted-foreground">(current)</span>
                        )}
                      </p>
                      <p className="font-mono text-caption text-muted-foreground">{p.slug}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <HuePicker product={p} />
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={p.archived ? "warning" : "neutral"}>{p.archived ? "archived" : "active"}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {p.id !== me?.user.tenantId && (
                          <Button size="sm" variant="outline" onClick={() => switchProduct(p.slug)}>
                            Open
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={archive.isPending}
                          onClick={() => {
                            if (p.archived || confirm(`Archive ${p.name}? Its data stays readable; changes are refused until you unarchive it.`)) {
                              archive.mutate({ slug: p.slug, archived: !p.archived });
                            }
                          }}
                        >
                          {p.archived ? "Unarchive" : "Archive"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6">
            <h3 className="text-body font-medium text-foreground">Create a product</h3>
            <p className="mt-1 text-small text-muted-foreground">
              You become its owner. Invite its team from Settings, Team after switching to it.
            </p>
            <div className="mt-3">
              <CreateProductForm />
            </div>
          </div>
        </>
      )}
    </Section>
    <InstanceKeysSettings />
    </div>
  );
}

/**
 * The product's color: a swatch that opens the palette. Saved at once; the
 * switcher dot follows.
 */
function HuePicker({ product }: { product: ProductSummary }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const current = productHue(product);
  const save = useMutation({
    mutationFn: (hue: number) => setProductHue(product.slug, hue),
    onSuccess: () => {
      setOpen(false);
      void qc.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY });
    },
  });

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-md px-1.5 py-1 text-body text-muted-foreground transition-colors duration-(--dur-fast) hover:bg-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Change the color of ${product.name}`}
      >
        <ProductDot product={product} />
        {PRODUCT_HUE_NAMES[current as keyof typeof PRODUCT_HUE_NAMES] ?? "Custom"}
      </button>
    );
  }

  return (
    <div>
      <div role="radiogroup" aria-label={`Color of ${product.name}`} className="flex flex-wrap items-center gap-1.5">
        {PRODUCT_HUES.map((hue) => {
          const selected = hue === current;
          return (
            <button
              key={hue}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={PRODUCT_HUE_NAMES[hue]}
              title={PRODUCT_HUE_NAMES[hue]}
              disabled={save.isPending}
              onClick={() => (selected ? setOpen(false) : save.mutate(hue))}
              className="flex h-6 w-6 items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
              style={{ backgroundColor: productHueColor(hue) }}
            >
              {selected && <Check size={14} strokeWidth={2} />}
            </button>
          );
        })}
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {save.isError && (
        <p className="mt-1 text-small text-danger">
          {save.error instanceof Error ? save.error.message : "Could not change the color."}
        </p>
      )}
    </div>
  );
}
