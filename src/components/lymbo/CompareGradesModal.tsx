import React, { useEffect } from 'react';
import {
  Check,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Scale,
  ShoppingBag,
  X,
  XCircle,
} from 'lucide-react';
import type { OrderSummaryCartItem } from './OrderSummaryDrawer';

export interface EggGradeComparisonItem {
  id: string;
  name: string;
  shortLabel: string;
  categoryLabel: string;
  priceKes: number;
  unitLabel: string;
  imageUrl: string;
  imageAlt: string;
  yolkColor: string;
  yolkSwatchHex: string;
  eggSize: string;
  shelfLife: string;
  shellSpec: string;
  bestFor: string;
  stockCount: number;
  lowStockThreshold: number;
  stockUnitWord: string;
  actionKind: 'order_retail' | 'order_institution' | 'order_crate';
  defaultQty: number;
  notePreset?: string;
}

interface CompareGradesModalProps {
  isOpen: boolean;
  onClose: () => void;
  allEggGrades: EggGradeComparisonItem[];
  selectedIds: string[];
  onToggleGrade: (id: string) => void;
  onClearSelection: () => void;
  onAddSummaryItem: (item: Omit<OrderSummaryCartItem, 'quantity'>) => void;
  onOrderDirect: (item: EggGradeComparisonItem) => void;
}

