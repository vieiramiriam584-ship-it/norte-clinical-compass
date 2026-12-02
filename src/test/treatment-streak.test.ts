import {describe, it, expect} from "vitest";
import {treatmentStreak} from "../lib/patients/regimen";

const medication = {substance_id:"a", route:"oral", formulation:"IR", start_date:"2026-11-01", end_date:null};
const regimen = {amount:"0,1", unit:"mg", dailyFrequency:"2"};
const now = new Date("2026-12-02T20:00:00");
const dose = (at:string) => ({...medication, at, amount:"100", unit:"mcg", archived:false, is_unknown_dose:false, is_dose_estimate:false});
const yesterday = [dose("2026-12-01T09:00:00"), dose("2026-12-01T18:00:00")];
const today = [dose("2026-12-02T09:00:00"), dose("2026-12-02T18:00:00")];
describe("Sequência de tomadas documentadas", () => {
  it("conta dias locais completos e preserva ontem enquanto hoje está em aberto", () => {
    expect(treatmentStreak([...yesterday, ...today], medication, regimen, now)).toEqual({daysInRow:2,todayComplete:true});
    expect(treatmentStreak([...yesterday, today[0]!], medication, regimen, now)?.daysInRow).toBe(1);
  });
  it("exclui estimativas, duplicatas, doses extras, amostras e registros futuros", () => {
    for (const rows of [[...today, today[0]!], [today[0]!, {...today[1]!, is_dose_estimate:true}],
      [today[0]!, {...today[1]!, demo:true}], [today[0]!, dose("2026-12-02T23:00:00")],
      [...today, dose("2026-12-02T19:00:00")], [today[0]!, {...today[1]!, amount:"200"}]]) {
      expect(treatmentStreak(rows, medication, regimen, now)?.todayComplete).toBe(false);
    }
  });
  it("respeita início, lacunas e frequência desconhecida", () => {
    expect(treatmentStreak([...yesterday, ...today], {...medication,start_date:"2026-12-02"}, regimen, now)?.daysInRow).toBe(1);
    expect(treatmentStreak(yesterday, medication, regimen, new Date("2026-12-03T08:00:00"))?.daysInRow).toBe(0);
    expect(treatmentStreak(today, medication, {...regimen,dailyFrequency:""}, now)).toBeNull();
  });
});
