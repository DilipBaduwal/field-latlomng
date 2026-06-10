import { useEffect, useMemo, useState } from "react";
import {
  Search,
  MapPin,
  X,
  ChevronRight,
  Loader2,
  AlertCircle,
  ChevronDown,
  Check,
} from "lucide-react";
import { supabase } from "../lib/supabase";

interface Market {
  BASE_GOI_MARKET_ID: string;
  BASE_GOI_MARKET_NAME: string | null;
  STATE: string | null;
  DISTRICT_NAME: string | null;
  SUB_DISTRICT: string | null;
  BASE_GOI_POP_GROUP: string | null;
  LATITUDE: number | null;
  LONGITUDE: number | null;
}

type FilterKey =
  | "STATE"
  | "DISTRICT_NAME"
  | "SUB_DISTRICT"
  | "BASE_GOI_MARKET_NAME"
  | "BASE_GOI_MARKET_ID"
  | "BASE_GOI_POP_GROUP";

const FILTERS: { id: FilterKey; label: string }[] = [
  { id: "STATE", label: "State" },
  { id: "DISTRICT_NAME", label: "District" },
  { id: "SUB_DISTRICT", label: "Sub District" },
  { id: "BASE_GOI_MARKET_NAME", label: "Market Name" },
  { id: "BASE_GOI_MARKET_ID", label: "Market ID" },
  { id: "BASE_GOI_POP_GROUP", label: "Pop Group" },
];

type SelectedFilters = Record<FilterKey, string[]>;

const EMPTY_FILTERS: SelectedFilters = {
  STATE: [],
  DISTRICT_NAME: [],
  SUB_DISTRICT: [],
  BASE_GOI_MARKET_NAME: [],
  BASE_GOI_MARKET_ID: [],
  BASE_GOI_POP_GROUP: [],
};

const RESULT_LIMIT = 500;
const FILTER_PAGE_SIZE = 1000;
const FILTER_CACHE_KEY = "market_filter_cache_v3";

type FilterCache = Record<FilterKey, string[]>;

const EMPTY_FILTER_CACHE: FilterCache = {
  STATE: [],
  DISTRICT_NAME: [],
  SUB_DISTRICT: [],
  BASE_GOI_MARKET_NAME: [],
  BASE_GOI_MARKET_ID: [],
  BASE_GOI_POP_GROUP: [],
};

function safeSearchText(value: string) {
  return value.replace(/[%_,]/g, "").trim();
}

function uniqueSorted(values: string[]) {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) =>
    a.localeCompare(b)
  );
}

function applySelectedFilters(query: any, selectedFilters: SelectedFilters) {
  FILTERS.forEach((filter) => {
    const selected = selectedFilters[filter.id];
    if (selected.length > 0) {
      query = query.in(filter.id, selected);
    }
  });

  return query;
}