export const CompareGradesModal: React.FC<CompareGradesModalProps> = ({
  isOpen,
  onClose,
  allEggGrades,
  selectedIds,
  onToggleGrade,
  onClearSelection,
  onAddSummaryItem,
  onOrderDirect,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectedGrades = allEggGrades.filter((g) => selectedIds.includes(g.id)).slice(0, 3);
  const maxReached = selectedIds.length >= 3;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-[2px] p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-grades-modal-title"
      data-testid="compare-grades-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-stone-200 rounded-2xl max-w-5xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-stone-200 flex items-start justify-between gap-4 bg-[#FAFAF6]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
              <Scale className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Side-by-Side Egg Grade Comparison</span>
            </div>
            <h2
              id="compare-grades-modal-title"
              className="font-display text-xl sm:text-2xl font-bold text-stone-900"
            >
              Compare Egg Grades (Up to 3)
            </h2>
            <p className="text-xs text-stone-600">
              Select up to three egg grades from our Mombasa cold-room catalog to compare yolk color, egg weight, and shelf life.
            </p>
          </div>

          <button
            type="button"
            aria-label="Close Compare Grades modal"
            data-testid="compare-grades-close"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-stone-300 text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Selector Strip */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-stone-200 bg-white space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-stone-700 tabular-nums">
              Selected Grades: <strong className="font-mono text-[#145A32]">{selectedGrades.length} / 3</strong>
            </span>
            {selectedGrades.length > 0 && (
              <button
                type="button"
                onClick={onClearSelection}
                className="text-xs font-semibold text-stone-500 hover:text-stone-900 underline"
              >
                Clear Selection
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Choose egg grades to compare">
            {allEggGrades.map((grade) => {
              const isSelected = selectedIds.includes(grade.id);
              const disabled = !isSelected && maxReached;
              return (
                <button
                  key={grade.id}
                  type="button"
                  disabled={disabled}
                  data-testid={`compare-modal-toggle-${grade.id}`}
                  aria-pressed={isSelected}
                  onClick={() => onToggleGrade(grade.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                    isSelected
                      ? 'bg-[#145A32] text-white border-[#145A32]'
                      : disabled
                      ? 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed'
                      : 'bg-white text-stone-700 border-stone-300 hover:border-[#145A32] hover:text-[#145A32]'
                  }`}
                >
                  {isSelected ? (
                    <Check className="w-3.5 h-3.5 text-[#F5B700] shrink-0" aria-hidden="true" />
                  ) : (
                    <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{grade.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Side-by-Side Comparison Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-white">
          {selectedGrades.length === 0 ? (
            <div className="border border-dashed border-stone-300 rounded-2xl p-10 text-center space-y-2 bg-[#FAFAF6]">
              <Scale className="w-8 h-8 text-[#145A32]/60 mx-auto" aria-hidden="true" />
              <h3 className="font-display text-base font-bold text-stone-900">
                Select egg grades above to compare
              </h3>
              <p className="text-xs text-stone-600 max-w-md mx-auto">
                Pick any 2 or 3 grades (such as Grade A Retail, Extra-Large LPO, or Kienyeji Free-Range) to inspect yolk color, size grading, and storage life side by side.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                data-testid="compare-grades-table"
                className="w-full min-w-[640px] border-collapse text-left text-xs"
              >
                <thead>
                  <tr className="border-b border-stone-200 align-top">
                    <th className="py-3 pr-4 w-40 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      Feature
                    </th>
                    {selectedGrades.map((grade) => (
                      <th
                        key={grade.id}
                        data-testid={`compare-column-${grade.id}`}
                        className="py-3 px-4 min-w-[200px] border-l border-stone-100"
                      >
                        <div className="space-y-2.5">
                          <div className="aspect-[16/10] w-full rounded-xl overflow-hidden bg-stone-100 border border-stone-200">
                            <img
                              src={grade.imageUrl}
                              alt={grade.imageAlt}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div>
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                              {grade.categoryLabel}
                            </div>
                            <div className="font-display text-sm font-bold text-stone-900 mt-0.5">
                              {grade.name}
                            </div>
                          </div>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-stone-100">
                  <tr>
                    <td className="py-3.5 pr-4 font-semibold text-stone-700">Price</td>
                    {selectedGrades.map((grade) => (
                      <td key={grade.id} className="py-3.5 px-4 border-l border-stone-100">
                        <span className="font-mono text-base font-bold text-[#145A32] tabular-nums">
                          KES {grade.priceKes.toLocaleString()}
                        </span>
                        <span className="text-stone-500 ml-1">{grade.unitLabel}</span>
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-3.5 pr-4 font-semibold text-stone-700">Yolk Color</td>
                    {selectedGrades.map((grade) => (
                      <td key={grade.id} className="py-3.5 px-4 border-l border-stone-100">
                        <div className="flex items-center gap-2 text-stone-900 font-medium">
                          <span
                            aria-hidden="true"
                            className="w-4 h-4 rounded border border-stone-300 shrink-0"
                            style={{ backgroundColor: grade.yolkSwatchHex }}
                          />
                          <span>{grade.yolkColor}</span>
                        </div>
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-3.5 pr-4 font-semibold text-stone-700">Size &amp; Weight</td>
                    {selectedGrades.map((grade) => (
                      <td key={grade.id} className="py-3.5 px-4 border-l border-stone-100 text-stone-800 font-medium">
                        {grade.eggSize}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-3.5 pr-4 font-semibold text-stone-700">Shelf Life</td>
                    {selectedGrades.map((grade) => (
                      <td key={grade.id} className="py-3.5 px-4 border-l border-stone-100 text-stone-800">
                        {grade.shelfLife}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-3.5 pr-4 font-semibold text-stone-700">Shell &amp; Quality</td>
                    {selectedGrades.map((grade) => (
                      <td key={grade.id} className="py-3.5 px-4 border-l border-stone-100 text-stone-600 leading-relaxed">
                        {grade.shellSpec}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-3.5 pr-4 font-semibold text-stone-700">Best Suited For</td>
                    {selectedGrades.map((grade) => (
                      <td key={grade.id} className="py-3.5 px-4 border-l border-stone-100 text-stone-600 leading-relaxed">
                        {grade.bestFor}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-3.5 pr-4 font-semibold text-stone-700">Availability</td>
                    {selectedGrades.map((grade) => {
                      const level =
                        grade.stockCount <= 0
                          ? 'red'
                          : grade.stockCount <= grade.lowStockThreshold
                          ? 'orange'
                          : 'green';
                      return (
                        <td key={grade.id} className="py-3.5 px-4 border-l border-stone-100">
                          {level === 'red' ? (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                              <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>Out of Stock</span>
                            </span>
                          ) : level === 'orange' ? (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-orange-700">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                Low Stock ({grade.stockCount} {grade.stockUnitWord})
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                In Stock ({grade.stockCount} {grade.stockUnitWord})
                              </span>
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  <tr>
                    <td className="py-4 pr-4 font-semibold text-stone-700">Quick Action</td>
                    {selectedGrades.map((grade) => (
                      <td key={grade.id} className="py-4 px-4 border-l border-stone-100">
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            disabled={grade.stockCount <= 0}
                            onClick={() => {
                              onAddSummaryItem({
                                id: grade.id,
                                name: grade.name,
                                categoryLabel: grade.categoryLabel,
                                unitLabel: grade.unitLabel,
                                unitPriceKes: grade.priceKes,
                              });
                              onClose();
                            }}
                            className="w-full min-h-[36px] px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] disabled:bg-stone-200 disabled:text-stone-500 text-white font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <ShoppingBag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Add to Summary</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onOrderDirect(grade);
                              onClose();
                            }}
                            className="w-full min-h-[34px] px-3 py-1.5 border border-stone-300 hover:border-[#145A32] text-stone-700 hover:text-[#145A32] font-semibold rounded-lg transition-colors whitespace-nowrap"
                          >
                            Load in Order Form
                          </button>
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
