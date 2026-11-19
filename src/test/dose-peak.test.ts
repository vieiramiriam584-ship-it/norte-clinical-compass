import { expect, it } from "vitest";
import type { CurveProfile } from "@/lib/pharma/types";
import { firstOrderRelative, modeledPeakMinutes } from "@/lib/pharma/pk-models";

it.each([0.04, Math.LN2/180])("usa o pico do próprio modelo com Ka=%s", ka => {
  const profile = { model: "first_order", absorptionRatePerMinute: ka, halfLifeMin: 180,
    halfLifeMax: 180, absorptionLagMin: 10, absorptionLagMax: 20 } as CurveProfile;
  const peak = modeledPeakMinutes(profile);
  const value = (minutes: number) => firstOrderRelative(minutes - 15, ka, 180);
  expect(value(peak)).toBeCloseTo(1, 8);
  expect(value(peak-5)).toBeLessThan(value(peak));
  expect(value(peak+30)).toBeLessThan(value(peak));
  expect(value(peak+180)).toBeLessThan(value(peak+30));
});
