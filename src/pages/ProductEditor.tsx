import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { useMemo } from 'react';
import { ChevronRight, ArrowLeft, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProductForm, type ProductFormValues } from '@/components/products/ProductForm';
import { useProducts, useCreateProduct, useUpdateProduct } from '@/hooks/useProducts';
import type { ProductInput, VariantInput } from '@/types';
import { apiErrorMessage } from '@/lib/utils';

const FORM_ID = 'product-form';

export default function ProductEditor() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const { data: products, isLoading } = useProducts();
  const createProduct = useCreateProduct();
  const updateProduct = useUpdateProduct();

  const editingProduct = isEdit ? products?.find((p) => p.id === id) : undefined;
  const saving = createProduct.isPending || updateProduct.isPending;
  // Antes un error del backend no se mostraba y parecía que el botón no hacía nada.
  const saveError = apiErrorMessage(createProduct.error ?? updateProduct.error);

  // Duplicar: /products/new?from=<id> precarga el formulario con una copia.
  // No se crea nada hasta que el usuario guarde, así que cancelar no deja
  // productos basura.
  const duplicateFromId = searchParams.get('from');
  const duplicateSource = useMemo(() => {
    if (isEdit || !duplicateFromId) return undefined;
    const source = products?.find((p) => p.id === duplicateFromId);
    if (!source) return undefined;
    return {
      ...source,
      name: `${source.name} (copia)`,
      // El SKU es único en la base: sin sufijo, guardar fallaría.
      variants: source.variants?.map((v) => ({ ...v, sku: `${v.sku}-COPIA` })),
    };
  }, [isEdit, duplicateFromId, products]);

  const initialData = editingProduct ?? duplicateSource;

  const handleSave = (values: ProductFormValues) => {
    const variants: VariantInput[] =
      values.variants?.map((v) => ({
        name: v.name,
        sku: v.sku,
        stock: Number(v.stock),
        price: v.price ? Number(v.price) : Number(values.price),
        images: v.images || [],
      })) || [];

    // Campos de promoción vacíos viajan como null para poder quitarla.
    const hasDiscount = !!values.discountPrice && Number(values.discountPrice) > 0;

    const payload: ProductInput = {
      ...values,
      // Sin categoría o universo elegido el formulario trae "": como id de una
      // relación eso no existe, así que viaja como null (= sin asignar).
      categoryId: values.categoryId || null,
      universeId: values.universeId || null,
      price: Number(values.price),
      stock: Number(values.stock),
      images: values.images || [],
      variants,
      discountPrice: hasDiscount ? Number(values.discountPrice) : null,
      discountEndDate:
        hasDiscount && values.discountEndDate
          ? new Date(`${values.discountEndDate}T23:59:59`).toISOString()
          : null,
    };

    if (isEdit && editingProduct) {
      updateProduct.mutate(
        { id: editingProduct.id, ...payload },
        { onSuccess: () => navigate('/products') },
      );
    } else {
      createProduct.mutate(payload, { onSuccess: () => navigate('/products') });
    }
  };

  if ((isEdit || duplicateFromId) && isLoading) {
    return <div className="py-10 text-center text-muted-foreground">Cargando producto...</div>;
  }

  if (isEdit && !editingProduct) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="text-muted-foreground">No encontramos este producto.</p>
        <Button variant="outline" onClick={() => navigate('/products')}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Volver a productos
        </Button>
      </div>
    );
  }

  const title = isEdit ? 'Editar producto' : 'Nuevo producto';

  return (
    <div className="pb-10">
      {/* Barra de acciones: queda fija arriba mientras se edita. */}
      <div className="panel sticky top-2 z-20 mb-4 flex flex-wrap items-end gap-3 px-5 py-4 sm:top-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Link to="/products" className="hover:text-ink">
              Productos
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="truncate text-ink">{title}</span>
          </div>
          <h1 className="truncate font-serif text-3xl font-normal leading-[1.05] tracking-tight sm:text-[46px]">
            {editingProduct?.name || title}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/products')}
          disabled={saving}
          className="pill h-[46px] px-5 text-[15px] disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="submit"
          form={FORM_ID}
          disabled={saving}
          className="flex h-[46px] items-center gap-2 rounded-full bg-black px-[22px] text-[15px] font-medium text-white hover:bg-forest disabled:opacity-50"
        >
          {!isEdit && <Plus className="h-4 w-4" />}
          {saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear producto'}
        </button>
      </div>

      {saveError && (
        <div role="alert" className="mb-4 rounded-2xl border border-clay-line bg-clay-soft px-4 py-3 text-sm text-clay-ink">
          <strong>No se pudo guardar el producto.</strong> {saveError}
        </div>
      )}

      {duplicateSource && (
        <div className="mb-4 rounded-2xl border border-sage-line bg-sage-soft px-4 py-3 text-sm text-forest">
          Estás duplicando <strong>{products?.find((p) => p.id === duplicateFromId)?.name}</strong>.
          Ajusta el nombre y los SKU de las variantes antes de guardar. No se crea nada hasta que
          presiones "Crear producto".
        </div>
      )}

      <ProductForm
        formId={FORM_ID}
        initialData={initialData}
        onSubmit={handleSave}
        isLoading={saving}
      />
    </div>
  );
}
