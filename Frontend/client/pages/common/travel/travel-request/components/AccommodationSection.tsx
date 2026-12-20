import React, { useState, useEffect, useMemo } from "react";
import { Home, Plus, Save, Info } from "lucide-react";
import { toast } from "sonner";
import { FormInput } from "./FormInput";
import { FormSelect } from "./FormSelect";
import { FormTextarea } from "./FormTextarea";
import { NotRequiredToggle } from "./NotRequiredToggle";
import { DataTable } from "./DataTable";
import {
  getBookingRowActions,
  type BookingRowLockFields,
} from "../lib/booking-row-actions";
import { GuestHouseSelector } from "./GuestHouseSelector";
import { ARCHotelSelector } from "./ARCHotelSelector";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { TimePickerField } from "./TimePickerField";
import { CityCombobox } from "./CityCombobox";
import { DatePickerField } from "./DatePickerField";
import { BulkFileUploadWidget } from "./BulkFileUploadWidget";
import { travelAPI } from "@/src/api/travel-api";
import {
  getEmptyAccommodation,
  FALLBACK_MAX_ADVANCE_AMOUNT,
} from "../lib/travel-constants";
import {
  isDateTimeInRange,
  validateEstimatedCost,
  validateSpecialInstructions,
  isAmountWithinLimit,
  calculateBookingDays,
} from "../lib/travel-validation";

interface AccommodationFormData extends BookingRowLockFields {
  accommodation_type: string;
  accommodation_type_label: string;
  accommodation_sub_option: string;
  accommodation_sub_option_label: string;
  guest_house_preferences: number[];
  arc_hotel_preferences: number[];
  place: string;
  place_label: string;
  check_in_date: string;
  check_in_time: string;
  check_out_date: string;
  check_out_time: string;
  estimated_cost: string;
  meal_preference?: string;
  special_instruction: string;
  // Bulk file fields
  bulk_booking_file?: File | null;
  existing_bulk_booking_file?: string | null;
  remove_bulk_booking_file?: boolean;
}

interface AccommodationSectionProps {
  accommodation: AccommodationFormData[];
  setAccommodation: React.Dispatch<
    React.SetStateAction<AccommodationFormData[]>
  >;
  notRequired: boolean;
  setNotRequired: (value: boolean) => void;
  tripStartDate: string;
  tripStartTime: string;
  tripEndDate: string;
  tripEndTime: string;
  travelModes: any[];
  travelSubOptions: Record<string, any>;
  guestHouses: any[];
  arcHotels: any[];
  cities: any[];
  bookingErrors?: Record<number, string>;
  /** Who the application is for — bulk file only shown for guest/self_guest */
  travelFor?: "self" | "guest" | "self_guest";
  defaultCityId?: number | null;
  defaultCityLabel?: string;
  onCloseRow?: (index: number) => void;
}

