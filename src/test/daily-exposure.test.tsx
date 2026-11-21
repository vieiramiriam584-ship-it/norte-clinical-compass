import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DailyExposure } from "@/components/curves/DailyExposure";
import type { CurveProfile } from "@/lib/pharma/types";
import { hour } from "@/lib/engine/chart-navigation";
import { stamp } from "@/components/curves/TimeNavigation";

it("marca o máximo do perfil e continua o declínio além das 24 h no mesmo eixo",()=>{
  const at=Date.UTC(2026,10,21,16), cursor=at+24*hour;
  const profile={model:"temporal_proxy",tmaxMin:210,tmaxMax:240,halfLifeMin:1800,halfLifeMax:1800,source:"perfil sintético de teste"} as CurveProfile;
  const doses=[{id:"a",name:"A",color:"blue",at,profile,amount:"teste"},{id:"b",name:"B",color:"green",at,amount:"teste"}];
  render(<DailyExposure doses={doses} anchor={at} now={at} cursor={cursor} onPick={vi.fn()}/>);
  expect(screen.getByTitle("A · máximo modelado "+stamp(at+225*60000))).toBeTruthy();
  expect(screen.getByText(/Perfil PK compatível indisponível/)).toBeTruthy();
  expect(screen.getByText(/% do próprio pico · declínio/)).toBeTruthy();
  const height=screen.getByText(/% do próprio pico · declínio/).textContent;
  fireEvent.click(screen.getByRole("button",{name:"24 h",exact:true}));
  expect(screen.getByText(/% do próprio pico · declínio/).textContent).toBe(height);
  expect(Number(screen.getByRole("slider").getAttribute("aria-valuemax"))).toBe(at+24*hour);
});
