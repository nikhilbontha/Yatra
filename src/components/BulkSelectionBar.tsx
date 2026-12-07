'use client';

import React, { useState } from 'react';
import { CheckSquare, Square, Trash2, Edit3, X } from 'lucide-react';

interface BulkSelectionBarProps {
  totalCount: number;
  selectedCount: number;
  selectionMode: boolean;
  onToggleSelectionMode: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onBulkDelete?: () => Promise<void> | void;
  modifyLabel?: string;
  modifyOptions?: { label: string; value: string }[];
  onBulkModify?: (value: string) => Promise<void> | void;
}

/**
 * Reusable Select / Select All + Bulk Modify & Bulk Delete toolbar for Stay, Documents, Tickets, and Budget views.
 */
export const BulkSelectionBar: React.FC<BulkSelectionBarProps> = ({
  totalCount,
  selectedCount,
  selectionMode,
  onToggleSelectionMode,
  onSelectAll,
  onClearSelection,
  onBulkDelete,
  modifyLabel = 'Update',
  modifyOptions = [],
  onBulkModify,
}) => {
  const [modifyVal, setModifyVal] = useState(modifyOptions[0]?.value || '');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isWorking, setIsWorking] = useState(false);

  if (totalCount === 0) return null;

  const allSelected = selectedCount > 0 && selectedCount >= totalCount;

  if (!selectionMode) {
    return (
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onToggleSelectionMode}
          className="px-3 py-1.5 rounded-full bg-white border border-[#e2d5bd] hover:border-[#0F5B44] text-[#0F5B44] text-[11px] font-bold inline-flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
        >
          <CheckSquare className="w-3.5 h-3.5" />
          <span>Select</span>
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-[#FFFDF9] border border-[#0F5B44]/30 p-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2 animate-in fade-in duration-150">
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={allSelected ? onClearSelection : onSelectAll}
          className="px-3 py-1.5 rounded-xl bg-[#0F5B44] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          {allSelected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
          <span>{allSelected ? 'Deselect All' : `Select All (${totalCount})`}</span>
        </button>

        <span className="text-[11px] font-black text-[#0F5B44] px-2">
          {selectedCount} selected
        </span>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {selectedCount > 0 && onBulkModify && modifyOptions.length > 0 && (
          <div className="flex items-center gap-1">
            <select
              value={modifyVal || modifyOptions[0]?.value || ''}
              onChange={(e) => setModifyVal(e.target.value)}
              aria-label={`Bulk modify ${modifyLabel}`}
              className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-[11px] font-bold text-gray-800 outline-none focus:border-[#0F5B44]"
            >
              {modifyOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isWorking}
              onClick={async () => {
                setIsWorking(true);
                try {
                  await onBulkModify(modifyVal || modifyOptions[0]?.value || '');
                } finally {
                  setIsWorking(false);
                }
              }}
              className="px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
            >
              <Edit3 className="w-3 h-3" />
              <span>Modify</span>
            </button>
          </div>
        )}

        {selectedCount > 0 && onBulkDelete && (
          confirmingDelete ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isWorking}
                onClick={async () => {
                  setIsWorking(true);
                  try {
                    await onBulkDelete();
                    setConfirmingDelete(false);
                  } finally {
                    setIsWorking(false);
                  }
                }}
                className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
              >
                Confirm Delete ({selectedCount})
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="px-2 py-1.5 rounded-xl bg-gray-100 text-gray-700 text-[11px] font-bold cursor-pointer"
              >
                No
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Delete ({selectedCount})</span>
            </button>
          )
        )}

        <button
          type="button"
          onClick={() => {
            setConfirmingDelete(false);
            onToggleSelectionMode();
          }}
          className="px-2.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <X className="w-3 h-3" />
          <span>Done</span>
        </button>
      </div>
    </div>
  );
};