export function MarketApp() {
  const [markets, setMarkets] = useState<Market[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [loadingMarketId, setLoadingMarketId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [selectedFilters, setSelectedFilters] =
    useState<SelectedFilters>(EMPTY_FILTERS);

  const [filterCache, setFilterCache] =
    useState<FilterCache>(EMPTY_FILTER_CACHE);

  const [loadingFilters, setLoadingFilters] = useState(true);
  const [openFilter, setOpenFilter] = useState<FilterKey | null>(null);
  const [dropdownSearch, setDropdownSearch] = useState("");
  const [marketSearch, setMarketSearch] = useState("");

  useEffect(() => {
    const cached = localStorage.getItem(FILTER_CACHE_KEY);

    if (cached) {
      try {
        setFilterCache(JSON.parse(cached));
        setLoadingFilters(false);
      } catch {
        localStorage.removeItem(FILTER_CACHE_KEY);
      }
    }

    async function loadFilterCache() {
      setLoadingFilters(true);

      const temp: Record<FilterKey, Set<string>> = {
        STATE: new Set(),
        DISTRICT_NAME: new Set(),
        SUB_DISTRICT: new Set(),
        BASE_GOI_MARKET_NAME: new Set(),
        BASE_GOI_MARKET_ID: new Set(),
        BASE_GOI_POP_GROUP: new Set(),
      };

      let from = 0;
      let to = FILTER_PAGE_SIZE - 1;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("Master Lat Long")
          .select(`
            STATE,
            DISTRICT_NAME,
            SUB_DISTRICT,
            BASE_GOI_MARKET_NAME,
            BASE_GOI_MARKET_ID,
            BASE_GOI_POP_GROUP
          `)
          .range(from, to);

        if (error) {
          console.error(error);
          setLoadingFilters(false);
          return;
        }

        for (const row of data ?? []) {
          for (const filter of FILTERS) {
            const value = String((row as any)[filter.id] ?? "").trim();
            if (value) temp[filter.id].add(value);
          }
        }

        if (!data || data.length < FILTER_PAGE_SIZE) {
          hasMore = false;
        } else {
          from += FILTER_PAGE_SIZE;
          to += FILTER_PAGE_SIZE;
        }
      }

      const finalCache: FilterCache = {
        STATE: uniqueSorted(Array.from(temp.STATE)),
        DISTRICT_NAME: uniqueSorted(Array.from(temp.DISTRICT_NAME)),
        SUB_DISTRICT: uniqueSorted(Array.from(temp.SUB_DISTRICT)),
        BASE_GOI_MARKET_NAME: uniqueSorted(Array.from(temp.BASE_GOI_MARKET_NAME)),
        BASE_GOI_MARKET_ID: uniqueSorted(Array.from(temp.BASE_GOI_MARKET_ID)),
        BASE_GOI_POP_GROUP: uniqueSorted(Array.from(temp.BASE_GOI_POP_GROUP)),
      };

      setFilterCache(finalCache);
      localStorage.setItem(FILTER_CACHE_KEY, JSON.stringify(finalCache));
      setLoadingFilters(false);
    }

    loadFilterCache();
  }, []);

  useEffect(() => {
    async function fetchMarkets() {
      setLoadingData(true);
      setError(null);

      let query = supabase
        .from("Master Lat Long")
        .select(`
          BASE_GOI_MARKET_ID,
          BASE_GOI_MARKET_NAME,
          STATE,
          DISTRICT_NAME,
          SUB_DISTRICT,
          BASE_GOI_POP_GROUP,
          LATITUDE,
          LONGITUDE
        `)
        .order("BASE_GOI_MARKET_ID", { ascending: true })
        .limit(RESULT_LIMIT);

      query = applySelectedFilters(query, selectedFilters);

      const search = safeSearchText(marketSearch);

      if (search) {
        query = query.or(
          `BASE_GOI_MARKET_ID.eq.${search},BASE_GOI_MARKET_NAME.ilike.%${search}%,STATE.ilike.%${search}%,DISTRICT_NAME.ilike.%${search}%,SUB_DISTRICT.ilike.%${search}%`
        );
      }

      const { data, error } = await query;

      if (error) {
        setError(error.message);
        setMarkets([]);
        setLoadingData(false);
        return;
      }

      const cleaned: Market[] = (data ?? []).map((row: any) => ({
        BASE_GOI_MARKET_ID: String(row.BASE_GOI_MARKET_ID),
        BASE_GOI_MARKET_NAME: row.BASE_GOI_MARKET_NAME ?? null,
        STATE: row.STATE ?? null,
        DISTRICT_NAME: row.DISTRICT_NAME ?? null,
        SUB_DISTRICT: row.SUB_DISTRICT ?? null,
        BASE_GOI_POP_GROUP: row.BASE_GOI_POP_GROUP ?? null,
        LATITUDE: row.LATITUDE === null ? null : Number(row.LATITUDE),
        LONGITUDE: row.LONGITUDE === null ? null : Number(row.LONGITUDE),
      }));

      setMarkets(cleaned);
      setLoadingData(false);
    }

    const timer = window.setTimeout(fetchMarkets, 250);
    return () => window.clearTimeout(timer);
  }, [selectedFilters, marketSearch]);

  const dropdownOptions = useMemo(() => {
    if (!openFilter) return [];

    const search = dropdownSearch.trim().toLowerCase();
    const options = filterCache[openFilter] ?? [];

    if (!search) return options;

    return options.filter((option) =>
      option.toLowerCase().includes(search)
    );
  }, [filterCache, openFilter, dropdownSearch]);

  const handleMarketSelect = (market: Market) => {
    setError(null);

    if (market.LATITUDE === null || market.LONGITUDE === null) {
      setError(`No coordinates available for ${market.BASE_GOI_MARKET_ID}.`);
      return;
    }

    setLoadingMarketId(market.BASE_GOI_MARKET_ID);

    window.open(
      `https://www.google.com/maps?q=${market.LATITUDE},${market.LONGITUDE}`,
      "_blank",
      "noopener,noreferrer"
    );

    setLoadingMarketId(null);
  };

  const toggleFilterValue = (key: FilterKey, value: string) => {
    setSelectedFilters((prev) => {
      const current = prev[key];

      return {
        ...prev,
        [key]: current.includes(value)
          ? current.filter((v) => v !== value)
          : [...current, value],
      };
    });
  };

  const clearFilter = (key: FilterKey) => {
    setSelectedFilters((prev) => ({
      ...prev,
      [key]: [],
    }));
  };

  const clearAllFilters = () => {
    setSelectedFilters(EMPTY_FILTERS);
    setDropdownSearch("");
    setMarketSearch("");
    setOpenFilter(null);
    setError(null);
  };

  const refreshFilters = () => {
    localStorage.removeItem(FILTER_CACHE_KEY);
    window.location.reload();
  };

  const activeFilterCount = Object.values(selectedFilters).reduce(
    (total, values) => total + values.length,
    0
  );

  const selectedCountForOpenFilter = openFilter
    ? selectedFilters[openFilter].length
    : 0;

  return (
    <div
      className="min-h-screen bg-slate-50"
      style={{ fontFamily: "system-ui, -apple-system, sans-serif" }}
    >
      <div className="bg-blue-700 text-white px-4 pt-10 pb-4 shadow-md">
        <div className="flex items-center gap-2 mb-1">
          <MapPin size={18} className="text-blue-200" />
          <span className="text-blue-200 text-xs font-medium tracking-widest uppercase">
            Field Tool
          </span>
        </div>

        <h1
          className="text-white mb-0"
          style={{ fontSize: "22px", fontWeight: 700, lineHeight: 1.2 }}
        >
          Market Locator
        </h1>

        <p className="text-blue-100 text-xs mt-1">
          Fast mode • Showing first {RESULT_LIMIT} matching results
        </p>
      </div>

      <div className="bg-white border-b border-slate-200 shadow-sm sticky top-0 z-10">
        <div className="overflow-x-auto">
          <div className="flex px-2 py-2 gap-1.5 min-w-max">
            {FILTERS.map((filter) => {
              const selectedCount = selectedFilters[filter.id].length;

              return (
                <button
                  key={filter.id}
                  onClick={() => {
                    setOpenFilter(filter.id);
                    setDropdownSearch("");
                    setError(null);
                  }}
                  className={`flex-shrink-0 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-all whitespace-nowrap flex items-center gap-1 ${
                    selectedCount > 0
                      ? "bg-blue-700 text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                  style={{ minHeight: "44px" }}
                >
                  <span>
                    {selectedCount > 0
                      ? `${filter.label} (${selectedCount})`
                      : filter.label}
                  </span>
                  <ChevronDown size={14} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-3 pb-2 flex items-center justify-between">
          <span className="text-xs text-slate-500">
            {loadingFilters
              ? "Preparing filters..."
              : activeFilterCount > 0
              ? `${activeFilterCount} selected filter${
                  activeFilterCount !== 1 ? "s" : ""
                }`
              : "Filters ready"}
          </span>

          {activeFilterCount > 0 ? (
            <button
              onClick={clearAllFilters}
              className="text-xs font-semibold text-blue-700"
            >
              Clear all
            </button>
          ) : (
            <button
              onClick={refreshFilters}
              className="text-xs font-semibold text-blue-700"
            >
              Refresh filters
            </button>
          )}
        </div>
      </div>

      <div className="px-4 pt-4 pb-10">
        <div className="relative mb-4">
          <Search
            size={18}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />

          <input
            type="text"
            value={marketSearch}
            onChange={(e) => {
              setMarketSearch(e.target.value);
              setError(null);
            }}
            placeholder="Search Market ID, market name, district, state..."
            className="w-full bg-white border border-slate-300 rounded-xl pl-10 pr-10 py-3 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            style={{ fontSize: "16px" }}
          />

          {marketSearch && (
            <button
              onClick={() => setMarketSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {error && (
          <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-4">
            <AlertCircle
              size={18}
              className="text-red-500 flex-shrink-0 mt-0.5"
            />
            <p className="text-red-700 text-sm">{error}</p>
          </div>
        )}

        {loadingData ? (
          <div className="py-20 text-center">
            <Loader2 className="animate-spin mx-auto text-blue-700" size={30} />
            <p className="text-sm text-slate-500 mt-3">
              Loading matching Market IDs...
            </p>
          </div>
        ) : markets.length === 0 ? (
          <EmptyState label="No Market ID found" />
        ) : (
          <>
            <div className="space-y-2">
              {markets.map((market) => {
                const isLoading =
                  loadingMarketId === market.BASE_GOI_MARKET_ID;

                const missingCoords =
                  market.LATITUDE === null || market.LONGITUDE === null;

                return (
                  <button
                    key={market.BASE_GOI_MARKET_ID}
                    onClick={() => handleMarketSelect(market)}
                    disabled={isLoading}
                    className={`w-full bg-white border rounded-xl px-4 py-4 flex items-center justify-between gap-3 text-left transition-all ${
                      missingCoords
                        ? "border-slate-200 opacity-60"
                        : "border-slate-200 hover:border-blue-400 hover:shadow-md active:bg-blue-50"
                    } ${isLoading ? "opacity-80" : ""}`}
                    style={{ minHeight: "68px" }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex-shrink-0 rounded-lg p-2 ${
                          missingCoords ? "bg-slate-100" : "bg-blue-50"
                        }`}
                      >
                        <MapPin
                          size={16}
                          className={
                            missingCoords ? "text-slate-400" : "text-blue-600"
                          }
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 text-sm">
                          {market.BASE_GOI_MARKET_ID}
                        </div>

                        <div className="text-slate-500 text-xs truncate">
                          {market.BASE_GOI_MARKET_NAME}
                        </div>

                        <div className="text-slate-400 text-xs truncate">
                          {market.SUB_DISTRICT}, {market.DISTRICT_NAME},{" "}
                          {market.STATE}
                        </div>
                      </div>
                    </div>

                    {isLoading ? (
                      <Loader2
                        size={18}
                        className="text-blue-500 animate-spin"
                      />
                    ) : missingCoords ? (
                      <AlertCircle size={18} className="text-slate-300" />
                    ) : (
                      <ChevronRight size={18} className="text-slate-300" />
                    )}
                  </button>
                );
              })}
            </div>

            <p className="text-center text-slate-400 text-xs mt-5">
              Showing {markets.length} matching Market ID result
              {markets.length !== 1 ? "s" : ""}
            </p>
          </>
        )}
      </div>

      {openFilter && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40">
          <div className="bg-white rounded-t-2xl max-h-[82vh] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-slate-900">
                  Select {FILTERS.find((f) => f.id === openFilter)?.label}
                </h2>

                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedCountForOpenFilter} selected
                </p>
              </div>

              <button
                onClick={() => {
                  setOpenFilter(null);
                  setDropdownSearch("");
                }}
                className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100">
              <div className="relative">
                <Search
                  size={18}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  autoFocus
                  value={dropdownSearch}
                  onChange={(e) => setDropdownSearch(e.target.value)}
                  placeholder="Search option..."
                  className="w-full bg-slate-100 rounded-xl pl-10 pr-3 py-3 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  style={{ fontSize: "16px" }}
                />
              </div>

              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => clearFilter(openFilter)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold"
                >
                  Clear
                </button>

                <button
                  onClick={() => {
                    setOpenFilter(null);
                    setDropdownSearch("");
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold"
                >
                  Apply
                </button>
              </div>
            </div>

            <div className="overflow-y-auto max-h-[55vh] p-2">
              {loadingFilters ? (
                <div className="py-12 text-center">
                  <Loader2
                    className="animate-spin mx-auto text-blue-700"
                    size={28}
                  />
                  <p className="text-sm text-slate-500 mt-2">
                    Preparing filters...
                  </p>
                </div>
              ) : dropdownOptions.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-sm">
                  No option found
                </div>
              ) : (
                dropdownOptions.map((option) => {
                  const isSelected =
                    selectedFilters[openFilter].includes(option);

                  return (
                    <button
                      key={option}
                      onClick={() => toggleFilterValue(openFilter, option)}
                      className={`w-full text-left px-4 py-3 rounded-xl text-sm font-medium flex items-center justify-between gap-3 ${
                        isSelected
                          ? "bg-blue-700 text-white"
                          : "text-slate-800 hover:bg-slate-100"
                      }`}
                    >
                      <span className="truncate">{option}</span>
                      {isSelected && <Check size={18} />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-slate-400">
      <MapPin size={36} className="mb-3 text-slate-300" />
      <p className="font-medium text-slate-500">{label}</p>
      <p className="text-sm mt-1">Try a different search term</p>
    </div>
  );
}