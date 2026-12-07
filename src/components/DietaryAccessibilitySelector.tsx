'use client';

import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Search,
  Check,
  Lock,
  Sparkles,
  Utensils,
  ShieldAlert,
  Accessibility,
  X,
} from 'lucide-react';
import {
  ACCESSIBILITY_PREFERENCE_OPTIONS,
  DIETARY_PREFERENCE_OPTIONS,
  DIETARY_RESTRICTION_OPTIONS,
  FOOD_PREFERENCE_OPTIONS,
  DietaryAccessibilityPreferences,
} from '@/lib/dietary-accessibility';

interface SectionConfig {
  key: 'dietaryPreferences' | 'dietaryRestrictions' | 'foodPreferences' | 'accessibilityPreferences';
  title: string;
  subtitle: string;
  options: readonly string[];
  icon: React.ComponentType<{ className?: string }>;
  isPrivate?: boolean;
}

const SECTIONS: SectionConfig[] = [
  {
    key: 'dietaryPreferences',
    title: 'Dietary Preferences',
    subtitle: 'Indian dietary styles (Satvik, Jain, Veg, etc.)',
    options: DIETARY_PREFERENCE_OPTIONS,
    icon: Utensils,
  },
  {
    key: 'dietaryRestrictions',
    title: 'Dietary Restrictions & Allergies',
    subtitle: 'Private allergy & intolerance settings',
    options: DIETARY_RESTRICTION_OPTIONS,
    icon: ShieldAlert,
    isPrivate: true,
  },
  {
    key: 'foodPreferences',
    title: 'Food & Cuisine Preferences',
    subtitle: 'Regional cuisines, temple prasadam & meal styles',
    options: FOOD_PREFERENCE_OPTIONS,
    icon: Utensils,
  },
  {
    key: 'accessibilityPreferences',
    title: 'Accessibility Preferences',
    subtitle: 'Mobility, lifts, rest breaks & elderly assistance',
    options: ACCESSIBILITY_PREFERENCE_OPTIONS,
    icon: Accessibility,
  },
];

interface DietaryAccessibilitySelectorProps {
  value: DietaryAccessibilityPreferences;
  onChange: (next: DietaryAccessibilityPreferences) => void;
  noteInputId?: string;
  compact?: boolean;
}

