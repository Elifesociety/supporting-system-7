import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

export const categoriesQueryOptions = queryOptions({
  queryKey: ["backoffice", "categories"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("job_categories")
      .select("id, name, description, is_active, is_demo, created_at, updated_at")
      .order("name");
    if (error) throw new Error("Could not load job categories.");
    return data;
  },
});

export const locationsQueryOptions = queryOptions({
  queryKey: ["backoffice", "locations"],
  queryFn: async () => {
    const [panchayathsResult, wardsResult] = await Promise.all([
      supabase.from("panchayaths").select("id, name, district, is_active, is_demo").order("name"),
      supabase
        .from("wards")
        .select("id, panchayath_id, ward_number, ward_name, is_active, is_demo")
        .order("ward_number"),
    ]);
    if (panchayathsResult.error || wardsResult.error) {
      throw new Error("Could not load panchayaths and wards.");
    }
    return {
      panchayaths: panchayathsResult.data,
      wards: wardsResult.data,
    };
  },
});
