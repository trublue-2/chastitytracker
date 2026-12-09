"use client";

import ImageViewer from "@/app/components/ImageViewer";
import { useState } from "react";
import BlockHeading from "@/app/components/BlockHeading";
import Link from "next/link";
import BackLink from "@/app/components/BackLink";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus, Pencil, Trash2, ArchiveRestore, Tags } from "lucide-react";
import Card from "@/app/components/Card";
import DeviceReferencesManager from "./DeviceReferencesManager";
import Button from "@/app/components/Button";
import PageTitle from "@/app/components/PageTitle";
import EmptyState from "@/app/components/EmptyState";
import Toggle from "@/app/components/Toggle";
import Badge from "@/app/components/Badge";
import ActionModal from "@/app/components/ActionModal";
import useToast from "@/app/hooks/useToast";
import DeviceForm from "./DeviceFormSheet";
import { parseApiErrorCode } from "@/lib/apiClient";
import { useApiError } from "@/app/hooks/useApiError";
import { LockClosedIcon } from "@/app/components/lockIcons";
import ReorderButtons from "@/app/components/ReorderButtons";
import { useListReorder, listOrderAt, type ListOrder } from "@/app/hooks/useListReorder";

export interface DeviceRow {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  purchasePrice: number | null;
  currency: string | null;
  categoryId: string | null;
  createdAt: string;
  archivedAt: string | null;
  entryCount: number;
  /** Verlangt eine Kontrolle mit diesem Gerät den handschriftlichen Code im Foto? */
  requireInspectionCode: boolean;
}

export interface CategoryOption {
  id: string;
  name: string;
  isBuiltIn: boolean;
}

interface Props {
  devices: DeviceRow[];
  categories?: CategoryOption[];
  /** Admin mode: managing another user's devices */
  userId?: string;
  username?: string;
  /** When true, render a link to category management. Set by server based on feature flag. */
  showCategoriesLink?: boolean;
  /** Kommt der Nutzer aus dem „Kategorie hat noch kein Gerät"-Hinweis, öffnet sich das Formular
   *  sofort mit dieser Kategorie. Ohne das landet er auf einer Liste und muss den Knopf suchen —
   *  genau die Reibung, an der das Onboarding heute abbricht (Issue #49). */
  initialCategoryId?: string;
  /** Darf der Betrachter die Kontroll-Code-Pflicht umstellen? Nur Keyholder/Admin — der Sub sieht den
   *  Schalter, kann ihn aber nicht bedienen (die Route weist es ebenfalls ab). */
  canEditInspectionCode?: boolean;
}