export const AccommodationSection: React.FC<AccommodationSectionProps> = ({
  accommodation,
  setAccommodation,
  notRequired,
  setNotRequired,
  tripStartDate,
  tripStartTime,
  tripEndDate,
  tripEndTime,
  travelModes,
  travelSubOptions,
  guestHouses,
  arcHotels,
  cities,
  bookingErrors = {},
  travelFor = "self",
  defaultCityId = null,
  defaultCityLabel = "",
  onCloseRow,
}) => {
  const [form, setForm] = useState<AccommodationFormData>(
    getEmptyAccommodation(),
  );
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // ARC Hotel Search State
  const [arcSearchCity, setArcSearchCity] = useState<{
    id: number | null;
    label: string;
  }>({
    id: defaultCityId,
    label: defaultCityLabel,
  });
  const [filteredHotels, setFilteredHotels] = useState<any[]>(arcHotels);
  const [isFetchingHotels, setIsFetchingHotels] = useState(false);

  const currentSubOptions = travelSubOptions[form.accommodation_type] || [];
  console.log("In AccommodationSection: ", currentSubOptions);
  console.log("FormData: ", form);

  const mode = form.accommodation_sub_option_label?.toLowerCase() || "";
  const isGuestHouseSelected =
    mode.includes("guest house") || mode.includes("guest");
  const isARCHotelSelected =
    mode.includes("company arranged") ||
    mode.includes("company") ||
    mode.includes("company-tied") ||
    mode.includes("ARC") ||
    mode.includes("arc");
  const isSelfArranged =
    mode.includes("self arranged") ||
    mode.includes("self") ||
    mode.includes("stay with friends");
  const isStayWithFriendsAndFamily =
    mode.includes("stay with friends") || mode.includes("family");

  const selectedSubOption = form.accommodation_sub_option
    ? currentSubOptions.find(
        (s) => String(s.id) === form.accommodation_sub_option,
      )
    : undefined;

  const selectedCity = cities.find((c) => String(c.id) === form.place);

  let derivedCityCategory: string | undefined;

  if (isSelfArranged) {
    const selectedCity = cities.find((c) => String(c.id) === form.place);
    derivedCityCategory = selectedCity?.category_name;
  } else if (isGuestHouseSelected) {
    const selectedCity = cities.find((c) => String(c.id) === form.place);
    derivedCityCategory = selectedCity?.category_name;
  } else if (isARCHotelSelected) {
    // Prefer hotel-level city_category when a preference is selected
    if (form.arc_hotel_preferences?.length > 0) {
      const hotel = arcHotels.find((h) => h.id === form.arc_hotel_preferences[0]);
      derivedCityCategory = hotel?.city_category;
    }
    // Fallback: derive from the search city (arcSearchCity / form.place)
    // so the error doesn't fire just because no hotel is selected yet
    if (!derivedCityCategory && arcSearchCity.id) {
      const city = cities.find((c) => c.id === arcSearchCity.id);
      derivedCityCategory = city?.category_name;
    }
    if (!derivedCityCategory && form.place) {
      const city = cities.find((c) => String(c.id) === form.place);
      derivedCityCategory = city?.category_name;
    }
  }

  // Catch-all: for any unrecognised mode (e.g. "Stay at Revenue Village")
  // that doesn't match the flags above, still resolve from form.place.
  if (!derivedCityCategory && form.place) {
    const city = cities.find((c) => String(c.id) === form.place);
    derivedCityCategory = city?.category_name;
  }

  const selectedLimit = selectedSubOption?.limits?.find(
    (l) => l.city_category === derivedCityCategory,
  );
  const maxAllowed = selectedLimit?.max_amount;
  console.log("selectedSubOption: ", selectedSubOption);
  console.log("selectedSubOption.limits: ", selectedSubOption?.limits);
  console.log("selectedCity: ", selectedCity);
  console.log("derivedCityCategory: ", derivedCityCategory);
  console.log("selectedLimit: ", selectedLimit, " maxAllowed: ", maxAllowed);

  // Auto-select first accommodation type
  useEffect(() => {
    if (!form.accommodation_type && travelModes.length > 0) {
      const firstMode = travelModes[0];
      setForm((prev) => ({
        ...prev,
        accommodation_type: String(firstMode.id),
        accommodation_type_label: firstMode.name,
      }));
    }
  }, [travelModes, form.accommodation_type]);

  // Auto-select sub-option based on accommodation type change
  useEffect(() => {
    // Do nothing if type is empty OR sub-options not loaded
    if (!form.accommodation_type_label || currentSubOptions.length === 0)
      return;

    const type = form.accommodation_type_label.toLowerCase();

    // Guest House
    if (type.includes("company") || type.includes("company arranged")) {
      const guestHouse = currentSubOptions.find((opt) =>
        opt.name.toLowerCase().includes("guest"),
      );

      if (
        guestHouse &&
        form.accommodation_sub_option !== String(guestHouse.id)
      ) {
        setForm((prev) => ({
          ...prev,
          accommodation_sub_option: String(guestHouse.id),
          accommodation_sub_option_label: guestHouse.name,
          arc_hotel_preferences: [],
          place: "",
          place_label: "",
        }));
      }
    }

    // ARC / Company-tied Hotels
    else if (
      type.includes("arc") ||
      type.includes("company-tied") ||
      type.includes("hotel")
    ) {
      const arcHotel = currentSubOptions.find((opt) =>
        opt.name.toLowerCase().includes("hotel"),
      );

      if (arcHotel && form.accommodation_sub_option !== String(arcHotel.id)) {
        setForm((prev) => ({
          ...prev,
          accommodation_sub_option: String(arcHotel.id),
          accommodation_sub_option_label: arcHotel.name,
          guest_house_preferences: [],
          place: "",
          place_label: "",
        }));
      }
    }

    // Self-arranged Stay
    else if (type.includes("self")) {
      const selfArranged = currentSubOptions.find((opt) =>
        opt.name.toLowerCase().includes("self"),
      );

      if (
        selfArranged &&
        form.accommodation_sub_option !== String(selfArranged.id)
      ) {
        setForm((prev) => ({
          ...prev,
          accommodation_sub_option: String(selfArranged.id),
          accommodation_sub_option_label: selfArranged.name,
          guest_house_preferences: [],
          arc_hotel_preferences: [],
          place: "",
          place_label: "",
        }));
      }
    }
  }, [form.accommodation_type_label, currentSubOptions]);

  // Sync default city when ARC is selected and no search city is set
  useEffect(() => {
    if (isARCHotelSelected && !arcSearchCity.id && defaultCityId) {
      setArcSearchCity({
        id: defaultCityId,
        label: defaultCityLabel,
      });
      // Also store the default city as place so booking_details.place is never null
      setForm((prev) => ({
        ...prev,
        place: String(defaultCityId),
        place_label: defaultCityLabel,
      }));
    }
  }, [isARCHotelSelected, defaultCityId, defaultCityLabel, arcSearchCity.id]);

  // Fetch hotels when search city changes
  useEffect(() => {
    const fetchHotels = async () => {
      if (!isARCHotelSelected) return;

      const cityIds: number[] = [];
      if (arcSearchCity.id) {
        cityIds.push(arcSearchCity.id);
      }

      if (cityIds.length > 0) {
        try {
          setIsFetchingHotels(true);
          const hotels = await travelAPI.getARCHotelsDropdown(cityIds);
          setFilteredHotels(hotels);
        } catch (error) {
          console.error("Failed to fetch ARC hotels:", error);
          toast.error("Failed to load hotels for selected city");
        } finally {
          setIsFetchingHotels(false);
        }
      } else {
        setFilteredHotels([]);
      }
    };

    fetchHotels();
  }, [arcSearchCity.id, isARCHotelSelected]);

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!form.accommodation_type)
      newErrors.accommodation_type = "Accommodation type is required";
    if (!form.accommodation_sub_option)
      newErrors.accommodation_sub_option = "Sub-option is required";
    if (!form.check_in_date)
      newErrors.check_in_date = "Check-in date is required";
    if (!form.check_out_date)
      newErrors.check_out_date = "Check-out date is required";
    if (!form.check_in_time)
      newErrors.check_in_time = "Check-in time is required";
    if (!form.check_out_time)
      newErrors.check_out_time = "Check-out time is required";
    // if (!form.estimated_cost) newErrors.estimated_cost = "Advance Amount is required";

    // Guest house preferences required for Guest House - REMOVED CHECK
    // if (isGuestHouseSelected && form.guest_house_preferences.length === 0) {
    //   newErrors.guest_house_preferences = "At least one guest house preference is required";
    // }

    // Companies-tied Hotels (ARC Hotels) preferences required ONLY when hotels exist for the selected city.
    // If no hotels are available for the location, the field is optional.
    if (
      isARCHotelSelected &&
      arcSearchCity.id &&                          // city has been selected
      filteredHotels.length > 0 &&                 // hotels exist for this city
      (!form.arc_hotel_preferences || form.arc_hotel_preferences.length === 0)
    ) {
      newErrors.arc_hotel_preferences =
        "At least one hotel preference is required";
    }

    // Place required for Guest House to determine city category
    if (isGuestHouseSelected && !form.place) {
      newErrors.place = "Location is required to determine entitlement limit";
    }

    // Place required for self-arranged accommodation
    if (isSelfArranged && !form.place) {
      newErrors.place = "Location is required";
    }

    // Place required for ARC Hotel search
    if (isARCHotelSelected && !form.place) {
      newErrors.place = "Search Hotel Location is required";
    }

    // Date & Time range validation
    if (
      form.check_in_date &&
      form.check_in_time &&
      tripStartDate &&
      tripEndDate
    ) {
      if (
        !isDateTimeInRange(
          form.check_in_date,
          form.check_in_time,
          tripStartDate,
          tripStartTime,
          tripEndDate,
          tripEndTime,
        )
      ) {
        newErrors.check_in_date = "Check-in time must be within trip period";
      }
    }
    if (
      form.check_out_date &&
      form.check_out_time &&
      tripStartDate &&
      tripEndDate
    ) {
      if (
        !isDateTimeInRange(
          form.check_out_date,
          form.check_out_time,
          tripStartDate,
          tripStartTime,
          tripEndDate,
          tripEndTime,
        )
      ) {
        newErrors.check_out_date = "Check-out time must be within trip period";
      }
    }

    // Check-out after check-in
    if (
      form.check_in_date &&
      form.check_out_date &&
      form.check_out_date < form.check_in_date
    ) {
      newErrors.check_out_date =
        "Check-out date cannot be before check-in date";
    }

    // Validate Advance Amount against entitlement
    if (form.estimated_cost && form.estimated_cost.trim() !== "") {
      const cost = Number(form.estimated_cost);

      // First check if cost is a valid number
      const costError = validateEstimatedCost(form.estimated_cost);
      if (costError) {
        newErrors.estimated_cost = costError;
      } else if (
        form.accommodation_sub_option &&
        !derivedCityCategory &&
        !isStayWithFriendsAndFamily
      ) {
        // Cannot determine city category — only block if the sub-option
        // actually has per-city-category limits. If no limits exist at all,
        // just fall through to the effectiveMax check below.
        const subOptionHasLimits = selectedSubOption?.limits?.some(
          (l) => l.city_category !== null && l.max_amount != null,
        );
        if (subOptionHasLimits) {
          newErrors.estimated_cost =
            "Please select accommodation location to determine entitlement limit";
        } else if (cost > effectiveMax) {
          newErrors.estimated_cost = `Maximum allowed is ₹${effectiveMax.toLocaleString("en-IN")}`;
        }
      } else if (
        maxAllowed !== undefined &&
        maxAllowed !== null &&
        cost > effectiveMax &&
        !isStayWithFriendsAndFamily
      ) {
        // Cost exceeds per-city-category limit scaled by number of days
        newErrors.estimated_cost = `Maximum allowed is ₹${effectiveMax.toLocaleString("en-IN")} for ${derivedCityCategory}${bookingDays > 1 ? ` (${bookingDays} days × ₹${maxAllowed.toLocaleString("en-IN")})` : ""}`;
      } else if (cost > effectiveMax && !isStayWithFriendsAndFamily) {
        // No specific limit found — apply safety cap
        newErrors.estimated_cost = `Maximum allowed is ₹${effectiveMax.toLocaleString("en-IN")}`;
      }
    }

    // Special instructions
    const instructionError = validateSpecialInstructions(
      form.special_instruction,
    );
    if (instructionError) newErrors.special_instruction = instructionError;

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // effectiveMax: scales with the number of nights this booking covers.
  // e.g. 3-night stay → user can request up to maxAllowed × 3.
  const bookingDays = calculateBookingDays(form.check_in_date, form.check_out_date);
  const effectiveMax: number = (maxAllowed ?? FALLBACK_MAX_ADVANCE_AMOUNT) * bookingDays;

  const handleCostBlur = () => {
    // Skip auto-capping for Friends & Family
    if (isStayWithFriendsAndFamily) return;

    if (Number(form.estimated_cost) > effectiveMax) {
      setForm({
        ...form,
        estimated_cost: String(effectiveMax),
      });
      toast.warning(
        `Amount capped to maximum allowed: ₹${effectiveMax.toLocaleString("en-IN")}`,
      );
    }
  };

  const entitlement = useMemo(() => {
    if (!form.accommodation_sub_option) return null;

    const sub = currentSubOptions.find(
      (s) => String(s.id) === form.accommodation_sub_option,
    );
    if (!sub || !sub.limits?.length) return null;

    // derive city category here
    const category = derivedCityCategory;
    if (!category) return null;

    const limit = sub.limits.find((l) => l.city_category === category);
    return limit || null;
  }, [form.accommodation_sub_option, derivedCityCategory, currentSubOptions]);

  const handleCostChange = (value: number | undefined) => {
    const valueStr = value?.toString() || "";
    setForm({ ...form, estimated_cost: valueStr });

    // Clear error when user is typing
    if (errors.estimated_cost) {
      setErrors((prev) => ({
        ...prev,
        estimated_cost: "",
      }));
    }
  };

  const resetDraftForm = () => {
    setForm(getEmptyAccommodation());
    setArcSearchCity({ id: null, label: "" });
    setEditIndex(null);
    setErrors({});
  };

  const handleSubmit = () => {
    if (!validateForm()) {
      toast.error("Please fix validation errors before adding");
      return;
    }

    // Additional check: ensure limit is enforced (should already be caught by validateForm)
    if (
      form.estimated_cost &&
      !isStayWithFriendsAndFamily
    ) {
      const cost = Number(form.estimated_cost);
      if (cost > effectiveMax) {
        toast.error(
          `Amount exceeds maximum allowed: ₹${effectiveMax.toLocaleString("en-IN")}`,
        );
        return; // BLOCK ADD
      }
    }

    if (editIndex !== null) {
      const updated = [...accommodation];
      updated[editIndex] = { ...form };
      setAccommodation(updated);
      toast.success("Accommodation updated successfully");
    } else {
      setAccommodation([...accommodation, { ...form }]);
      toast.success("Accommodation added successfully");
    }

    resetDraftForm();
  };

  const handleEdit = (index: number) => {
    const row = accommodation[index];
    setEditIndex(index);
    setForm(row);
    setArcSearchCity({
      id: row.place ? parseInt(String(row.place), 10) : null,
      label: row.place_label || "",
    });
    setErrors({});
  };

  const handlePlaceChange = (id: number | null, label: string) => {
    setForm((prev) => ({
      ...prev,
      place: id ? String(id) : "",
      place_label: label,
    }));
    if (errors.place) {
      setErrors((prev) => ({ ...prev, place: "" }));
    }
  };

  const handleDelete = (index: number) => {
    if (window.confirm("Delete this accommodation?")) {
      setAccommodation(accommodation.filter((_, i) => i !== index));
      if (editIndex !== null && editIndex >= index) {
        resetDraftForm();
      }
      toast.success("Accommodation deleted");
    }
  };

  const handleTypeChange = (typeId: string) => {
    const mode = travelModes.find((m) => String(m.id) === typeId);
    setForm({
      ...getEmptyAccommodation(),
      accommodation_type: typeId,
      accommodation_type_label: mode?.name || "",
    });
    setErrors({});
  };

  const columns = [
    {
      label: "Type",
      render: (row: AccommodationFormData) => {
        const type = travelModes.find(
          (t) => String(t.id) === row.accommodation_type,
        );
        const subOption = travelSubOptions[row.accommodation_type]?.find(
          (s) => String(s.id) === row.accommodation_sub_option,
        );
        const typeName = type?.name || row.accommodation_type_label || "";
        const subOptionName = subOption?.name || row.accommodation_sub_option_label || "";
        return `${typeName} - ${subOptionName}`;
      },
    },
    {
      label: "Place",
      render: (row: AccommodationFormData) => {
        if (row.place_label) return row.place_label;
        if (row.place) {
          const city = cities.find((c) => String(c.id) === String(row.place));
          if (city) return city.city_name;
        }
        if (row.arc_hotel_preferences && row.arc_hotel_preferences.length > 0) {
          const hotel = arcHotels.find(
            (h) => h.id === row.arc_hotel_preferences[0],
          );
          return hotel ? hotel.city_name : "Unknown City";
        }
        return "N/A";
      },
    },
    {
      label: "Check-in",
      render: (row: AccommodationFormData) =>
        `${row.check_in_date} ${row.check_in_time || ""}`,
    },
    {
      label: "Check-out",
      render: (row: AccommodationFormData) =>
        `${row.check_out_date} ${row.check_out_time || ""}`,
    },
    {
      label: "Advance Amount (₹)",
      align: "right" as const,
      render: (row: AccommodationFormData) =>
        `₹${Number(row.estimated_cost || 0).toLocaleString("en-IN")}`,
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto animate-fade-in">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
          <Home className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h2 className="text-xl font-semibold text-foreground">
            Accommodation
          </h2>
          <p className="text-sm text-muted-foreground">
            Add your accommodation requirements
          </p>
        </div>
      </div>

      <NotRequiredToggle
        checked={notRequired}
        onChange={(checked) => {
          setNotRequired(checked);
          if (checked) {
            resetDraftForm();
          }
        }}
        section="accommodation"
      />

      {!notRequired && (
        <>
          <div className="bg-card border border-border rounded-xl p-6 shadow-sm">
            <h3 className="text-sm font-semibold text-foreground mb-4">
              {editIndex !== null
                ? "Edit Accommodation"
                : "Add New Accommodation"}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
              {/* Row 1: Type, Mode, Place */}
              <div className="hidden">
                <FormSelect
                  label="Accommodation Type"
                  required
                  value={form.accommodation_type}
                  onChange={handleTypeChange}
                  options={[
                    { value: "", label: "Select type" },
                    ...travelModes.map((m) => ({
                      value: String(m.id),
                      label: m.name,
                    })),
                  ]}
                  error={errors.accommodation_type}
                  disabled={true}
                />
              </div>

              <div className="md:col-span-3">
                <FormSelect
                  label="Accommodation Mode"
                  required
                  value={form.accommodation_sub_option}
                  onChange={(value) => {
                    const subOption = currentSubOptions.find(
                      (s) => String(s.id) === value,
                    );
                    // Clear place, place_label, and arcSearchCity together so a stale label
                    // never remains displayed while form.place is empty.
                    setArcSearchCity({ id: null, label: "" });
                    setForm((prev) => ({
                      ...prev,
                      accommodation_sub_option: value,
                      accommodation_sub_option_label: subOption?.name || "",
                      guest_house_preferences: [],
                      arc_hotel_preferences: [],
                      place: "",
                      place_label: "",
                    }));
                    setErrors((prev) => ({
                      ...prev,
                      accommodation_sub_option: "",
                      place: "",
                    }));
                  }}
                  options={[
                    {
                      value: "",
                      label: form.accommodation_type
                        ? "Select sub-option"
                        : "Select type first",
                    },
                    ...currentSubOptions.map((s) => ({
                      value: String(s.id),
                      label: s.name,
                    })),
                  ]}
                  disabled={!form.accommodation_type}
                  error={errors.accommodation_sub_option}
                />
              </div>

              <div className="md:col-span-3">
                {isGuestHouseSelected ? (
                  <CityCombobox
                    label="Place/Location"
                    required
                    cities={cities}
                    value={form.place ? parseInt(form.place) : null}
                    displayValue={form.place_label}
                    onChange={handlePlaceChange}
                    placeholder="Enter location for entitlement calculation"
                    error={errors.place}
                  />
                ) : isARCHotelSelected ? (
                  <div className="space-y-4">
                    <CityCombobox
                      label="Search Hotel Location"
                      required
                      cities={cities}
                      value={arcSearchCity.id}
                      displayValue={arcSearchCity.label}
                      error={errors.place}
                      onChange={(id, label) => {
                        setArcSearchCity({ id, label });
                        // Mirror into form.place so booking_details.place is always
                        // populated with the search city, even when no hotel is selected.
                        setForm((prev) => ({
                          ...prev,
                          arc_hotel_preferences: [],
                          place: id ? String(id) : "",
                          place_label: label,
                        }));
                        if (errors.place) {
                          setErrors((prev) => ({ ...prev, place: "" }));
                        }
                      }}
                      placeholder="Enter city to find ARC hotels"
                    />
                    {isFetchingHotels ? (
                      <p className="text-xs text-muted-foreground animate-pulse">
                        Fetching hotels for selected city...
                      </p>
                    ) : !arcSearchCity.id ? (
                      <p className="text-xs text-muted-foreground">
                        Select a location above to see available ARC hotels.
                      </p>
                    ) : filteredHotels.length === 0 ? (
                      <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
                        <Info className="h-5 w-5" />
                        <p className="text-sm text-amber-800">
                          No ARC hotels found for this location. You can proceed without selecting a preference.
                        </p>
                      </div>
                    ) : (
                      <ARCHotelSelector
                        selectedPreferences={form.arc_hotel_preferences}
                        setSelectedPreferences={(prefs) =>
                          setForm({ ...form, arc_hotel_preferences: prefs })
                        }
                        arcHotels={filteredHotels}
                        error={errors.arc_hotel_preferences}
                      />
                    )}
                  </div>
                ) : (
                  <CityCombobox
                    label="Place/Location"
                    required
                    cities={cities}
                    value={form.place ? parseInt(form.place) : null}
                    displayValue={form.place_label}
                    onChange={handlePlaceChange}
                    placeholder="Enter location"
                    error={errors.place}
                  />
                )}
              </div>

              {/* Row 2: Check-in Date, Check-in Time */}
              <div className="md:col-span-3">
                <DatePickerField
                  label="Check-in Date"
                  required
                  value={form.check_in_date}
                  onChange={(value) =>
                    setForm({ ...form, check_in_date: value })
                  }
                  min={tripStartDate}
                  max={tripEndDate}
                  error={errors.check_in_date}
                />
              </div>

              <div className="md:col-span-3">
                <TimePickerField
                  label="Check-in Time"
                  required
                  value={form.check_in_time}
                  onChange={(value) =>
                    setForm({ ...form, check_in_time: value })
                  }
                  error={errors.check_in_time}
                />
              </div>

              {/* Row 3: Check-out Date, Check-out Time */}
              <div className="md:col-span-3">
                <DatePickerField
                  label="Check-out Date"
                  required
                  value={form.check_out_date}
                  onChange={(value) =>
                    setForm({ ...form, check_out_date: value })
                  }
                  min={form.check_in_date || tripStartDate}
                  max={tripEndDate}
                  error={errors.check_out_date}
                />
              </div>

              <div className="md:col-span-3">
                <TimePickerField
                  label="Check-out Time"
                  required
                  value={form.check_out_time}
                  onChange={(value) =>
                    setForm({ ...form, check_out_time: value })
                  }
                  error={errors.check_out_time}
                />
              </div>

              {/* Row 4: Advance Amount, Meal Preference */}
              <div className="md:col-span-3 space-y-2">
                <label className="text-sm font-medium">
                  Advance Amount (₹)
                  {effectiveMax !== FALLBACK_MAX_ADVANCE_AMOUNT && (
                    <span className="text-xs text-muted-foreground ml-2 font-normal">
                      (Max: ₹{effectiveMax.toLocaleString("en-IN")}
                      {bookingDays > 1 && maxAllowed != null
                        ? ` — ${bookingDays} days × ₹${maxAllowed.toLocaleString("en-IN")}`
                        : ""})
                    </span>
                  )}
                </label>
                <CurrencyInput
                  value={form.estimated_cost}
                  onValueChange={handleCostChange}
                  onBlur={handleCostBlur}
                  placeholder={`Max allowed ₹${effectiveMax.toLocaleString("en-IN")}`}
                  className={errors.estimated_cost ? "border-destructive" : ""}
                />
                {errors.estimated_cost && (
                  <p className="text-sm text-destructive">
                    {errors.estimated_cost}
                  </p>
                )}
              </div>

              {/* Meal Preference - DISABLED (Moved to Travelers Section) */}
              {/* <div className="md:col-span-3">
                <FormSelect
                  label="Meal Preference"
                  value={form.meal_preference || ""}
                  onChange={(value) =>
                    setForm({ ...form, meal_preference: value })
                  }
                  options={[
                    { value: "", label: "Select Meal Preference" },
                    { value: "Vegeterian Food", label: "Vegeterian Food" },
                    {
                      value: "Non. Vegeterian Food",
                      label: "Non. Vegeterian Food",
                    },
                    // { value: "No Food", label: "No Food" },
                  ]}
                />
              </div> */}

              {/* Row 5: Special Instructions */}
              <div className="md:col-span-6">
                <FormTextarea
                  label="Special Instructions"
                  value={form.special_instruction}
                  onChange={(e) =>
                    setForm({ ...form, special_instruction: e.target.value })
                  }
                  placeholder="Any special requirements..."
                  rows={2}
                  maxLength={500}
                  error={errors.special_instruction}
                />
              </div>

              {/* Row 6: Bulk File Upload — guest applications only */}
              {travelFor !== "self" && (
                <div className="md:col-span-6">
                  <BulkFileUploadWidget
                    category="accommodation"
                    file={form.bulk_booking_file ?? null}
                    existingFileUrl={form.existing_bulk_booking_file ?? null}
                    onChange={(file) =>
                      setForm({ ...form, bulk_booking_file: file })
                    }
                    onRemoveExisting={() =>
                      setForm({
                        ...form,
                        existing_bulk_booking_file: null,
                        remove_bulk_booking_file: true,
                      })
                    }
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 mt-6">
              {editIndex !== null && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setForm(getEmptyAccommodation());
                    setEditIndex(null);
                    setErrors({});
                  }}
                >
                  Cancel
                </Button>
              )}
              <Button onClick={handleSubmit}>
                {editIndex !== null ? (
                  <>
                    <Save className="w-4 h-4 mr-2" /> Update Accommodation
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 mr-2" /> Add Accommodation
                  </>
                )}
              </Button>
            </div>
          </div>

          <DataTable
            columns={columns}
            data={accommodation}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onClose={onCloseRow}
            getRowActions={(row) => getBookingRowActions(row)}
            emptyMessage="No accommodation added yet"
            rowErrors={bookingErrors}
          />
        </>
      )}
    </div>
  );
};
