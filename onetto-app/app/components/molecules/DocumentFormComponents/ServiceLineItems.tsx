import { DocumentDates, ServiceLineItem } from "@/app/types";
import { ChevronDown, ChevronUp, Edit, Plus, Trash2 } from "lucide-react";
import React from "react";
import AddLineItemModal from "./AddLineItemModal";
import { formatCurrency } from "@/shared/utils";
import {
  DocumentDateError,
  DocumentLineItemsError,
} from "@/shared/DocumentErrorsTypes";

interface ServiceLineItemsProps {
  hydratedLineItems?: ServiceLineItem[];
  hydratedDocumentDates: DocumentDates;
  onLineItemsChange: (lineItems: ServiceLineItem[]) => void;
  onDocumentDatesChange: (dates: DocumentDates) => void;
  documentDateErrors?: DocumentDateError;
  documentLineItemsErrors?: DocumentLineItemsError;
  disabled?: boolean;
  editorLayout?: boolean;
}
function ServiceLineItems({
  hydratedLineItems,
  hydratedDocumentDates,
  onLineItemsChange,
  onDocumentDatesChange,
  documentDateErrors,
  documentLineItemsErrors,
  disabled = false,
  editorLayout = false,
}: ServiceLineItemsProps) {
  const lineItems = hydratedLineItems ?? [];

  const [isModalVisible, setIsModalVisible] = React.useState(false);

  function handleDocumentDatesChange(e: React.ChangeEvent<HTMLInputElement>) {
    const { name, value } = e.target;
    onDocumentDatesChange({ ...hydratedDocumentDates, [name]: value });
  }

  const [lineItemToModify, setLineItemToModify] = React.useState<{
    item: ServiceLineItem | null;
    index: number | null;
  } | null>(null);

  function handleOnCloseModal() {
    setIsModalVisible(false);
    setLineItemToModify(null);
  }

  function handleOnAddLineItem(lineItem: ServiceLineItem) {
    setIsModalVisible(false);
    onLineItemsChange([...lineItems, lineItem]);
  }

  function handleOnEditLineItem(lineItem: ServiceLineItem, index: number) {
    const newLineItems = [...lineItems];
    newLineItems[index] = lineItem;
    onLineItemsChange(newLineItems);

    setLineItemToModify(null);
    setIsModalVisible(false);
  }

  function deleteLineItem(index: number) {
    const newLineItems = [...lineItems];
    newLineItems.splice(index, 1);
    onLineItemsChange(newLineItems);
  }

  function renderQuickInput(
    lineItem: ServiceLineItem,
    index: number,
    field: "quantity" | "unitPrice" | "taxRate",
    fullWidth = false,
  ) {
    const labels = {
      quantity: `Quantité de la ligne ${index + 1}`,
      unitPrice: `Prix unitaire hors taxe de la ligne ${index + 1} en euros`,
      taxRate: `TVA de la ligne ${index + 1} en pourcentage`,
    };
    const widths = { quantity: "w-16", unitPrice: "w-[5.75rem]", taxRate: "w-[4.5rem]" };
    const min = field === "quantity" ? 1 : 0;
    const max = field === "taxRate" ? 100 : Infinity;
    const value = lineItem[field];

    function update(next: number) {
      if (disabled || !Number.isFinite(next) || next < min || next > max) return;
      if (field === "quantity" && !Number.isInteger(next)) return;
      onLineItemsChange(lineItems.map((item, i) =>
        i === index ? { ...item, [field]: next } : item,
      ));
    }

    function adjust(delta: number) {
      const next = (Math.round(value * 100) + delta * 100) / 100;
      update(Math.min(max, Math.max(min, next)));
    }

    return (
      <span className={`inline-flex shrink-0 items-center gap-1 align-middle ${fullWidth ? "h-12 w-full" : widths[field]}`}>
        <span className="grid w-6 shrink-0 grid-rows-2 self-stretch">
          {[1, -1].map((delta) => {
            const Icon = delta > 0 ? ChevronUp : ChevronDown;
            return (
              <button
                key={delta}
                type="button"
                disabled={disabled || (delta > 0 ? value >= max : value <= min)}
                aria-label={`${delta > 0 ? "Augmenter" : "Diminuer"} · ${labels[field]}`}
                onClick={() => adjust(delta)}
                className="grid min-h-5 place-items-center rounded-md text-ui-primary hover:bg-ui-primary-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ui-primary disabled:text-ui-secondary disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <Icon size={15} aria-hidden="true" />
              </button>
            );
          })}
        </span>
        <input
          type="number"
          inputMode={field === "quantity" ? "numeric" : "decimal"}
          min={min}
          max={field === "taxRate" ? max : undefined}
          step={field === "quantity" ? 1 : "0.01"}
          value={value}
          disabled={disabled}
          onChange={(event) => update(event.target.valueAsNumber)}
          onKeyDown={(event) => {
            if (event.key === "-") event.preventDefault();
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              adjust(event.key === "ArrowUp" ? 1 : -1);
            }
          }}
          aria-label={labels[field]}
          className="quick-line-input h-8 min-w-0 flex-1 rounded-lg border border-ui-control bg-ui-surface text-center shadow-ui-card focus:border-ui-primary focus:ring-2 focus:ring-ui-primary/15 max-md:h-11 text-sm text-ui-text disabled:opacity-50"
        />
      </span>
    );
  }

  function renderActions(lineItem: ServiceLineItem, index: number) {
    return (
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          disabled={disabled}
          aria-label={`Modifier tous les détails de la ligne ${index + 1}`}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ui-primary hover:bg-ui-primary-soft focus-visible:outline-2 focus-visible:outline-ui-primary disabled:opacity-50"
          onClick={() => {
            setLineItemToModify({ item: lineItem, index });
            setIsModalVisible(true);
          }}
        >
          <Edit size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Supprimer la ligne ${index + 1}`}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ui-danger hover:bg-ui-danger-soft focus-visible:outline-2 focus-visible:outline-ui-danger disabled:opacity-50"
          onClick={() => deleteLineItem(index)}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <>
      <AddLineItemModal
        isVisible={!disabled && isModalVisible}
        onClose={handleOnCloseModal}
        onAddLineItem={handleOnAddLineItem}
        lineItemToModify={lineItemToModify}
        onEditLineItem={handleOnEditLineItem}
      />
      <div data-document-section className={editorLayout ? "rounded-ui-card border border-ui-border bg-ui-surface p-5 shadow-ui-card" : "mb-6 rounded-md border border-gray-200 p-4"}>
        <div
          className={disabled ? "opacity-50 pointer-events-none" : undefined}
        >
          <header className={editorLayout ? "mb-5" : "mb-10"}>
            <div className="flex items-center gap-4 w-full md:w-fit">
              <div className={editorLayout ? "flex h-9 w-9 items-center justify-center rounded-ui-control bg-ui-primary-soft font-title font-semibold text-ui-primary" : "flex h-10 w-10 items-center justify-center rounded-full bg-primary font-title font-semibold text-white"}>
                <span>02</span>
              </div>
              <h2 className="text-lg font-title font-semibold mb-1">
                {editorLayout ? "Articles" : "Détails du service"}
              </h2>
            </div>
          </header>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[752px] table-fixed border-collapse text-left text-xs text-ui-text">
              <colgroup>
                <col className="w-[20%]" />
                <col className="w-[11%]" />
                <col className="w-[19%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[11%]" />
              </colgroup>
              <thead className="border-b border-ui-border text-ui-secondary">
                <tr>
                  {["Description", "Quantité", "Prix unitaire", "TVA", "Total HT", "Total TTC", "Actions"].map((label) => (
                    <th key={label} scope="col" className="px-1.5 pb-3 font-semibold whitespace-nowrap">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lineItems.map((lineItem, index) => {
                  const totalHT = lineItem.unitPrice * lineItem.quantity;
                  const totalTTC = totalHT + totalHT * (lineItem.taxRate / 100);
                  return (
                    <tr key={index} className="border-b border-ui-border align-middle">
                      <td className="break-words px-1.5 py-3 font-semibold">{lineItem.description}</td>
                      <td className="px-1.5 py-3">{renderQuickInput(lineItem, index, "quantity")}</td>
                      <td className="px-1.5 py-3">
                        <div className="flex items-center gap-1">
                          {renderQuickInput(lineItem, index, "unitPrice")}
                          <span className="min-w-0 break-words text-[11px] leading-tight text-ui-secondary">€ / {lineItem.unit}</span>
                        </div>
                      </td>
                      <td className="px-1.5 py-3">
                        <div className="flex items-center gap-1">
                          {renderQuickInput(lineItem, index, "taxRate")}
                          <span className="text-ui-secondary">%</span>
                        </div>
                      </td>
                      <td className="px-1.5 py-3 whitespace-nowrap">{formatCurrency(totalHT)}</td>
                      <td className="px-1.5 py-3 font-semibold whitespace-nowrap">{formatCurrency(totalTTC)}</td>
                      <td className="px-1.5 py-3">{renderActions(lineItem, index)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            {lineItems.map((lineItem, index) => {
              const totalHT = lineItem.unitPrice * lineItem.quantity;
              const totalTTC = totalHT + totalHT * (lineItem.taxRate / 100);
              return (
                <article key={index} className="rounded-ui-control border border-ui-border bg-ui-surface p-3.5 sm:p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 break-words text-sm font-semibold text-ui-text">{lineItem.description}</h3>
                    {renderActions(lineItem, index)}
                  </div>
                  <div className="mt-3 grid grid-cols-[4rem_minmax(0,1fr)_4.5rem] max-[380px]:grid-cols-2 gap-2 sm:max-w-sm">
                    <div className="min-w-0 text-[11px] font-medium text-ui-secondary">
                      Qté
                      <span className="mt-1 block">{renderQuickInput(lineItem, index, "quantity", true)}</span>
                    </div>
                    <div className="min-w-0 text-[11px] font-medium text-ui-secondary max-[380px]:order-last max-[380px]:col-span-2">
                      <span className="block truncate" title={`Prix HT / ${lineItem.unit || "unité"}`}>Prix HT / {lineItem.unit || "unité"}</span>
                      <span className="mt-1 block">{renderQuickInput(lineItem, index, "unitPrice", true)}</span>
                    </div>
                    <div className="min-w-0 text-[11px] font-medium text-ui-secondary">
                      TVA %
                      <span className="mt-1 block">{renderQuickInput(lineItem, index, "taxRate", true)}</span>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="text-ui-secondary">Total HT <strong className="ml-1 font-medium text-ui-text">{formatCurrency(totalHT)}</strong></span>
                    <span className="font-medium text-ui-text">TTC <strong className="ml-1 text-sm font-semibold">{formatCurrency(totalTTC)}</strong></span>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="mt-4 flex justify-center md:justify-end">
            <button
              type="button"
              disabled={disabled}
              className="flex items-center gap-2 text-sm font-medium text-primary transition-colors hover:text-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => {
                setLineItemToModify(null);
                setIsModalVisible(true);
              }}
            >
              <Plus size={16} />
              <span>{editorLayout ? "Ajouter une ligne" : "Ajouter un service"}</span>
            </button>
          </div>
        </div>
        <div className={editorLayout ? "mt-5 flex justify-end pt-5" : "mt-10 flex justify-end gap-4"}>
          <div className={editorLayout ? "flex w-full max-w-64 flex-col rounded-ui-control bg-ui-subtle p-4" : "bg-primary/10 p-5 rounded-md flex flex-col items-center gap-5 w-full max-w-100 mx-auto md:mx-0"}>
            <div className="flex flex-col gap-2 w-full">
              <label htmlFor="document-due-date" className="uppercase text-xs font-semibold tracking-wide text-primary/80">
                Date d&apos;échéance
              </label>
              <input
                type="date"
                name="dueDate"
                id="document-due-date"
                value={hydratedDocumentDates.dueDate.slice(0, 10)}
                onChange={handleDocumentDatesChange}
                className={editorLayout ? "rounded-ui-control border border-ui-control bg-ui-surface p-2 text-sm font-medium text-ui-text focus:outline-none focus:ring-2 focus:ring-ui-primary" : "bg-primary/20 rounded-md p-2 text-sm font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-opacity-50"}
              />
              {documentDateErrors && documentDateErrors.dueDate && (
                <ul>
                  {documentDateErrors.dueDate.map((error, index) => (
                    <li key={index}>
                      <span className="text-red-500">
                        {error}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
        {documentLineItemsErrors && documentLineItemsErrors.general && (
          <ul>
            {documentLineItemsErrors.general.map((error, index) => (
              <li key={index}>
                <span className="text-red-500">
                  {error}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

export default ServiceLineItems;