export default function DevicesClient({ devices: initialDevices, categories, userId, username, showCategoriesLink = false, canEditInspectionCode = false, initialCategoryId }: Props) {
  const t = useTranslations("devices");
  const tCommon = useTranslations("common");
  const apiError = useApiError();
  const router = useRouter();
  const toast = useToast();

  const [showArchived, setShowArchived] = useState(false);
  const [filterCategoryId, setFilterCategoryId] = useState<string | "all">("all");
  const [formMode, setFormMode] = useState<"closed" | "add" | "edit">(initialCategoryId ? "add" : "closed");
  // Die Vorwahl aus der URL gilt für GENAU diese eine Anlage. Bliebe sie stehen, öffnete ein Reload
  // das Formular erneut (für eine Kategorie, die inzwischen ein Gerät hat) und jede spätere Anlage
  // auf dieser Seite stünde still auf der alten Kategorie statt auf dem KG.
  const [presetCategoryId, setPresetCategoryId] = useState(initialCategoryId);
  const [editDevice, setEditDevice] = useState<DeviceRow | null>(null);
  const [deleteModal, setDeleteModal] = useState<DeviceRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const reorder = useListReorder("/api/devices/order", userId ? { userId } : {});

  const archiveFiltered = showArchived
    ? initialDevices
    : initialDevices.filter((d) => !d.archivedAt);
  const visibleDevices = filterCategoryId === "all"
    ? archiveFiltered
    : archiveFiltered.filter((d) => d.categoryId === filterCategoryId);
  const hasArchived = initialDevices.some((d) => d.archivedAt);
  const showFilter = (categories?.length ?? 0) > 1;

  // Group devices by category for the rendered list (only when filter = "all").
  type Group = { category: CategoryOption | null; devices: DeviceRow[] };
  const groupedByCategory: Group[] = (() => {
    if (filterCategoryId !== "all" || !categories || categories.length <= 1) {
      return [{ category: null, devices: visibleDevices }];
    }
    const groups: Group[] = categories
      .map((c): Group => ({ category: c, devices: visibleDevices.filter((d) => d.categoryId === c.id) }))
      .filter((g) => g.devices.length > 0);
    const orphans = visibleDevices.filter((d) => !d.categoryId);
    if (orphans.length > 0) groups.push({ category: null, devices: orphans });
    return groups;
  })();

  function openAdd() {
    setEditDevice(null);
    setFormMode("add");
  }

  function openEdit(device: DeviceRow) {
    setEditDevice(device);
    setFormMode("edit");
  }

  function closeForm() {
    setFormMode("closed");
    setEditDevice(null);
    // Verbraucht: die URL trägt sie zwar weiter, aber sie darf weder das Formular erneut öffnen noch
    // die nächste Anlage vorbelegen.
    setPresetCategoryId(undefined);
  }

  function handleSaved() {
    closeForm();
    router.refresh();
  }

  async function handleDelete() {
    if (!deleteModal) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/devices/${deleteModal.id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error(apiError(await parseApiErrorCode(res)));
        setDeleting(false);
        return;
      }
      const result = await res.json();
      toast.success(result.deleted ? t("deleted") : t("archived"));
      setDeleteModal(null);
      setDeleting(false);
      router.refresh();
    } catch {
      toast.error(tCommon("networkError"));
      setDeleting(false);
    }
  }

  async function handleRestore(device: DeviceRow) {
    try {
      const res = await fetch(`/api/devices/${device.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore" }),
      });
      if (!res.ok) {
        toast.error(apiError(await parseApiErrorCode(res)));
        return;
      }
      toast.success(t("restored"));
      router.refresh();
    } catch {
      toast.error(tCommon("networkError"));
    }
  }

  const title = username ? t("titleAdmin", { username }) : t("title");

  // ── Inline form view (add/edit) ──
  if (formMode !== "closed") {
    return (
      <>
        <BackLink onClick={closeForm}>{title}</BackLink>
        <div className="mt-4">
          <DeviceForm
            onClose={closeForm}
            onSaved={handleSaved}
            device={editDevice}
            categories={categories}
            initialCategoryId={presetCategoryId}
            userId={userId}
            canEditInspectionCode={canEditInspectionCode}
          />
        </div>
      </>
    );
  }

  // ── Device list view ──
  const categoriesHref = userId
    ? `/admin/users/${userId}/categories`
    : "/dashboard/categories";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <PageTitle title={title} subjectId={userId} />
        <Button variant="primary" size="sm" onClick={openAdd} icon={<Plus size={16} />}>
          {t("addDevice")}
        </Button>
      </div>

      {showCategoriesLink && (
        <Link
          href={categoriesHref}
          className="flex items-center gap-2 text-sm text-foreground-muted hover:text-foreground transition px-1"
        >
          <Tags size={14} className="text-foreground-faint" />
          <span>{t("manageCategories")}</span>
        </Link>
      )}

      {/* Category filter chips */}
      {showFilter && (
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          <FilterChip
            label={t("filterAll")}
            active={filterCategoryId === "all"}
            onClick={() => setFilterCategoryId("all")}
          />
          {categories!.map((c) => (
            <FilterChip
              key={c.id}
              label={c.name}
              active={filterCategoryId === c.id}
              onClick={() => setFilterCategoryId(c.id)}
            />
          ))}
        </div>
      )}

      {/* Archived toggle */}
      {hasArchived && (
        <Toggle
          label={t("showArchived")}
          checked={showArchived}
          onChange={setShowArchived}
        />
      )}

      {/* Device list — grouped by category when filter = all and >1 category */}
      {visibleDevices.length === 0 ? (
        <EmptyState
          icon={<LockClosedIcon size={40} />}
          title={t("empty")}
          description={t("emptyDescription")}
          action={{ label: t("addDevice"), onClick: openAdd }}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {groupedByCategory.map((group) => {
            const orderIds = activeIdsByCategory(group.devices);
            return (
            <div key={group.category?.id ?? "none"} className="flex flex-col gap-2">
              {group.category && (
                <BlockHeading as="h2" className="px-1">
                  {group.category.name}
                </BlockHeading>
              )}
              <div className="flex flex-col gap-3">
                {group.devices.map((device) => (
                  <DeviceCard
                    key={device.id}
                    device={device}
                    order={listOrderAt(reorder, orderIds.get(device.categoryId) ?? [], device.id, { categoryId: device.categoryId })}
                    onEdit={() => openEdit(device)}
                    onDelete={() => setDeleteModal(device)}
                    onRestore={() => handleRestore(device)}
                  />
                ))}
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Delete/Archive confirmation */}
      <ActionModal
        open={!!deleteModal}
        onClose={() => setDeleteModal(null)}
        title={deleteModal?.entryCount ? t("archive") : tCommon("delete")}
        icon={<Trash2 size={20} className="text-warn" />}
        iconBg="var(--color-warn-bg)"
      >
        <p className="text-sm text-foreground-muted">
          {deleteModal?.entryCount
            ? t("archiveConfirm")
            : t("deleteConfirm")}
        </p>
        <div className="flex gap-3 pt-2">
          <Button variant="secondary" fullWidth onClick={() => setDeleteModal(null)}>
            {tCommon("cancel")}
          </Button>
          <Button variant="danger" fullWidth loading={deleting} onClick={handleDelete}>
            {deleteModal?.entryCount ? t("archive") : tCommon("delete")}
          </Button>
        </div>
      </ActionModal>
    </div>
  );
}

/* ── Device Card ─────────────────────────────────────────────────────────── */

/** Die Pfeil-Reihenfolgen einer angezeigten Gruppe: je Kategorie die AKTIVEN Geräte — deren oberstes
 *  wählen die Erfassungs-Formulare vor (#120). Je Kategorie und nicht je Gruppe, weil eine Gruppe
 *  ohne Kategorie-Überschrift (Filter, nur eine Kategorie) auch Geräte ohne Kategorie mitführt.
 *  Archivierte stehen ohnehin am Ende und tauchen in keiner Auswahl auf. */
function activeIdsByCategory(devices: DeviceRow[]): Map<string | null, string[]> {
  const m = new Map<string | null, string[]>();
  for (const d of devices) {
    if (d.archivedAt) continue;
    const ids = m.get(d.categoryId) ?? [];
    ids.push(d.id);
    m.set(d.categoryId, ids);
  }
  return m;
}

function DeviceCard({
  device,
  order,
  onEdit,
  onDelete,
  onRestore,
}: {
  device: DeviceRow;
  order?: ListOrder;
  onEdit: () => void;
  onDelete: () => void;
  onRestore: () => void;
}) {
  const t = useTranslations("devices");
  const isArchived = !!device.archivedAt;

  return (
    <Card padding="none" variant={isArchived ? "outlined" : "default"}>
      <div className={`flex gap-4 p-4 ${isArchived ? "opacity-60" : ""}`}>
        {/* Thumbnail */}
        {/* Antippen zeigt das Bild gross — dasselbe Bauteil wie an Kontroll- und Trage-Fotos. Ein
            Gerätebild ist oft der einzige Weg, Modell und Zustand wiederzuerkennen, und im
            Briefmarken-Format geht genau das verloren. */}
        <div className="w-16 h-16 rounded-xl bg-surface-raised flex items-center justify-center flex-shrink-0 overflow-hidden">
          {device.imageUrl ? (
            <ImageViewer
              src={device.imageUrl}
              alt={device.name}
              width={64}
              height={64}
              className="object-cover"
              modalTitle={device.name}
            />
          ) : (
            <LockClosedIcon size={24} className="text-foreground-faint" />
          )}
        </div>

        {/* Info */}
        <div className="flex flex-col flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-foreground truncate">{device.name}</span>
            {isArchived && <Badge variant="neutral" label={t("archivedBadge")} size="sm" />}
          </div>
          {device.description && (
            <p className="text-xs text-foreground-muted line-clamp-2 mt-0.5">{device.description}</p>
          )}
          <div className="flex items-center gap-3 mt-1.5 text-xs text-foreground-faint">
            {device.purchasePrice != null && device.currency && (
              <span>{device.purchasePrice} {device.currency}</span>
            )}
            <span>{t("sessions", { count: device.entryCount })}</span>
          </div>
        </div>

        {/* Actions */}
        {order && (
          <ReorderButtons {...order} upLabel={t("moveUp")} downLabel={t("moveDown")} />
        )}
        <div className="flex flex-col gap-1 flex-shrink-0">
          {isArchived ? (
            <button
              type="button"
              onClick={onRestore}
              className="p-2 rounded-lg text-foreground-muted hover:text-foreground transition-colors"
              aria-label={t("restore")}
            >
              <ArchiveRestore size={16} />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onEdit}
                className="p-2 rounded-lg text-foreground-muted hover:text-foreground transition-colors"
                aria-label={t("editDevice")}
              >
                <Pencil size={16} />
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="p-2 rounded-lg text-foreground-muted hover:text-warn transition-colors"
                aria-label={device.entryCount ? t("archive") : t("deleteDevice")}
              >
                <Trash2 size={16} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Kuratierte Referenzfotos für die Geräte-Erkennung (nur aktive Geräte) */}
      {!isArchived && <DeviceReferencesManager deviceId={device.id} />}
    </Card>
  );
}

function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 px-3 py-1.5 rounded-full text-sm font-medium border transition ${
        active
          ? "bg-foreground text-background border-foreground"
          : "bg-surface text-foreground-muted border-border hover:border-foreground-muted"
      }`}
    >
      {label}
    </button>
  );
}