export const DietaryAccessibilitySelector: React.FC<DietaryAccessibilitySelectorProps> = ({
  value,
  onChange,
  noteInputId = 'pref-accessibility',
  compact = false,
}) => {
  const [openSection, setOpenSection] = useState<SectionConfig['key'] | null>(
    compact ? null : 'dietaryPreferences'
  );
  const [searchTerms, setSearchTerms] = useState<Record<string, string>>({});

  const toggleOption = (
    key: SectionConfig['key'],
    option: string
  ) => {
    const current = value[key];
    const exists = current.includes(option);
    const nextList = exists
      ? current.filter(item => item !== option)
      : [...current, option];
    onChange({
      ...value,
      [key]: nextList,
    });
  };

  const totalSelected = useMemo(
    () =>
      value.dietaryPreferences.length +
      value.dietaryRestrictions.length +
      value.foodPreferences.length +
      value.accessibilityPreferences.length,
    [value]
  );

  return (
    <div className="space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">
          Accessibility &amp; Dietary Preferences ({totalSelected} selected)
        </span>
        {totalSelected > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#0B3528] text-[10px] font-bold">
            Active
          </span>
        )}
      </div>

      {/* Searchable Multi-Select Dropdown Sections */}
      <div className="space-y-2">
        {SECTIONS.map(section => {
          const isOpen = openSection === section.key;
          const selected = value[section.key];
          const query = (searchTerms[section.key] || '').trim().toLowerCase();
          const filteredOptions = section.options.filter(opt =>
            !query ? true : opt.toLowerCase().includes(query)
          );
          const Icon = section.icon;

          return (
            <div
              key={section.key}
              className="rounded-2xl border border-[#dfd2ba] bg-white overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setOpenSection(isOpen ? null : section.key)}
                aria-expanded={isOpen}
                className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#FAF6ED]/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-xl bg-emerald-50 text-[#0B3528] flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-black text-[#0B3528] text-xs truncate">
                        {section.title}
                      </span>
                      {section.isPrivate && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[9px] font-bold text-amber-900 shrink-0">
                          <Lock className="w-2.5 h-2.5" />
                          <span>Private</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-gray-500 truncate">{section.subtitle}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {selected.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#0B3528] text-white text-[10px] font-black">
                      {selected.length}
                    </span>
                  )}
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-gray-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-gray-500" />
                  )}
                </div>
              </button>

              {/* Selected Pills Preview when collapsed */}
              {!isOpen && selected.length > 0 && (
                <div className="px-3 pb-2.5 flex flex-wrap gap-1">
                  {selected.map(item => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-[#0B3528]"
                    >
                      <span>{item}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${item}`}
                        onClick={() => toggleOption(section.key, item)}
                        className="text-emerald-700 hover:text-rose-600"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Expanded Searchable Multi-Select List */}
              {isOpen && (
                <div className="px-3 pb-3 pt-1 border-t border-[#efe6d4] space-y-2 bg-[#FFFDF9]">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchTerms[section.key] || ''}
                      onChange={e =>
                        setSearchTerms(prev => ({ ...prev, [section.key]: e.target.value }))
                      }
                      placeholder={`Search ${section.title.toLowerCase()}...`}
                      aria-label={`Search ${section.title}`}
                      className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-[#dfd2ba] bg-white text-xs font-medium focus:ring-2 focus:ring-[#0B3528] focus:outline-hidden"
                    />
                    {searchTerms[section.key] && (
                      <button
                        type="button"
                        onClick={() =>
                          setSearchTerms(prev => ({ ...prev, [section.key]: '' }))
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {filteredOptions.length === 0 ? (
                      <p className="text-[11px] text-gray-500 py-2 col-span-full text-center">
                        No matching options found. Use custom note below.
                      </p>
                    ) : (
                      filteredOptions.map(opt => {
                        const isChecked = selected.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => toggleOption(section.key, opt)}
                            className={`px-2.5 py-2 rounded-xl border text-left text-[11px] font-bold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                              isChecked
                                ? 'bg-[#0B3528] text-white border-[#0B3528]'
                                : 'bg-white text-gray-800 border-[#e2d5bd] hover:bg-[#FAF6ED]'
                            }`}
                          >
                            <span className="truncate">{opt}</span>
                            <span
                              className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                                isChecked
                                  ? 'bg-emerald-400 text-[#0B3528]'
                                  : 'border border-gray-300 bg-white'
                              }`}
                            >
                              {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Custom Allergy / Restriction input inside Dietary Restrictions */}
                  {section.key === 'dietaryRestrictions' && (
                    <div className="pt-1">
                      <label
                        htmlFor={`${noteInputId}-allergy`}
                        className="block text-[10px] font-bold text-amber-900 mb-1"
                      >
                        Other / Custom Allergy or Medical Food Restriction (Private)
                      </label>
                      <input
                        id={`${noteInputId}-allergy`}
                        type="text"
                        value={value.customAllergyNote}
                        onChange={e =>
                          onChange({ ...value, customAllergyNote: e.target.value })
                        }
                        placeholder="e.g. Sesame allergy, low sodium, diabetic meal..."
                        className="w-full px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50/40 text-xs font-medium"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Custom Accessibility / Dietary Note (Other) */}
      <div>
        <label
          htmlFor={noteInputId}
          className="block text-[10px] font-bold text-gray-500 uppercase mb-1"
        >
          Other / Custom Accessibility &amp; Dietary Note
        </label>
        <input
          id={noteInputId}
          name="accessibilityNotes"
          type="text"
          value={value.customAccessibilityNote}
          onChange={e =>
            onChange({ ...value, customAccessibilityNote: e.target.value })
          }
          placeholder="e.g. Prefer ground-floor room, Hindi/Telugu support..."
          className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white text-xs"
        />
      </div>

      {/* AI Assistant Authorization Toggle */}
      <label className="flex items-start gap-2.5 p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#e2d5bd] cursor-pointer">
        <input
          type="checkbox"
          checked={value.shareWithAiAssistant}
          onChange={e =>
            onChange({ ...value, shareWithAiAssistant: e.target.checked })
          }
          className="mt-0.5 accent-[#0B3528] shrink-0"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1 font-black text-[#0B3528] text-[11px]">
            <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>Share preferences with AI Travel Assistant</span>
          </div>
          <p className="text-[10px] text-gray-600 leading-snug mt-0.5">
            When enabled, AI Travel Assistant tailors itineraries, food, and stay suggestions. Sensitive allergy notes remain private to your profile.
          </p>
        </div>
      </label>
    </div>
  );
};
